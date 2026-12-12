import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';

const dbUrl = process.env.REPORT_TEST_DATABASE_URL;
const base = process.env.REPORT_TEST_BASE_URL;
const secret = process.env.REPORT_TEST_SECRET;
const url = dbUrl && new URL(dbUrl);
const enabled = url && url.hostname === '127.0.0.1' && url.port === '55491' && /^\/reports_tmp_\d+$/.test(url.pathname)
  && base === 'http://127.0.0.1:5893' && secret;

test('school reports respect class assignments, reporting periods and grading rules', { skip: !enabled }, async t => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl! }) });
  const users = (['ADMIN', 'TEACHER', 'ACCOUNTANT', 'STUDENT', 'CASE_WORKER'] as const).map(role => ({
    role, id: randomUUID(), email: randomUUID() + '@example.test', firstName: 'Test', lastName: role,
  }));
  const [, teacher] = users;
  const classIds = [randomUUID(), randomUUID(), randomUUID()];
  const [classId, otherClassId] = classIds;
  const studentIds = [randomUUID(), randomUUID(), randomUUID()];
  const [studentId, secondId, outsideId] = studentIds;
  const subjectId = randomUUID();
  const entryId = randomUUID();
  const substituteId = randomUUID();
  const feeStructureId = randomUUID();
  const dueDate = new Date('2026-02-10');
  try {
    await db.user.createMany({ data: users });
    await db.class.createMany({ data: classIds.map((id, index) => ({
      id, name: ['Class A', 'Class B', 'Class C'][index], academicYear: '2026', level: 'GED',
    })) });
    const { id: teacherId } = await db.teacher.create({
      data: { userId: teacher.id, teacherCode: randomUUID(), classes: { create: { classId } } },
    });
    await db.student.createMany({ data: studentIds.map((id, index) => ({
      id, studentCode: 'S' + index, preferredName: 'Student ' + index, identityNumber: randomUUID(),
      classId: id === outsideId ? otherClassId : classId,
    })) });
    const [admin, teaching, accountant, student, caseWorker] = await Promise.all(users.map(user =>
      signSessionToken(db, secret!, { userId: user.id, role: user.role, email: user.email }, 300)));
    const get = async (token: string, path: string, status = 200) => {
      const response = await fetch(base + '/api/reports/' + path, { headers: { Authorization: 'Bearer ' + token } });
      const data = await response.json();
      assert.equal(response.status, status, path + ' ' + JSON.stringify(data));
      return data;
    };

    await t.test('class options and student reports only return required fields for allowed roles', async () => {
      assert.deepEqual(await get(teaching, 'class-options'), [{ id: classId, name: 'Class A' }]);
      assert.equal((await get(accountant, 'class-options')).length, 3);
      await get(student, 'class-options', 403);
      await get(accountant, 'students', 403);
      const { rows } = await get(teaching, 'students');
      assert.deepEqual(rows.map((row: any) => row.name), ['Student 0', 'Student 1']);
      assert.equal('identityNumber' in rows[0], false);
      for (const path of ['students', 'attendance', 'classes', 'exams']) {
        await get(teaching, path + '?classId=' + otherClassId, 403);
        await get(admin, path + '?classId=a&classId=b', 400);
      }
    });

    await t.test('exam and class marks include real zeroes, exclude invalid attempts and take one best retake', async () => {
      await db.subject.create({ data: { id: subjectId, name: 'Math', code: randomUUID() } });
      for (const id of [classId, otherClassId]) {
        const { id: examId } = await db.exam.create({ data: {
          classId: id, title: 'Quiz', type: 'QUIZ', subjectId, date: dueDate, totalMarks: 100, attemptLimit: 4,
        } });
        const graded = {
          examId, state: 'SUBMITTED' as const, isCompleted: true, gradingStatus: 'COMPLETE', frozenContent: [{ points: 10 }],
        };
        await db.examAttempt.createMany({ data: id === classId ? [
          { ...graded, studentId, score: 8 },
          { ...graded, studentId, score: 5, attemptNumber: 2 },
          { ...graded, studentId, score: 10, attemptNumber: 3, invalidatedAt: new Date() },
          { ...graded, studentId: secondId, score: 9, gradingStatus: 'PENDING' },
        ] : [{ ...graded, studentId: outsideId, score: 0 }] });
      }
      const exam = await get(teaching, 'exams');
      assert.deepEqual(exam.rows, [{
        studentId, studentCode: 'S0', studentName: 'Student 0', className: 'Class A',
        scores: { Math: 80 }, average: 80, grade: 'A',
      }]);
      const classes = await get(admin, 'classes');
      assert.deepEqual(classes.rows.map((row: any) => row.overall), [80, 0, null]);
      assert.equal(classes.schoolOverall, 40);
      assert.deepEqual(classes.schoolAverages, { Math: 40 });
      assert.equal((await get(teaching, 'classes')).schoolOverall, 80);
      assert.equal((await get(admin, 'classes?classId=' + classIds[2])).schoolOverall, null);
      const summary = await get(teaching, 'summary');
      assert.deepEqual([summary.classes, summary.students, summary.exams], [1, 2, 1]);
      assert.deepEqual([summary.openCases, summary.feePayments, summary.todaysFeeCollection], [null, null, null]);
      assert.equal((await get(caseWorker, 'summary')).attendanceRate, null);
    });

    await t.test('daily and session attendance are separate and include late students', async () => {
      await db.timetableEntry.create({ data: {
        id: entryId, classId, subjectId, subjectName: 'Math', teacherId, dayOfWeek: 'MONDAY', startTime: '09:00', endTime: '10:00',
      } });
      await db.timetableEntry.create({ data: {
        id: substituteId, classId: classIds[2], subjectId, subjectName: 'Math', substituteTeacherId: teacherId,
        status: 'SUBSTITUTED', dayOfWeek: 'MONDAY', startTime: '10:00', endTime: '11:00',
      } });
      const options = await get(teaching, 'class-options?sessions=1');
      assert.deepEqual(options.map((option: any) => option.name), ['Class A', 'Class C']);
      await get(teaching, 'session-attendance?classId=' + classIds[2]);
      await get(teaching, 'attendance?classId=' + classIds[2], 403);
      const daily = { recordedById: teacher.id, classId, studentId };
      const session = { ...daily, timetableEntryId: entryId, date: new Date('2026-02-02') };
      await db.attendance.createMany({ data: [
        { ...daily, status: 'LATE', date: new Date('2026-02-01') },
        { ...daily, status: 'ABSENT', date: new Date('2026-03-01') },
        { ...session, status: 'LATE' },
        { ...session, studentId: secondId, status: 'ABSENT' },
      ] });
      const attendance = await get(teaching, 'attendance?month=2026-02');
      assert.equal((await get(teaching, 'attendance')).classAverage, 50);
      assert.equal(attendance.classAverage, 100);
      assert.equal(attendance.rows[0].total, 1);
      assert.equal(attendance.rows[0].className, 'Class A');
      const sessions = await get(teaching, 'session-attendance?startDate=2026-02-02&endDate=2026-02-02');
      assert.equal(sessions.overall.overallRate, 50);
      assert.equal(sessions.subjectStats[0].totalSessions, 1);
      assert.equal(sessions.subjectStats[0].totalRecords, 2);
      await get(teaching, 'session-attendance?classId=' + otherClassId, 403);
      await get(teaching, 'session-attendance?startDate=2026-02-03&endDate=2026-02-02', 400);
      await get(teaching, 'attendance?month=2026-13', 400);
    });

    await t.test('monthly cases and receipts follow school time and partial payments retain their original dates', async () => {
      const createdAt = new Date('2026-01-31T16:00:00Z');
      const next = new Date('2026-02-28T16:00:00Z');
      const record = { studentId, title: 'Test', description: 'Test', category: 'WELFARE' };
      await db.caseRecord.createMany({ data: [
        { ...record, createdAt, status: 'OPEN' },
        { ...record, createdAt, status: 'RESOLVED' },
        { ...record, createdAt: next, status: 'OPEN' },
      ] });
      await db.feePayment.create({ data: {
        studentId, amount: 100, paidAmount: 75, status: 'PARTIAL', dueDate, paidDate: next, billingMonth: '2026-02',
        collections: { create: [{ amount: 50, paymentDate: createdAt }, { amount: 25, paymentDate: next }] },
      } });
      const structure = await db.feeStructure.create({ data: {
        id: feeStructureId, name: 'Tuition', academicYear: 2026, effectiveFromDate: dueDate,
        items: { create: { name: 'Registration', amount: 50 } },
      }, include: { items: true } });
      await db.feeAssignment.create({ data: {
        studentId: secondId, feeStructureId, feeItemId: structure.items[0].id, baseAmount: 50,
        totalAmount: 50, outstandingAmount: 50, dueDate,
      } });
      const monthly = await get(admin, 'monthly-summary?month=2026-02');
      assert.equal(monthly.feeCollection, 50);
      assert.equal(monthly.avgAttendance, 100);
      assert.deepEqual(monthly.casesByCategory, [{ category: 'WELFARE', newCases: 2, resolved: 1, open: 1 }]);
      assert.equal(monthly.openCases, 1);
      assert.equal((await get(admin, 'monthly-summary?month=2026-04')).avgAttendance, null);
      await get(admin, 'monthly-summary?month=2026-13', 400);
      await get(teaching, 'monthly-summary', 403);
      assert.equal((await get(accountant, 'summary')).feeCollectionRate, 50);
      const fees = await get(accountant, 'fees?month=2026-02');
      assert.deepEqual([fees.totalExpected, fees.totalCollected, fees.outstanding], [150, 75, 75]);
      assert.equal((await get(admin, 'fees?status=PARTIAL')).rows[0].studentId, studentId);
      await get(admin, 'fees?status=invalid', 400);
      await get(teaching, 'fees', 403);
    });
  } finally {
    const students = { studentId: { in: studentIds } };
    await db.feeAssignment.deleteMany({ where: students });
    await db.feeStructure.deleteMany({ where: { id: feeStructureId } });
    await db.feePayment.deleteMany({ where: students });
    await db.caseRecord.deleteMany({ where: students });
    await db.attendance.deleteMany({ where: students });
    await db.timetableEntry.deleteMany({ where: { id: { in: [entryId, substituteId] } } });
    await db.examAttempt.deleteMany({ where: students });
    await db.exam.deleteMany({ where: { classId: { in: classIds } } });
    await db.subject.deleteMany({ where: { id: subjectId } });
    await db.classTeacher.deleteMany({ where: { classId } });
    await db.teacher.deleteMany({ where: { userId: teacher.id } });
    await db.student.deleteMany({ where: { id: { in: studentIds } } });
    await db.class.deleteMany({ where: { id: { in: classIds } } });
    await db.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } });
    await db.$disconnect();
  }
});
