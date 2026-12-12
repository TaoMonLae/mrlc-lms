import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';

const dbUrl = process.env.LIBRARY_TEST_DATABASE_URL;
const base = process.env.LIBRARY_TEST_BASE_URL;
const secret = process.env.LIBRARY_TEST_SECRET;
const url = dbUrl && new URL(dbUrl);
const enabled =
  url &&
  url.hostname === '127.0.0.1' &&
  url.port === '55352' &&
  /^\/library_tmp_\d+$/.test(url.pathname) &&
  base === 'http://127.0.0.1:5832' &&
  secret;

test('resource publication, class access, files and pagination', { skip: !enabled }, async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl! }) });
  const users = (
    ['ADMIN', 'TEACHER', 'TEACHER', 'STUDENT', 'STUDENT', 'LIBRARIAN', 'ACCOUNTANT', 'STAFF'] as const
  ).map((role) => ({
    role,
    id: randomUUID(),
    email: randomUUID() + '@example.test',
    firstName: 'Test',
    lastName: role,
  }));
  const userIds = users.map((u) => u.id);
  const classIds = [randomUUID(), randomUUID()];
  const [classId, otherId] = classIds;
  try {
    await db.user.createMany({ data: users });
    await db.class.createMany({
      data: classIds.map((id, i) => ({ id, name: 'Class ' + i, academicYear: '2026', level: 'GED' })),
    });
    await db.teacher.create({
      data: { userId: userIds[1], teacherCode: randomUUID(), classes: { create: { classId } } },
    });
    await db.student.createMany({
      data: classIds.map((id, i) => ({ userId: userIds[3 + i], classId: id, studentCode: randomUUID() })),
    });
    const [admin, teacher, other, student, outside, librarian, accountant, staff] = await Promise.all(
      users.map((u) => signSessionToken(db, secret!, { userId: u.id, role: u.role, email: u.email }, 300)),
    );
    const request = async (
      token: string,
      path = '',
      status = 200,
      body?: object,
      method = body ? 'POST' : 'GET',
    ) => {
      const multipart = body instanceof FormData;
      const response = await fetch(base + '/api/library' + path, {
        method,
        headers: { Authorization: 'Bearer ' + token, ...(!multipart && { 'Content-Type': 'application/json' }) },
        body: multipart ? body : body && JSON.stringify(body),
      });
      const result = await response.json();
      assert.equal(response.status, status, method + ' ' + path + ' ' + JSON.stringify(result).slice(0, 130));
      return result;
    };
    const file = (token: string, path: string) =>
      fetch(base + path, { headers: { Cookie: 'library_media_token=' + token } });
    assert.deepEqual((await request(teacher, '/options')).classes, [{ id: classId, name: 'Class 0' }]);
    await request(accountant, '', 403);
    const data = new FormData();
    data.set('file', new Blob(['School material'], { type: 'text/plain' }), 'readme.txt');
    data.set('title', 'Study materials');
    data.set('type', 'DOCUMENT');
    data.set('classId', classId);
    data.set('visibility', 'STUDENTS');
    const row = await request(teacher, '', 201, data);
    const path = '/' + row.id;
    assert.equal(row.fileSize, 15);
    assert.equal((await request(teacher, '?mine=1'))[0].id, row.id);
    assert.equal((await request(student, path)).className, 'Class 0');
    for (const denied of [outside, other, staff]) {
      assert.deepEqual(await request(denied), []);
      await request(denied, path, 404);
      await request(denied, path + '/download', 404, {});
      assert.equal((await file(denied, row.externalUrl)).status, 404);
    }
    for (const allowed of [teacher, student, admin, librarian]) {
      const response = await file(allowed, row.externalUrl);
      assert.match(response.headers.get('cache-control') || '', /no-store/);
      assert.equal(await response.text(), 'School material');
    }
    assert.equal((await request(student, path + '/download', 200, {})).downloadCount, 1);
    await request(other, path, 404, { title: 'Edited' }, 'PUT');
    await request(other, path, 404, undefined, 'DELETE');
    await request(teacher, path, 400, { classId: otherId }, 'PUT');
    await request(teacher, path, 400, { externalUrl: 'javascript:alert(1)' }, 'PUT');
    await request(teacher, '', 400, { title: 'Copy', type: 'DOCUMENT', externalUrl: row.externalUrl });
    const renamed = await request(teacher, path, 200, { title: 'Revised handout' }, 'PUT');
    assert.equal(renamed.classId, classId);
    assert.equal(renamed.externalUrl, row.externalUrl);
    const replaced = await request(
      librarian,
      path,
      200,
      { externalUrl: 'https://example.test/', type: 'LINK' },
      'PUT',
    );
    assert.equal(replaced.fileSize, null);
    assert.equal((await file(student, row.externalUrl)).status, 404);
    await db.libraryResource.createMany({
      data: Array.from({ length: 52 }, (_, i) => ({
        title: 'New ' + i,
        type: 'PDF',
        visibility: 'ALL',
        uploadedById: userIds[0],
      })),
    });
    const first = await request(admin, '?paginated=1');
    assert.equal(first.items.length, 50);
    const second = await request(admin, '?cursor=' + first.nextCursor);
    assert.equal(new Set([...first.items, ...second.items].map((r) => r.id)).size, 53);
    assert.equal(second.nextCursor, null);
    assert.equal((await request(admin, '?q=handout&type=LINK&visibility=STUDENTS'))[0].id, row.id);
    assert.deepEqual(await request(admin, '?q=handout&visibility=ALL'), []);
    await request(librarian, path, 200, undefined, 'DELETE');
  } finally {
    await db.libraryResource.deleteMany({ where: { uploadedById: { in: userIds } } });
    await db.student.deleteMany({ where: { userId: { in: userIds } } });
    await db.classTeacher.deleteMany({ where: { classId: { in: classIds } } });
    await db.teacher.deleteMany({ where: { userId: { in: userIds } } });
    await db.class.deleteMany({ where: { id: { in: classIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.$disconnect();
  }
});
