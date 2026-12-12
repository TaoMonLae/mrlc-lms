import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';
import { schoolDateKey, schoolDayStart } from '../../shared/schoolTime';

const url = process.env.FAMILY_TEST_DATABASE_URL;
const base = process.env.FAMILY_TEST_BASE_URL;
const secret = process.env.FAMILY_TEST_SECRET;
const enabled = Boolean(
  url &&
  new URL(url).hostname === '127.0.0.1' &&
  new URL(url).pathname.startsWith('/family_tmp_') &&
  base &&
  new URL(base).hostname === '127.0.0.1' &&
  secret,
);

test('family inbox and guardian correspondence', { skip: !enabled }, async (t) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
  const users: string[] = [];
  const classId = randomUUID();
  const studentId = randomUUID();
  const createUser = async (role: 'ADMIN' | 'GUARDIAN' | 'TEACHER' | 'STAFF') => {
    const user = await db.user.create({
      data: { email: randomUUID() + '@example.test', firstName: 'Test', lastName: role, role },
    });
    users.push(user.id);
    const token = await signSessionToken(db, secret!, { role, userId: user.id, email: user.email }, 900);
    return (path: string, method = 'GET', body?: unknown) =>
      fetch(base + '/api/family/' + path, {
        method,
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
  };
  const ok = async (res: Response, status = 200) => {
    assert.equal(res.status, status, await res.clone().text());
    return res.json();
  };
  try {
    const staff = await createUser('STAFF');
    const guardian = await createUser('GUARDIAN');
    const teacher = await createUser('TEACHER');
    const guardianUserId = users[1];
    await db.class.create({ data: { id: classId, name: 'Test GED', level: 'GED', academicYear: '2026' } });
    await db.student.create({ data: { id: studentId, studentCode: randomUUID(), classId } });
    const link = await db.guardianStudentLink.create({ data: { guardianUserId, studentId } });
    const send = () =>
      guardian('messages', 'POST', { studentId, topic: 'LEARNING', body: 'Requesting the next reading list.' });
    await t.test(
      'pending messages stay visible beyond the answered history limit and replies use optimistic concurrency',
      async () => {
        assert.equal((await teacher('inbox')).status, 403);
        assert.equal((await guardian('inbox')).status, 403);
        await db.familyMessage.createMany({
          data: Array.from({ length: 201 }, () => ({
            studentId,
            guardianUserId,
            topic: 'LEARNING',
            body: 'Reading list',
            reply: 'Sent',
            status: 'ANSWERED',
            repliedAt: new Date(),
            guardianReadAt: new Date(),
          })),
        });
        const { id } = await ok(await send(), 201);
        const queue = await ok(await staff('inbox'));
        assert.equal(queue[0].id, id);
        assert.equal(queue.length, 201);
        const respond = (reply: string, expectedRepliedAt: string | null = null) =>
          staff('inbox/' + id, 'PATCH', { reply, expectedRepliedAt });
        const outcomes = await Promise.all([respond('First reply'), respond('Second reply')]);
        assert.deepEqual(outcomes.map((result) => result.status).sort(), [200, 409]);
        const version = await ok(outcomes.find((result) => result.ok)!);
        await db.familyMessage.update({ where: { id }, data: { createdAt: new Date('2020-01-01') } });
        const history = await ok(await guardian('messages?studentId=' + studentId));
        assert.equal(history[0].id, id);
        const update = await ok(await respond('Updated reply', version.repliedAt));
        const read = (repliedAt: string) =>
          guardian('messages/read', 'POST', { studentId, replies: [{ id, repliedAt }] });
        assert.deepEqual(await ok(await read(version.repliedAt)), { updated: 0, remaining: 1 });
        assert.deepEqual(await ok(await read(update.repliedAt)), { updated: 1, remaining: 0 });
        assert.ok((await db.familyMessage.findUniqueOrThrow({ where: { id } })).guardianReadAt);
      },
    );

    await t.test(
      'only adults can record consent and stale changes cannot override the latest choice',
      async () => {
        const choose = (scopes: string[], expectedConsentAt: string | null = null) =>
          staff('links/' + link.id + '/consent', 'PUT', { scopes, expectedConsentAt, note: 'Signed in person' });
        assert.equal((await choose(['FEES'])).status, 409);
        await db.student.update({ where: { id: studentId }, data: { dateOfBirth: new Date('1998-02-01') } });
        const record = await ok(await choose(['FEES']));
        assert.equal((await choose(['LEARNING'])).status, 409);
        assert.deepEqual((await ok(await choose([], record.learnerConsentAt))).learnerConsentScopes, []);
      },
    );

    await t.test(
      'concurrent notices, cancellation and acknowledgement cannot overwrite one another or excuse adjacent days',
      async () => {
        const today = schoolDateKey();
        const day = schoolDayStart(today)!.getTime();
        const absence = () =>
          guardian('absences', 'POST', {
            studentId,
            type: 'ILLNESS',
            startDate: today,
            endDate: today,
            reason: 'Sick today',
          });
        const requests = await Promise.all([absence(), absence()]);
        assert.deepEqual(requests.map((result) => result.status).sort(), [201, 409]);
        const { id } = await ok(
          requests.find((result) => result.ok)!,
          201,
        );
        const dates = [day - 1, day, day + 86400000, day + 86400000 + 28800000];
        const alert = await db.notification.create({
          data: {
            userId: guardianUserId,
            type: 'FAMILY_ABSENCE_RECORDED',
            sourceId: 'family-absence:' + studentId + ':' + today,
            title: 'Attendance alert',
            message: 'Marked absent today',
          },
        });
        const dedupeKey = 'notification:' + alert.id;
        await db.emailOutbox.create({
          data: { userId: guardianUserId, dedupeKey, toEmail: 'fixture@example.test', subject: 'Attendance alert' },
        });
        await db.attendance.createMany({
          data: dates.map((time) => ({
            date: new Date(time),
            studentId,
            classId,
            status: 'ABSENT',
            recordedById: users[2],
            remarks: 'Original remark',
          })),
        });
        const ack = () =>
          staff('absences/' + id + '/acknowledge', 'PATCH', { staffNote: 'Thank you.', markExcused: true });
        const results = await Promise.all([ack(), ack()]);
        assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
        assert.equal((await ok(results.find((result) => result.ok)!)).excusedRecords, 1);
        assert.equal((await guardian('absences/' + id + '/cancel', 'POST')).status, 409);
        const marks = await db.attendance.findMany({ where: { studentId }, orderBy: { date: 'asc' } });
        assert.deepEqual(
          marks.map((mark) => mark.status),
          ['ABSENT', 'EXCUSED', 'ABSENT', 'ABSENT'],
        );
        assert.ok(marks.every((mark) => mark.remarks === 'Original remark'));
        assert.equal(await db.notification.count({ where: { id: alert.id } }), 0);
        assert.equal(await db.emailOutbox.count({ where: { dedupeKey } }), 0);
      },
    );

    await t.test('former guardians cannot receive new replies', async () => {
      const { id } = await ok(await send(), 201);
      await db.guardianStudentLink.delete({ where: { id: link.id } });
      assert.equal((await staff('inbox/' + id, 'PATCH', { reply: 'Confidential information' })).status, 409);
      assert.equal((await db.familyMessage.findUniqueOrThrow({ where: { id } })).reply, null);
      assert.equal((await guardian('messages?studentId=' + studentId)).status, 404);
    });
  } finally {
    await db.emailOutbox.deleteMany({ where: { userId: { in: users } } });
    await db.attendance.deleteMany({ where: { studentId } });
    await db.student.deleteMany({ where: { id: studentId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
