import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { schoolDateKey } from '../../shared/schoolTime';
import { signSessionToken } from './sessionToken';

const connectionString = process.env.LIFE_TEST_DATABASE_URL;
const base = process.env.LIFE_TEST_BASE_URL;
const secret = process.env.LIFE_TEST_SECRET;
const url = connectionString && new URL(connectionString);
const enabled =
  url &&
  url.hostname === '127.0.0.1' &&
  url.port === '55483' &&
  /^\/life_tmp_\d+$/.test(url.pathname) &&
  base === 'http://127.0.0.1:5883' &&
  secret;

test('student life workflows in an isolated school', { skip: !enabled }, async (t) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const users = (['ADMIN', 'CASE_WORKER', 'STUDENT', 'TEACHER'] as const).map((role) => ({
    role,
    firstName: 'Test',
    lastName: role,
    id: randomUUID(),
    email: randomUUID() + '@example.test',
  }));
  const studentId = randomUUID();
  const classId = randomUUID();
  const dutyDefinitionId = randomUUID();
  const rosters = [randomUUID(), randomUUID()];
  const today = schoolDateKey();
  const month = today.slice(0, 7);
  try {
    await db.user.createMany({ data: users });
    const [admin, worker, student, teacher] = await Promise.all(
      users.map((u) => signSessionToken(db, secret!, { role: u.role, userId: u.id, email: u.email }, 300)),
    );
    await db.class.create({ data: { id: classId, name: 'Test', level: 'GED', academicYear: '2026' } });
    await db.student.create({ data: { id: studentId, userId: users[2].id, studentCode: studentId, classId } });
    async function request(
      token: string,
      path: string,
      status = 200,
      body?: object,
      method = body ? 'POST' : 'GET',
    ) {
      const response = await fetch(base + '/api/' + path, {
        method,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      const data = await response.json();
      assert.equal(response.status, status, method + ' ' + path + ' ' + JSON.stringify(data));
      return data;
    }
    await t.test(
      'case workers can save edits, stale updates conflict, and student fields stay limited',
      async () => {
        const options = await request(worker, 'student-life/students');
        assert.equal(options[0].id, studentId);
        assert.deepEqual(Object.keys(options[0].user).sort(), ['firstName', 'lastName']);
        await request(student, 'student-life/students', 403);
        const fields = {
          category: 'PROTECTION',
          title: 'Follow up',
          description: 'Test concern',
          priority: 'URGENT',
        };
        const created = await request(worker, 'cases', 201, { studentId, ...fields });
        const path = 'cases/' + created.id;
        const edit = { ...fields, priority: 'CRITICAL', status: 'IN_PROGRESS', updatedAt: created.updatedAt };
        await request(teacher, path, 403, edit, 'PATCH');
        await request(worker, path, 400, { ...edit, status: 'FOLLOW_UP' }, 'PATCH');
        await request(worker, path, 200, edit, 'PATCH');
        await request(worker, path, 409, edit, 'PATCH');
        await request(teacher, path + '/notes', 403, { content: 'Test' });
        await request(worker, path + '/notes', 201, { content: 'Test' });
        const item = await request(admin, path);
        assert.equal(item.status, 'IN_PROGRESS');
        assert.equal(item.priority, 'CRITICAL');
        assert.equal(item.notes.length, 1);
        assert.deepEqual(Object.keys(item.student.user).sort(), ['firstName', 'lastName']);
        const list = await request(worker, 'cases');
        assert.equal(list[0]._count.notes, 1);
        assert.equal(list[0].notes, undefined);
      },
    );
    await t.test('duty type codes survive gaps and durations can be cleared', async () => {
      const create = (name: string) =>
        request(admin, 'duty-definitions', 201, { name, type: 'COOKING', durationMinutes: 20 });
      const first = await create('First');
      const second = await create('Second');
      await request(admin, 'duty-definitions/' + first.id, 200, undefined, 'DELETE');
      const third = await create('Third');
      assert.notEqual(third.code, second.code);
      assert.equal(
        (await request(admin, 'duty-definitions/' + third.id, 200, { durationMinutes: null }, 'PUT'))
          .durationMinutes,
        null,
      );
      for (const row of [second, third])
        await request(admin, 'duty-definitions/' + row.id, 200, undefined, 'DELETE');
    });
    await t.test('published assignments count once across performance and participation', async () => {
      await db.dutyDefinition.create({
        data: { id: dutyDefinitionId, name: 'Cooking', type: 'COOKING', code: dutyDefinitionId },
      });
      const date = new Date(today);
      for (const [index, id] of rosters.entries()) {
        await db.dutyRoster.create({
          data: { id, name: id, status: index ? 'DRAFT' : 'PUBLISHED', startDate: date, endDate: date },
        });
        await db.dutyAssignment.create({
          data: {
            rosterId: id,
            studentId,
            dutyDefinitionId,
            scheduledDate: date,
            status: 'COMPLETED',
            rating: index ? 1 : 5,
            pointsEarned: 2,
          },
        });
      }
      const board = await request(admin, 'duty-performance/leaderboard?startDate=' + today + '&endDate=' + today);
      assert.equal(board.leaderboard[0].totalPoints, 2);
      assert.equal(board.leaderboard[0].totalAssigned, 1);
      await request(admin, 'duty-performance/leaderboard?startDate=2026-05-02&endDate=2026-05-01', 400);
      assert.equal((await request(student, 'duty-performance/' + studentId)).history.length, 1);
      const rating = {
        english: 4,
        presence: null,
        extracurricular: null,
        respect: null,
        cookingOverride: null,
        cleaningOverride: null,
      };
      const saved = await request(admin, 'participation/ratings/' + studentId + '/' + month, 200, rating, 'PUT');
      assert.equal(saved.duty.cooking.value, 5);
      assert.equal(saved.rating.english, 4);
      const path = 'duty-assignments/' + (await request(student, 'duty-performance/' + studentId)).history[0].id;
      const changed = await request(admin, path, 200, { status: 'EXCUSED' }, 'PUT');
      assert.equal(changed.rating, null);
      await request(admin, path, 400, { rating: 3 }, 'PUT');
    });
    await t.test('conduct records and intervention reviews persist', async () => {
      const rule = await db.conductRule.create({
        data: { code: randomUUID(), title: 'Conduct', description: 'Test', article: 'Test', articleOrder: 1 },
      });
      try {
        await request(worker, 'conduct/violations/batch', 201, {
          studentId,
          ruleIds: [rule.id],
          note: 'Test note',
        });
        assert.equal((await request(worker, 'conduct/students/' + studentId + '/summary')).total, 1);
        assert.equal((await request(worker, 'conduct/violations?studentId=' + studentId))[0].note, 'Test note');
      } finally {
        await db.ruleViolation.deleteMany({ where: { ruleId: rule.id } });
        await db.conductRule.delete({ where: { id: rule.id } });
      }
      const plan = { studentId, title: 'Review attendance', reason: 'Test reason', dueDate: today };
      await request(admin, 'interventions', 400, { ...plan, dueDate: '2026-02-30' });
      const people = await request(admin, 'interventions/assignees?studentId=' + studentId);
      assert.deepEqual(people.map((u: { role: string }) => u.role).sort(), ['ADMIN', 'CASE_WORKER']);
      await request(admin, 'interventions', 400, { ...plan, assignedToId: users[3].id });
      const created = await request(admin, 'interventions', 201, plan);
      assert.equal((await request(admin, 'student-success')).students[0].activeInterventions, 1);
      await request(admin, 'interventions/' + created.id, 200, { status: 'COMPLETED' }, 'PATCH');
      assert.equal((await request(admin, 'student-success')).students[0].activeInterventions, 0);
    });
  } finally {
    await db.caseRecord.deleteMany({ where: { studentId } });
    await db.interventionPlan.deleteMany({ where: { studentId } });
    await db.participationRating.deleteMany({ where: { studentId } });
    await db.dutyRoster.deleteMany({ where: { id: { in: rosters } } });
    await db.dutyDefinition.deleteMany({ where: { id: dutyDefinitionId } });
    await db.student.deleteMany({ where: { id: studentId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await db.$disconnect();
  }
});
