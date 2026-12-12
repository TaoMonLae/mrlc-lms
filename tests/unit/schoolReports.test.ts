import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attendanceAnalytics, attendanceRate, attendanceRosterSummary, bestExamPercentages, reportAverage, reportDates, reportMonthRange,
  studentAttendanceSummary, summarizeMarks,
} from '../../shared/schoolReports';

test('report dates include the final local day and use Kuala Lumpur month boundaries', () => {
  const expected = { gte: new Date('2024-01-31T16:00:00Z'), lt: new Date('2024-02-29T16:00:00Z') };
  assert.deepEqual(reportDates('2024-02'), expected);
  assert.deepEqual(reportDates(undefined, '2024-02-01', '2024-02-29'), expected);
  assert.deepEqual(reportMonthRange('2026-12')?.end, new Date('2026-12-31T16:00:00Z'));
  assert.deepEqual(reportDates('all'), {});
  assert.deepEqual(reportDates(undefined), {});
});

test('invalid report dates never silently expand to all time', () => {
  for (const month of ['', '2026-00', '2026-2', '2026-13', '2026-02-01', '2026-02Z']) {
    assert.equal(reportDates(month), null);
  }
  assert.equal(reportDates(undefined, '2026-04-31', '2026-05-01'), null);
  assert.equal(reportDates(undefined, '2026-04-29'), null);
  assert.equal(reportDates(undefined, '2026-04-29', '2026-04-28'), null);
  assert.equal(reportDates('2026-01', '2026-02-01', '2026-02-02'), null);
});

test('one graded score per student and exam, comparing frozen paper percentages', () => {
  const attempt = {
    state: 'SUBMITTED', gradingStatus: 'COMPLETE', isCompleted: true,
    studentId: 'A', score: 8, frozenContent: [{ points: 10 }],
  };
  const marks = bestExamPercentages([
    attempt,
    { ...attempt, score: 30, frozenContent: [{ points: 50 }] },
    { ...attempt, score: 10, invalidatedAt: new Date() },
    { ...attempt, score: 10, state: 'INVALIDATED' },
    { ...attempt, score: 10, gradingStatus: 'PENDING' },
    { ...attempt, score: 10, isCompleted: false },
    { ...attempt, studentId: 'B', score: 0 },
    { ...attempt, studentId: 'C', score: 20 },
  ], 100);
  assert.deepEqual(Array.from(marks, m => [m.attempt.studentId, m.percentage]), [['A', 80], ['B', 0]]);
});

test('averages distinguish ungraded from zero and handle arbitrary subject names', () => {
  assert.deepEqual(summarizeMarks([]), { scores: {}, overall: null });
  assert.equal(reportAverage([0, 75]), 37.5);
  assert.equal(attendanceRate(2, 3), 66.7);
  assert.deepEqual(summarizeMarks([
    { subject: 'Math', percentage: 0 },
    { subject: 'Math', percentage: 80 },
    { subject: '__proto__', percentage: 100 },
  ]), { scores: { Math: 40, ['__proto__']: 100 }, overall: 60 });
});

test('daily attendance on a profile combines all visible classes after transfers', () => {
  const rows = [
    { studentId: 'a', total: 2, present: 1, late: 1, absent: 0, excused: 0 },
    { studentId: 'b', total: 1, present: 0, late: 0, absent: 1, excused: 0 },
    { studentId: 'a', total: 1, present: 0, late: 0, absent: 0, excused: 1 },
  ];
  assert.deepEqual(studentAttendanceSummary(rows, 'a'), {
    total: 3, present: 1, late: 1, absent: 0, excused: 1, rate: 66.7,
  });
  assert.equal(studentAttendanceSummary(rows, 'c'), null);
});

test('attendance trends group by school day and count students once across classes', () => {
  const common = { classId: 'a', class: { name: 'A' }, studentId: 's', timetableEntry: null };
  const result = attendanceAnalytics([
    { ...common, classId: 'b', class: { name: 'B' }, date: new Date('2026-02-02T16:00:00Z'), status: 'EXCUSED' },
    { ...common, date: new Date('2026-02-01T16:00:00Z'), status: 'LATE' },
    { ...common, studentId: 't', date: new Date('2026-02-02T15:59:59Z'), status: 'PRESENT' },
  ], { subjects: false, teachers: false });
  assert.deepEqual(result.overall, { totalRecords: 3, uniqueStudents: 2, rate: 66.7, present: 1, late: 1, absent: 0, excused: 1 });
  assert.deepEqual(result.trend.map(row => [row.date, row.total, row.rate]), [['2026-02-02', 2, 100], ['2026-02-03', 1, 0]]);
  assert.deepEqual(result.byClass.map(row => [row.className, row.uniqueStudents]), [['A', 2], ['B', 1]]);
  assert.equal(result.byTeacher, undefined);
  assert.equal(result.bySubject, undefined);
});

test('session analytics distinguish named subjects with no ID and credit substitute teachers', () => {
  const common = { classId: 'a', class: { name: 'A' }, date: new Date('2026-02-02'), studentId: 's' };
  const entry = {
    subjectId: null, subjectColor: null, teacherId: 'x', teacherName: 'Teacher',
    substituteTeacherId: 'y', substituteTeacherName: 'Substitute',
  };
  const result = attendanceAnalytics([
    { ...common, status: 'LATE', timetableEntry: { ...entry, subjectName: 'Math' } },
    { ...common, status: 'ABSENT', timetableEntry: { ...entry, subjectName: 'Mon' } },
  ], { subjects: true, teachers: true });
  assert.deepEqual(result.bySubject?.map(row => [row.subjectName, row.rate]), [['Math', 100], ['Mon', 0]]);
  assert.deepEqual(result.byTeacher?.map(row => [row.teacherId, row.teacherName, row.rate, row.uniqueStudents]), [['y', 'Substitute', 50, 1]]);
  assert.deepEqual(result.trend.map(row => [row.total, row.uniqueStudents]), [[2, 1]]);
});

test('attendance summaries weight records, include late marks and keep the 80% boundary', () => {
  const rows = [
    { present: 3, late: 1, total: 5, rate: 80 },
    { present: 0, late: 1, total: 1, rate: 100 },
    { present: 0, late: 0, total: 2, rate: 0 },
  ];
  assert.deepEqual(attendanceRosterSummary(rows), {
    totalRecords: 8, overallRate: 62.5, perfectCount: 1, atRiskCount: 1, studentSubjectPairs: 3,
  });
  assert.equal(attendanceRosterSummary(rows.slice(1)).overallRate, 33.3);
});
