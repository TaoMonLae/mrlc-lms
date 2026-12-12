import assert from 'node:assert/strict';
import test from 'node:test';
import { announcementExpiry, announcementFormSchema, changeAnnouncement, createAnnouncement } from '../../shared/announcements';
import { announcementTarget } from '../../lib/announcementAudience';

const draft = { title: 'Library hours', body: 'The library opens at 9.', audience: 'CLASS', pinned: false };

test('class announcements require a class and meaningful content', () => {
  for (const schema of [announcementFormSchema, createAnnouncement]) {
    assert.equal(schema.safeParse(draft).success, false);
    assert.equal(schema.safeParse({ ...draft, classId: '   ' }).success, false);
    assert.equal(schema.safeParse({ ...draft, classId: 'c1', title: '      ' }).success, false);
    assert.equal(schema.safeParse({ ...draft, classId: 'c1' }).success, true);
  }
  assert.equal(changeAnnouncement.safeParse({ status: 'ARCHIVED' }).success, true);
  assert.equal(changeAnnouncement.safeParse({ status: 'invalid' }).success, false);
  assert.equal(changeAnnouncement.safeParse({ expiresAt: '2026-02-29' }).success, false);
});

test('announcement dates are inclusive in school time and timestamps retain their instant', () => {
  assert.equal(announcementExpiry('2028-02-29')?.toISOString(), '2028-02-29T15:59:59.999Z');
  assert.equal(announcementExpiry('2026-10-11T08:25:00+08:00')?.toISOString(), '2026-10-11T00:25:00.000Z');
  assert.equal(announcementExpiry(''), null);
});

test('class targets use the school record and a teacher assignment, other audiences discard class details', async () => {
  const teacher = { role: 'TEACHER', userId: 'u1' };
  const db = { class: { findFirst: async ({ where }: { where: unknown }) => {
    assert.deepEqual(where, { id: 'c1', status: { not: 'ARCHIVED' }, teachers: { some: { teacher: { userId: 'u1' } } } });
    return { id: 'c1', name: 'Year 9' };
  } } } as unknown as Parameters<typeof announcementTarget>[0];
  assert.deepEqual(await announcementTarget(db, teacher, 'CLASS', 'c1'), { classId: 'c1', className: 'Year 9' });
  assert.equal(await announcementTarget(db, teacher, 'CLASS', null), null);
  assert.deepEqual(await announcementTarget(db, teacher, 'ALL', 'c1'), { classId: null, className: null });
});
