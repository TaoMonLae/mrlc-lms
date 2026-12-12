import test from 'node:test';
import assert from 'node:assert/strict';
import { bestExamMarks, examAttemptTotal, isExamScoreVisible, isResultReleased, teacherExamPercentage } from '../../shared/examResults';

const exam = { studentId: 's1', state: 'AUTO_SUBMITTED', gradingStatus: 'COMPLETE', score: 6, isCompleted: true, frozenContent: [{ points: 3 }, { points: 5 }] };

test('released and score-visible are separate gates for completed, valid papers', () => {
  assert.equal(isResultReleased(exam, { releaseMode: 'AFTER_GRADING' }), true);
  assert.equal(isResultReleased(exam, { releaseMode: 'HIDDEN' }), false);
  assert.equal(isExamScoreVisible(exam, { showScore: false }), false);
  assert.equal(isExamScoreVisible({ ...exam, score: 0 }, null), true);
  const scheduled = { releaseMode: 'SCHEDULED', releaseAt: new Date(1000) };
  assert.equal(isResultReleased(exam, scheduled, 999), false);
  assert.equal(isResultReleased(exam, scheduled, 1000), true);
  for (const patch of [{ state: 'PENDING_GRADING' }, { invalidatedAt: new Date() }, { gradingStatus: 'PENDING' }, { isCompleted: false }]) {
    assert.equal(isResultReleased({ ...exam, ...patch }, scheduled), false);
    assert.equal(teacherExamPercentage({ ...exam, ...patch }, 100), null);
  }
});

test('frozen totals determine percentages, including a zero mark and retakes on different scales', () => {
  assert.equal(examAttemptTotal(exam, 100), 8);
  assert.equal(examAttemptTotal({ frozenContent: [] }, 100), 100);
  assert.equal(teacherExamPercentage(exam, 100), 75);
  assert.equal(teacherExamPercentage({ ...exam, score: 0 }, 100), 0);
  const retake = { ...exam, score: 12, frozenContent: [{ points: 20 }] };
  const marks = bestExamMarks([exam, retake, { ...exam, score: 8, invalidatedAt: new Date() }, { ...exam, studentId: 's2', score: 0 }], 40);
  assert.deepEqual([...marks], [['s1', 30], ['s2', 0]]);
  assert.equal(bestExamMarks([exam], 40, { showScore: false }).size, 0);
});
