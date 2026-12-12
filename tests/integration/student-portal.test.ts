import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';

const url = process.env.EXAM_ACCESS_TEST_DATABASE_URL;
const base = process.env.EXAM_ACCESS_TEST_BASE_URL;
const secret = process.env.EXAM_ACCESS_TEST_SECRET;
const enabled = url && new URL(url).hostname === '127.0.0.1' && new URL(url).port === '55489' && base === 'http://127.0.0.1:5891' && secret;

test('student records agree across attendance, assignments, payment history and dashboard', { skip: !enabled }, async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
  const studentId = randomUUID(), userId = randomUUID(), classId = randomUUID(), subjectId = randomUUID();
  const other = randomUUID(), feeStructureId = randomUUID(), timetableEntryId = randomUUID();
  const dueDate = new Date('2026-12-01');
  const email = userId + '@example.test';
  try {
    await db.user.create({ data: { id: userId, email, role: 'STUDENT', firstName: 'Student', lastName: 'Test' } });
    await db.class.create({ data: { id: classId, name: 'School class', academicYear: '2026', level: 'GED' } });
    await db.subject.create({ data: { id: subjectId, code: randomUUID(), name: 'Science' } });
    await db.student.createMany({ data: [{ id: studentId, studentCode: studentId, userId, classId }, { id: other, studentCode: other, classId }] });
    const token = await signSessionToken(db, secret!, { userId, email, role: 'STUDENT' }, 300);
    const get = async (path: string, status = 200) => {
      const res = await fetch(base + '/api/' + path, { headers: { Authorization: 'Bearer ' + token } });
      assert.equal(res.status, status, path);
      return res.json();
    };
    await db.timetableEntry.create({ data: { id: timetableEntryId, classId, subjectName: 'Science', dayOfWeek: 'Monday', startTime: '09:30', endTime: '10:30' } });
    const attendance = { studentId, classId, recordedById: userId, date: new Date('2026-11-30T16:00:00Z') };
    await db.attendance.createMany({ data: [
      { ...attendance, status: 'LATE' }, { ...attendance, status: 'ABSENT', timetableEntryId },
      { ...attendance, status: 'ABSENT', date: new Date('2026-11-30T15:59:00Z') },
      { ...attendance, studentId: other, status: 'PRESENT' },
    ] });
    const daily = await get('student/attendance?month=2026-12');
    assert.deepEqual(daily.records.map(row => row.date), ['2026-12-01']);
    assert.equal(daily.summary.percentage, 100);
    const sessions = await get('student/attendance?month=2026-12&mode=sessions');
    assert.deepEqual(sessions.records.map(row => [row.time, row.subject, row.status]), [['09:30', 'Science', 'ABSENT']]);
    await get('student/attendance?month=2026-13', 400);
    await get('student/attendance?mode=wrong', 400);
    assert.equal((await get('student/profile')).attendanceRate, 50);

    const structure = await db.feeStructure.create({ data: {
      id: feeStructureId, name: 'Fees', academicYear: 2026, effectiveFromDate: dueDate,
      items: { create: [{ name: 'Trip', amount: 30, currency: 'USD' }, { name: 'Materials', amount: 100 }] },
    }, include: { items: true } });
    for (const item of structure.items) {
      const assignment = await db.feeAssignment.create({ data: {
        studentId, feeStructureId, feeItemId: item.id, baseAmount: item.amount, totalAmount: item.amount, outstandingAmount: item.amount, dueDate,
      } });
      if (item.name === 'Materials') await db.feePayment.create({ data: {
        studentId, assignmentId: assignment.id, amount: 100, paidAmount: 40.25, dueDate, status: 'PARTIAL',
        collections: { create: { amount: 40.25, paymentMethod: 'CASH', notes: 'Private entry' } },
      } });
    }
    await db.feePayment.createMany({ data: [
      { studentId, amount: 80, dueDate, status: 'WAIVED' }, { studentId: other, amount: 50, dueDate },
    ] });
    const exam = { classId, subjectId, type: 'QUIZ' as const, date: new Date(Date.now() + 86400000) };
    const opens = new Date(Date.now() + 172800000);
    await db.exam.create({ data: { ...exam, title: 'Other test', assignments: { create: { studentId: other } } } });
    await db.exam.create({ data: { ...exam, title: 'My test', assignments: { create: { studentId, availableFromOverride: opens } } } });
    const fees = await get('fees');
    assert.equal(fees.length, 3);
    const id = fees.find(fee => fee.status === 'PARTIAL').id;
    const receipt = await get('fees/' + id);
    assert.equal(receipt.collections[0].amount, 40.25);
    assert.equal(receipt.collections[0].notes, undefined);
    const pdf = await fetch(base + '/api/fees/' + id + '/receipt.pdf', { headers: { Authorization: 'Bearer ' + token } });
    assert.equal(pdf.status, 200);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
    const otherFee = await db.feePayment.findFirstOrThrow({ where: { studentId: other } });
    await get('fees/' + otherFee.id, 403);
    const dashboard = await get('student/dashboard');
    assert.equal(dashboard.stats.attendanceRate, 50);
    assert.deepEqual(dashboard.stats.feeBalances, [{ currency: 'MYR', balance: 59.75 }, { currency: 'USD', balance: 30 }]);
    assert.deepEqual(dashboard.upcomingExams.map(row => [row.title, row.opensAt]), [['My test', opens.toISOString()]]);
  } finally {
    await db.exam.deleteMany({ where: { classId } });
    await db.subject.deleteMany({ where: { id: subjectId } });
    await db.attendance.deleteMany({ where: { classId } });
    await db.timetableEntry.deleteMany({ where: { id: timetableEntryId } });
    await db.feePayment.deleteMany({ where: { studentId: { in: [studentId, other] } } });
    await db.feeAssignment.deleteMany({ where: { feeStructureId } });
    await db.feeItem.deleteMany({ where: { feeStructureId } });
    await db.feeStructure.deleteMany({ where: { id: feeStructureId } });
    await db.student.deleteMany({ where: { classId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
  }
});
