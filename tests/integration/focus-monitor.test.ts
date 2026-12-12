import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';

const dbUrl = process.env.FOCUS_TEST_DATABASE_URL;
const base = process.env.FOCUS_TEST_BASE_URL;
const secret = process.env.FOCUS_TEST_SECRET;
const url = dbUrl && new URL(dbUrl);
const enabled = url && url.hostname === '127.0.0.1' && url.port === '55496' && /^\/focus_tmp_\d+$/.test(url.pathname)
  && base === 'http://127.0.0.1:5897' && secret;

test('focus monitor enforces class assignments and serializes competing actions', { skip: !enabled }, async t => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl! }) });
  const users = (['ADMIN', 'TEACHER', 'TEACHER', 'TEACHER', 'STUDENT', 'STUDENT', 'STUDENT', 'STUDENT'] as const).map((role, i) => ({
    role, id: randomUUID(), email: randomUUID() + '@example.test', firstName: 'Test', lastName: role + i,
    isActive: i !== 3 && i !== 6, isExternalLearner: i === 7,
  }));
  const [admin, teacher, other, inactiveTeacher, student, outside, inactive, external] = users;
  const classId = randomUUID();
  const otherClassId = randomUUID();
  const login = (user: typeof users[number]) => signSessionToken(db, secret!, { userId: user.id, role: user.role, email: user.email }, 300);
  const call = async (token: string, path: string, body?: object) => {
    const response = await fetch(base + '/api/focus/' + path, {
      method: path === 'monitor' ? 'GET' : path.endsWith('/time') ? 'PATCH' : 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };
  try {
    await db.user.createMany({ data: users });
    await db.class.createMany({ data: [classId, otherClassId].map((id, i) => ({ id, name: 'Class ' + i, level: 'GED', academicYear: '2026' })) });
    for (const user of [teacher, other, inactiveTeacher]) {
      await db.teacher.create({ data: {
        teacherCode: randomUUID(), userId: user.id, classes: { create: { classId: user === other ? otherClassId : classId } },
      } });
    }
    await db.student.createMany({ data: [student, outside, inactive, external].map(user => ({
      studentCode: randomUUID(), userId: user.id, classId: user === outside ? otherClassId : classId,
    })) });
    const [adminToken, teacherToken, otherToken, loginA, loginB] = await Promise.all([admin, teacher, other, student, student].map(login));
    const [first, second] = await Promise.all([call(loginA, 'session'), call(loginB, 'session')]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(first.data.id, second.data.id);
    assert.equal(first.data.endsAt, second.data.endsAt);
    assert.equal(await db.focusSession.count({ where: { studentUserId: student.id } }), 1);
    const { id, endsAt } = (await call(loginB, 'session')).data;
    const path = 'sessions/' + id + '/';
    const otherSessions = await db.focusSession.createManyAndReturn({ data: [outside, inactive, external].map(user => ({
      authSessionId: randomUUID(), studentUserId: user.id, endsAt: new Date(endsAt),
    })) });

    await t.test('only current staff see and can change sessions for active school accounts', async () => {
      assert.equal((await call(loginB, 'monitor')).status, 403);
      assert.equal((await call(adminToken, 'monitor')).data.length, 2);
      const assigned = await call(teacherToken, 'monitor');
      assert.deepEqual(assigned.data.map((row: any) => row.id), [id]);
      assert.equal(assigned.data[0].lastHeartbeatAt, null);
      assert.equal('authSessionId' in assigned.data[0], false);
      assert.equal((await call(otherToken, path + 'release')).status, 403);
      for (const row of otherSessions.filter(row => row.studentUserId !== outside.id)) {
        assert.equal((await call(adminToken, 'sessions/' + row.id + '/release')).status, 403);
      }
      await db.student.update({ where: { userId: student.id }, data: { classId: otherClassId } });
      assert.equal((await call(teacherToken, path + 'time', { minutesRemaining: 30 })).status, 403);
      assert.deepEqual((await call(teacherToken, 'monitor')).data, []);
      await db.student.update({ where: { userId: student.id }, data: { classId } });
    });

    await t.test('concurrent heartbeats and requests log one transition and alert only assigned active staff', async () => {
      assert.equal((await call(loginA, 'release-request')).status, 404);
      for (const action of ['heartbeat', 'release-request']) {
        const responses = await Promise.all([1, 2].map(() => call(loginB, action, action === 'heartbeat' ? { focused: false, fullscreen: false } : undefined)));
        assert.deepEqual(responses.map(result => result.status), [200, 200]);
      }
      const records = await db.focusEvent.findMany({ where: { sessionId: id }, orderBy: { createdAt: 'asc' } });
      assert.deepEqual(records.map(record => record.type), ['LMS_LOST_FOCUS', 'RELEASE_REQUESTED']);
      const alerts = await db.notification.findMany({ where: { sourceId: { startsWith: 'focus:' + id + ':' } } });
      assert.deepEqual(alerts.map(alert => alert.userId).sort(), [admin.id, admin.id, teacher.id, teacher.id].sort());
      assert.equal((await call(adminToken, 'monitor')).data[0].id, id);
    });

    await t.test('two staff working from the same row get one time change and one release decision', async () => {
      const results = await Promise.all([teacherToken, adminToken].map(token =>
        call(token, path + 'time', { deltaMinutes: 15, expectedEndsAt: endsAt })));
      assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
      const current = (await call(teacherToken, 'monitor')).data[0];
      assert.equal(Date.parse(current.endsAt) - Date.parse(endsAt), 15 * 60_000);
      const snapshot = { expectedEndsAt: current.endsAt, expectedReleaseRequestedAt: current.releaseRequestedAt };
      const decisions = await Promise.all([call(teacherToken, path + 'deny', snapshot), call(adminToken, path + 'release', snapshot)]);
      assert.deepEqual(decisions.map(result => result.status).sort(), [200, 409]);
      assert.equal(await db.focusEvent.count({ where: { sessionId: id, type: 'TIME_CHANGED' } }), 1);
      assert.equal(await db.focusEvent.count({ where: { sessionId: id, type: { in: ['RELEASE_APPROVED', 'RELEASE_DENIED'] } } }), 1);
      assert.equal((await call(teacherToken, path + 'release', snapshot)).status, 409);
    });
  } finally {
    const userId = { in: users.map(user => user.id) };
    await db.classTeacher.deleteMany({ where: { teacher: { userId } } });
    await db.teacher.deleteMany({ where: { userId } });
    await db.student.deleteMany({ where: { userId } });
    await db.user.deleteMany({ where: { id: userId } });
    await db.class.deleteMany({ where: { id: { in: [classId, otherClassId] } } });
    await db.$disconnect();
  }
});
