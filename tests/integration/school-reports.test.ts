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
  const secondEntryId = randomUUID();
  const cancelledEntryId = randomUUID();
  const outsideEntryId = randomUUID();
  const otherTeacherId = randomUUID();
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
    const request = async (token: string, path: string, status = 200, body?: object, method = body ? 'POST' : 'GET') => {
      const response = await fetch(base + '/api/' + path, {
        method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      const data = await response.json();
      assert.equal(response.status, status, path + ' ' + JSON.stringify(data));
      return data;
    };
    const get = (token: string, path: string, status = 200) => request(token, 'reports/' + path, status);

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
        id: entryId, classId, subjectId, subjectName: 'Math', teacherId, teacherName: 'Test Teacher',
        dayOfWeek: 'MONDAY', startTime: '09:00', endTime: '10:00',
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

    await t.test('one student can have daily marks and multiple sessions on the same day, including simultaneous corrections', async () => {
      await db.teacher.create({ data: { id: otherTeacherId, teacherCode: randomUUID() } });
      const common = { classId, dayOfWeek: 'MONDAY', startTime: '11:00', endTime: '12:00', subjectName: 'Mon' };
      await db.timetableEntry.createMany({ data: [
        { ...common, id: secondEntryId, teacherId: otherTeacherId, teacherName: 'Original teacher',
          substituteTeacherId: teacherId, substituteTeacherName: 'Test Teacher', status: 'SUBSTITUTED' },
        { ...common, id: cancelledEntryId, teacherId, status: 'CANCELLED' },
        { ...common, id: outsideEntryId, classId: otherClassId, teacherId: otherTeacherId, teacherName: 'Original teacher' },
      ] });
      const date = '2026-03-02';
      const daily = { date, classId, records: [{ studentId, status: 'PRESENT' }] };
      const first = { timetableEntryId: entryId, records: [{ studentId, status: 'EXCUSED' }] };
      const second = { timetableEntryId: secondEntryId, records: [{ studentId, status: 'LATE' }] };
      const bulk = { date, sessionRecords: [first, second] };
      const write = (body: object, status = 200) => request(teaching, 'attendance', status, body);
      const writeBulk = (body: object, status = 200) => request(teaching, 'attendance/bulk', status, body);
      const where = { studentId, classId, date: new Date(date) };
      await writeBulk({ date, sessionRecords: [first, { ...second, records: [{ studentId: outsideId, status: 'LATE' }] }] }, 400);
      await writeBulk({ date, sessionRecords: [first, first] }, 400);
      await writeBulk({ date, sessionRecords: [{ ...first, records: [{ studentId, status: 'BAD' }] }] }, 400);
      await write({ ...daily, records: [...daily.records, ...daily.records] }, 400);
      await write({ ...daily, timetableEntryId: cancelledEntryId }, 400);
      await write({ ...daily, timetableEntryId: outsideEntryId }, 403);
      await write({ ...daily, timetableEntryId: entryId, date: '2026-03-03' }, 400);
      await write({ ...daily, date: '2026-02-30' }, 400);
      await write({ ...daily, date: '9999-01-01' }, 400);
      await request(admin, 'attendance', 403, daily);
      assert.equal(await db.attendance.count({ where }), 0);
      const batch = await writeBulk(bulk);
      assert.deepEqual([batch.sessionsSuccessful, batch.totalRecords], [2, 2]);
      const correction = { date, classId, timetableEntryId: entryId, records: [{ studentId, status: 'ABSENT' }] };
      await Promise.all([write(daily), write(daily), write(correction), write(correction)]);
      assert.equal(await db.attendance.count({ where }), 3);
      const read = (suffix: string, status = 200) => request(teaching, 'attendance?date=' + date + suffix, status);
      const result = await read('&classId=' + classId);
      assert.equal(result.attendances[0].status, 'PRESENT');
      assert.equal('identityNumber' in result.attendances[0].student, false);
      assert.equal((await read('&timetableEntryId=' + entryId)).attendances[0].status, 'ABSENT');
      assert.equal((await read('&timetableEntryId=' + secondEntryId)).attendances[0].status, 'LATE');
      await read('&classId=' + otherClassId + '&timetableEntryId=' + entryId, 400);
      await read('&classId=' + classId + '&date=2026-03-02', 400);
      const edit = (body: object, status: number) => request(admin, 'timetable/' + entryId, status, body, 'PUT');
      assert.equal((await edit({ classId, subjectId, room: '9' }, 200)).room, '9');
      assert.match((await edit({ classId: otherClassId }, 409)).error, /attendance/);
      assert.match((await edit({ subjectId: randomUUID() }, 409)).error, /attendance/);
      await request(admin, 'timetable/' + entryId, 409, undefined, 'DELETE');
      assert.equal(await db.attendance.count({ where }), 3);
    });

    await t.test('analytics apply school dates, teacher access, class and subject filters, and exclude cancelled sessions', async () => {
      const date = '2026-03-02';
      const common = { recordedById: teacher.id, classId: otherClassId, studentId: outsideId, date: new Date(date) };
      await db.attendance.createMany({ data: [
        { ...common, status: 'PRESENT', timetableEntryId: outsideEntryId },
        { ...common, status: 'ABSENT', date: new Date('2026-03-02T15:59:59Z') },
        { ...common, status: 'LATE', date: new Date('2026-03-02T16:00:00Z') },
        { ...common, classId, studentId, status: 'PRESENT', timetableEntryId: cancelledEntryId },
      ] });
      const range = 'startDate=' + date + '&endDate=' + date;
      const analytics = (token: string, filters: string, status = 200) =>
        request(token, 'analytics/attendance?' + range + '&' + filters, status);
      const daily = await analytics(teaching, 'mode=daily');
      assert.deepEqual(daily.period, { start: date, end: date });
      assert.deepEqual(daily.overall, { totalRecords: 1, present: 1, absent: 0, late: 0, excused: 0, rate: 100, uniqueStudents: 1 });
      assert.deepEqual(daily.byClass.map((row: any) => row.classId), [classId]);
      assert.equal(daily.bySubject, undefined);
      const all = await analytics(admin, 'mode=daily&classId=all');
      assert.deepEqual(all.trend.map((row: any) => [row.date, row.total, row.rate]), [[date, 2, 50]]);
      assert.equal((await get(admin, 'attendance?' + range)).classAverage, 50);
      const sessions = await analytics(teaching, 'mode=session&groupBy=both');
      assert.deepEqual(sessions.overall, { totalRecords: 2, present: 0, absent: 1, late: 1, excused: 0, rate: 50, uniqueStudents: 1 });
      assert.equal(sessions.byTeacher, undefined);
      assert.deepEqual(sessions.bySubject.map((s: any) => [s.subjectName, s.rate]), [['Math', 0], ['Mon', 100]]);
      const mapped = await analytics(admin, 'mode=session&groupBy=teacher&classId=' + classId);
      assert.equal(mapped.bySubject, undefined);
      assert.deepEqual(mapped.byTeacher.map((t: any) => [t.teacherId, t.total, t.rate]), [[teacherId, 2, 50]]);
      const subjects = await analytics(admin, 'mode=session&groupBy=subject&subjectId=' + subjectId);
      assert.equal(subjects.byTeacher, undefined);
      assert.equal(subjects.overall.totalRecords, 1);
      assert.equal((await analytics(admin, 'groupBy=both')).overall.totalRecords, 3);
      assert.equal((await get(teaching, 'session-attendance?' + range + '&subjectId=' + subjectId)).overall.totalRecords, 1);
      assert.deepEqual((await analytics(teaching, 'mode=session&classId=' + classIds[2])).trend, []);
      for (const mode of ['daily', 'session']) await analytics(teaching, 'mode=' + mode + '&classId=' + otherClassId, 403);
      await analytics(teaching, 'mode=session&groupBy=teacher', 403);
      await analytics(accountant, 'mode=daily', 403);
      await analytics(student, 'mode=session', 403);
      for (const filters of ['mode=both', 'groupBy=bad', 'classId=a&classId=b', 'mode=daily&subjectId=invalid', 'endDate=2026-03-02']) {
        await analytics(admin, filters, 400);
      }
      await get(teaching, 'attendance?startDate=2026-03-01', 400);
    });

    await t.test('legacy timestamps retain their exact keys on correction and ambiguous duplicates block changes', async () => {
      const existing = {
        classId, studentId: secondId, recordedById: teacher.id, date: new Date('2026-03-08T16:00:00Z'), status: 'LATE' as const,
      };
      const mark = await db.attendance.create({ data: existing });
      const body = { classId, date: '2026-03-09', records: [{ studentId: secondId, status: 'PRESENT' }] };
      const path = 'attendance?date=' + body.date + '&classId=' + classId;
      assert.equal((await request(teaching, path)).attendances[0].id, mark.id);
      await request(teaching, 'attendance', 200, body);
      const [corrected] = (await request(teaching, path)).attendances;
      assert.deepEqual([corrected.id, corrected.date, corrected.status], [mark.id, existing.date.toISOString(), 'PRESENT']);
      await db.attendance.create({ data: { ...existing, date: new Date(body.date) } });
      await request(teaching, path, 409);
      await request(teaching, 'attendance', 409, { ...body, records: [{ studentId: secondId, status: 'ABSENT' }] });
      assert.equal((await db.attendance.findUniqueOrThrow({ where: { id: mark.id } })).status, 'PRESENT');
    });

    await t.test('substitutes see a scheduled roster and session marks without gaining profile or daily access', async () => {
      const target = classIds[2];
      await db.student.update({ where: { id: secondId }, data: { classId: target, status: null } });
      const roster = 'teacher/roster?classId=' + target;
      const session = roster + '&timetableEntryId=' + substituteId;
      await request(teaching, 'timetable', 403, {
        classId: target, subjectId, teacherId, dayOfWeek: 'Tuesday', startTime: '11:00', endTime: '12:00',
      });
      await request(teaching, 'timetable/' + entryId, 403, { classId: target }, 'PUT');
      await request(teaching, roster, 403);
      await request(teaching, session, 400);
      await request(teaching, session + '&date=2026-03-03', 400);
      await request(teaching, roster + '&timetableEntryId=' + entryId + '&date=2026-03-02', 400);
      await request(teaching, roster + '&timetableEntryId=' + outsideEntryId + '&date=2026-03-02', 403);
      const rows = await request(teaching, session + '&date=2026-03-02');
      assert.deepEqual(rows, [{ id: secondId, name: 'Student 1', studentId: 'S1', photo: null }]);
      const body = { date: '2026-03-02', classId: target, records: [{ studentId: secondId, status: 'PRESENT' }] };
      await request(teaching, 'attendance', 403, body);
      await request(teaching, 'attendance', 200, { ...body, timetableEntryId: substituteId });
      await request(teaching, 'students/' + secondId, 403);
      const report = 'session-attendance?classId=' + target;
      assert.equal((await get(teaching, report)).rows[0].canViewStudent, false);
      assert.equal((await get(admin, report)).rows[0].canViewStudent, true);
      const daily = await get(teaching, 'attendance?month=2026-03');
      assert.equal(daily.rows.find((r: any) => r.studentId === secondId).canViewStudent, false);
      assert.equal(daily.rows.find((r: any) => r.studentId === studentId).canViewStudent, true);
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
    await db.timetableEntry.deleteMany({ where: { id: { in: [entryId, substituteId, secondEntryId, cancelledEntryId, outsideEntryId] } } });
    await db.examAttempt.deleteMany({ where: students });
    await db.exam.deleteMany({ where: { classId: { in: classIds } } });
    await db.subject.deleteMany({ where: { id: subjectId } });
    await db.classTeacher.deleteMany({ where: { classId } });
    await db.teacher.deleteMany({ where: { OR: [{ userId: teacher.id }, { id: otherTeacherId }] } });
    await db.student.deleteMany({ where: { id: { in: studentIds } } });
    await db.class.deleteMany({ where: { id: { in: classIds } } });
    await db.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } });
    await db.$disconnect();
  }
});
