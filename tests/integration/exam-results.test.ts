import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';

const dbUrl = process.env.EXAM_ACCESS_TEST_DATABASE_URL;
const base = process.env.EXAM_ACCESS_TEST_BASE_URL;
const secret = process.env.EXAM_ACCESS_TEST_SECRET;
const enabled = dbUrl && new URL(dbUrl).hostname === '127.0.0.1' && new URL(dbUrl).port === '55489' && base === 'http://127.0.0.1:5891' && secret;

test('exam results agree across grading, student views and gradebook sync', { skip: !enabled }, async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl! }) });
  const classId = randomUUID(), subjectId = randomUUID(), examId = randomUUID(), studentId = randomUUID();
  const users = (['TEACHER', 'STUDENT'] as const).map(role => ({
    role, id: randomUUID(), email: randomUUID() + '@example.test', firstName: 'Test', lastName: role,
  }));
  const [teacher, student] = users;
  try {
    await db.user.createMany({ data: users });
    await db.class.create({ data: { id: classId, name: 'Exam results test', academicYear: '2026', level: 'GED' } });
    await db.subject.create({ data: { id: subjectId, name: 'Test math', code: randomUUID() } });
    await db.teacher.create({ data: { userId: teacher.id, teacherCode: randomUUID(), classes: { create: { classId } } } });
    await db.student.create({ data: { id: studentId, userId: student.id, studentCode: randomUUID(), classId } });
    const exam = await db.exam.create({ data: {
      id: examId, title: 'Proportions', type: 'QUIZ', date: new Date(), status: 'PUBLISHED',
      classId, subjectId, ownerId: teacher.id, totalMarks: 100, attemptLimit: 2,
      resultPolicy: { create: { releaseMode: 'AFTER_GRADING' } },
      questions: { create: [
        { type: 'MCQ', points: 4, text: 'Double 3', options: ['5', '6'], correctAnswer: '1' },
        { type: 'ESSAY', points: 6, text: 'Explain your reasoning.' },
      ] },
    }, include: { questions: true } });
    const rubric = await db.gradingRubric.create({ data: {
      examId, questionId: exam.questions.find(q => q.type === 'ESSAY')!.id, title: 'Working', maxScore: 6,
      criteria: { create: [{ label: 'Explanation', maxScore: 4 }, { label: 'Method', maxScore: 2, orderIndex: 1 }] },
    } });
    const [teacherToken, studentToken] = await Promise.all(users.map(user =>
      signSessionToken(db, secret!, { userId: user.id, role: user.role, email: user.email }, 300)));
    const request = async (token: string, path: string, body?: object, expected = 200) => {
      const response = await fetch(base + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      const data = await response.json();
      assert.equal(response.status, expected, path + ' ' + JSON.stringify(data));
      return data;
    };
    const sync = () => request(teacherToken, `exams/${examId}/sync-gradebook`, {});
    const { attempt, exam: paper } = await request(studentToken, `exam2/${examId}/start`, {}, 201);
    assert.equal(paper.totalMarks, 10);
    const submitted = await request(studentToken, `attempts/${attempt.id}/submit`, {
      sessionToken: attempt.sessionToken,
      answers: exam.questions.map(q => ({ questionId: q.id, answerText: q.type === 'ESSAY' ? '3 + 3' : '6', selectedOptions: [] })),
    });
    assert.equal(submitted.state, 'PENDING_GRADING');
    const detail = () => request(studentToken, `attempts/${attempt.id}/result`);
    assert.equal((await detail()).released, false);
    assert.equal((await request(studentToken, 'student/exams')).submitted[0].status, 'Grading');
    const [pending] = await request(teacherToken, 'grading/queue?examId=' + examId);
    assert.equal(pending.rubricId, rubric.id);
    assert.equal(pending.attempt.frozenContent, undefined);
    const [explanation, method] = pending.rubric.criteria;
    const responsePath = `grading/${attempt.id}/${pending.questionId}`;
    const marks = { criterionScores: { [explanation.id]: 2, [method.id]: 1 }, overallComment: 'Show the steps.', expectedUpdatedAt: pending.updatedAt };
    const mark = await request(teacherToken, responsePath, marks);
    assert.equal(mark.score, 3);
    await request(teacherToken, responsePath, marks, 409);
    const finalizePath = `grading/${mark.id}/finalize`;
    await request(teacherToken, finalizePath, { expectedUpdatedAt: pending.updatedAt }, 409);
    await request(teacherToken, finalizePath, { expectedUpdatedAt: mark.updatedAt });
    assert.deepEqual(await request(teacherToken, 'grading/queue?examId=' + examId), []);
    assert.deepEqual(await request(teacherToken, `grading/queue?status=ALL&attemptId=${attempt.id}&questionId=unknown`), []);
    const graded = await request(teacherToken, `grading/queue?status=ALL&attemptId=${attempt.id}&questionId=${pending.questionId}`);
    assert.equal(graded[0].status, 'FINALIZED');
    const result = await detail();
    assert.equal(result.title, exam.title);
    assert.equal(result.score, 7);
    assert.equal(result.totalMarks, 10);
    assert.equal(result.questions.find((q: any) => q.id === pending.questionId).feedback, 'Show the steps.');

    const createAttempt = (attemptNumber: number, score: number, invalidatedAt: Date | null) => db.examAttempt.create({ data: {
      studentId, examId, attemptNumber, score, state: 'AUTO_SUBMITTED', gradingStatus: 'COMPLETE',
      completedAt: new Date(), isCompleted: true, invalidatedAt, frozenContent: [{ id: 'bank', points: 20 }],
    } });
    await createAttempt(2, 10, null);
    await createAttempt(3, 20, new Date());
    const list = await request(studentToken, 'student/exams');
    assert.deepEqual(list.submitted.map((row: any) => [row.released, row.score]), [[true, '10/20'], [true, '7/10']]);
    assert.ok(list.submitted.every((row: any) => row.submittedAt.endsWith('Z')));
    const results = await request(studentToken, 'student/results');
    assert.equal(results.average, 60);
    assert.equal(results.results.length, 2);
    assert.ok(results.results.every((row: any) => row.date.endsWith('Z')));
    assert.equal((await request(teacherToken, 'teacher/exams')).find((row: any) => row.id === examId).avg, '60%');
    assert.equal((await request(studentToken, 'student/dashboard')).stats.examAverage, 60);

    await db.examResultPolicy.update({ where: { examId }, data: { showScore: false } });
    assert.equal((await detail()).score, undefined);
    assert.equal((await request(studentToken, 'student/results')).results.length, 0);
    await request(teacherToken, `exams/${examId}/sync-gradebook`, {}, 400);
    await db.examResultPolicy.update({ where: { examId }, data: { showScore: true } });
    const manual = await db.gradeItem.create({ data: { classId, subjectId, category: 'QUIZ', title: exam.title, maxMarks: 20, date: exam.date } });
    await request(teacherToken, `exams/${examId}/sync-gradebook`, {}, 409);
    assert.equal((await db.gradeItem.findUniqueOrThrow({ where: { id: manual.id } })).maxMarks, 20);
    await db.gradeItem.update({ where: { id: manual.id }, data: { title: 'Practice quiz' } });
    const [first, second] = await Promise.all([sync(), sync()]);
    assert.equal(first.gradeItemId, second.gradeItemId);
    const grades = await db.grade.findMany({ where: { studentId } });
    assert.deepEqual(grades.map(row => row.marks), [70]);
  } finally {
    await db.gradeItem.deleteMany({ where: { classId } });
    await db.examAnswer.deleteMany({ where: { attempt: { examId } } });
    await db.examAttempt.deleteMany({ where: { examId } });
    await db.gradingRubric.deleteMany({ where: { examId } });
    await db.exam.deleteMany({ where: { id: examId } });
    await db.classTeacher.deleteMany({ where: { classId } });
    await db.student.deleteMany({ where: { id: studentId } });
    await db.teacher.deleteMany({ where: { userId: teacher.id } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.subject.deleteMany({ where: { id: subjectId } });
    await db.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } });
    await db.$disconnect();
  }
});
