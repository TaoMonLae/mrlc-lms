import assert from 'node:assert/strict';
import test from 'node:test';
import { attendanceRate, bestExamPercentages, reportAverage, reportDates, reportMonthRange, studentAttendanceSummary, summarizeMarks } from '../../shared/schoolReports';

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
