import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';

const url = process.env.GRADEBOOK_TEST_DATABASE_URL;
const base = process.env.GRADEBOOK_TEST_BASE_URL;
const secret = process.env.GRADEBOOK_TEST_SESSION_SECRET;
const enabled = url && new URL(url).host === '127.0.0.1:55484' && base === 'http://127.0.0.1:5884' && secret;

test('gradebook writes, progress and class reports', { skip: !enabled }, async t => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
  const users: string[] = [];
  const classId = randomUUID();
  const subjectId = randomUUID();
  const studentId = randomUUID();
  const blankStudentId = randomUUID();
  const unassignedId = randomUUID();
  const examId = randomUUID();
  const requestAs = async (role: 'TEACHER' | 'STUDENT') => {
    const email = randomUUID() + '@example.test';
    const { id: userId } = await db.user.create({ data: { role, email, firstName: role, lastName: 'Gradebook' } });
    users.push(userId);
    const token = await signSessionToken(db, secret!, { role, userId, email }, 300);
    const request = (path: string, method = 'GET', body?: object) => fetch(base + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { userId, request };
  };
  const ok = async (response: Response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  };
  try {
    await db.class.create({ data: { id: classId, name: 'Gradebook test', level: 'GED', academicYear: '2026' } });
    await db.subject.create({ data: { id: subjectId, name: 'Math', code: randomUUID(), classes: { create: { classId } } } });
    const owner = await requestAs('TEACHER');
    const colleague = await requestAs('TEACHER');
    const outsider = await requestAs('TEACHER');
    const learner = await requestAs('STUDENT');
    for (const { userId } of [owner, colleague, outsider]) {
      await db.teacher.create({
        data: { userId, teacherCode: randomUUID(), classes: userId === outsider.userId ? undefined : { create: { classId } } },
      });
    }
    await db.student.createMany({ data: [
      { id: studentId, classId, userId: learner.userId, studentCode: randomUUID() },
      { id: blankStudentId, classId, userId: (await requestAs('STUDENT')).userId, studentCode: randomUUID() },
      { id: unassignedId, userId: (await requestAs('STUDENT')).userId, studentCode: randomUUID() },
    ] });
    const matrixUrl = '/api/gradebook?classId=' + classId;
    const progressUrl = '/api/gradebook/student/' + studentId;
    const reportUrl = '/api/reports/class-performance?classId=' + classId;
    const draft = { title: 'Fractions', classId, subjectId, category: 'QUIZ', maxMarks: 10 };
    const { id: gradeItemId } = await ok(await owner.request('/api/grade-items', 'POST', draft), 201);
    const save = (entries: unknown[], expectedMaxMarks = 10) =>
      owner.request('/api/grades/bulk', 'POST', { gradeItemId, entries, expectedMaxMarks });

    await t.test('invalid entries abort the batch, unchanged rows retain attribution and blank rows stay empty', async () => {
      const entry = { studentId, marks: 8, comment: 'Good' };
      assert.equal((await save([entry, null])).status, 400);
      assert.equal((await save([entry, { studentId: unassignedId, marks: 1 }])).status, 400);
      assert.equal(await db.grade.count({ where: { gradeItemId } }), 0);
      assert.equal((await ok(await save([entry, { studentId: blankStudentId, marks: null }]))).changed, 1);
      const unchanged = await ok(await colleague.request('/api/grades/bulk', 'POST', { gradeItemId, entries: [entry] }));
      assert.equal(unchanged.changed, 0);
      const grades = await db.grade.findMany({ where: { gradeItemId } });
      assert.equal(grades.length, 1);
      assert.equal(grades[0].gradedById, owner.userId);
      assert.equal((await owner.request('/api/grade-items/' + gradeItemId, 'PUT', { maxMarks: 7 })).status, 409);
      assert.equal((await save([{ studentId, marks: 6 }], 7)).status, 409);
    });

    await t.test('only one concurrent edit succeeds and omitted feedback survives', async () => {
      const matrix = await ok(await owner.request(matrixUrl));
      const row = matrix.rows.find((r: { studentId: string }) => r.studentId === studentId);
      const expectedUpdatedAt = row.grades[gradeItemId].updatedAt;
      assert.ok(expectedUpdatedAt);
      const responses = await Promise.all([3, 4].map(marks => save([{ studentId, marks, expectedUpdatedAt }])));
      assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
      const grade = await db.grade.findFirstOrThrow({ where: { gradeItemId, studentId } });
      assert.equal(grade.comment, 'Good');
      assert.equal(grade.marks, responses[0].status === 200 ? 3 : 4);
    });

    await t.test('class totals, subject filters and progress use the same category weights', async () => {
      await ok(await save([{ studentId, marks: 0 }]));
      const general = await ok(await owner.request('/api/grade-items', 'POST', { ...draft, subjectId: null, category: 'FINAL' }), 201);
      await ok(await owner.request('/api/grades/bulk', 'POST', { gradeItemId: general.id, entries: [{ studentId, marks: 10 }] }));
      await ok(await owner.request('/api/category-weights', 'PUT', { classId, weights: { QUIZ: 25, FINAL: 75 } }));
      const matrix = await ok(await owner.request(matrixUrl));
      assert.equal(matrix.rows.find((r: { studentId: string }) => r.studentId === studentId).overall, 75);
      const report = await ok(await owner.request(reportUrl));
      assert.equal(report.classAverage, 75);
      assert.equal(report.gradedCount, 1);
      assert.equal(report.readinessDistribution.MATH.NOT_READY, 2);
      assert.equal((await ok(await owner.request(reportUrl + '&subjectId=' + subjectId))).classAverage, 0);
      assert.equal((await ok(await learner.request('/api/student/grades'))).termAverage, 75);
    });

    await t.test('homework stays read-only and hidden grades do not affect another teacher’s report', async () => {
      const homework = await ok(await owner.request('/api/homework', 'POST', {
        title: 'Worksheet', classId, maxMarks: 10, dueDate: '2026-12-01',
      }), 201);
      const path = '/api/homework/' + homework.id;
      await ok(await owner.request(path + '/mark', 'POST', { studentId, status: 'MARKED', score: 1 }));
      const synced = await ok(await owner.request(path + '/sync-gradebook', 'POST'));
      const matrix = await ok(await owner.request(matrixUrl));
      assert.ok(matrix.items.some((item: { homeworkId: string }) => item.homeworkId === homework.id));
      const edit = { gradeItemId: synced.gradeItemId, entries: [{ studentId, marks: 9 }] };
      assert.equal((await owner.request('/api/grades/bulk', 'POST', edit)).status, 409);
      assert.equal((await colleague.request('/api/grades/bulk', 'POST', edit)).status, 403);
      assert.equal((await ok(await colleague.request(progressUrl))).termAverage, 75);
      assert.equal((await ok(await colleague.request(reportUrl))).classAverage, 75);
      assert.ok((await ok(await owner.request(reportUrl))).classAverage < 75);
    });

    await t.test('readiness enforces class access and excludes scores until release', async () => {
      const readiness = { studentId, subject: 'MATH', status: 'READY' };
      assert.equal((await outsider.request('/api/ged-readiness?classId=' + classId)).status, 403);
      assert.equal((await outsider.request('/api/ged-readiness', 'PUT', readiness)).status, 403);
      assert.equal((await owner.request('/api/gradebook/student/' + unassignedId)).status, 403);
      await db.exam.create({ data: {
        id: examId, classId, subjectId, title: 'Math', date: new Date(), type: 'QUIZ', totalMarks: 10,
        resultPolicy: { create: { releaseMode: 'HIDDEN' } },
        attempts: { create: [{ studentId, state: 'FINALIZED', isCompleted: true, score: 8 }] },
      } });
      const math = async () => (await ok(await learner.request('/api/student/grades'))).gedReadiness.find((s: { subject: string }) => s.subject === 'MATH');
      assert.equal((await math()).attemptCount, 0);
      await db.examResultPolicy.update({ where: { examId }, data: { releaseMode: 'IMMEDIATE' } });
      assert.equal((await math()).examAverage, 80);
    });
  } finally {
    await db.examAttempt.deleteMany({ where: { examId } });
    await db.exam.deleteMany({ where: { id: examId } });
    await db.homework.deleteMany({ where: { classId } });
    await db.gradeItem.deleteMany({ where: { classId } });
    await db.categoryWeight.deleteMany({ where: { classId } });
    await db.student.deleteMany({ where: { id: { in: [studentId, blankStudentId, unassignedId] } } });
    await db.classTeacher.deleteMany({ where: { classId } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.subject.deleteMany({ where: { id: subjectId } });
    await db.auditLog.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
