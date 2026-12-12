import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildResponseOverview, type ResponseAttempt } from '../../src/lib/examResponseOverview';

test('response overview keeps ungraded writing separate from errors and excludes pending scores', () => {
  const attempts: ResponseAttempt[] = [
    { id: 'a', studentName: 'A', attemptNumber: 1, score: 8, totalMarks: 10, startedAt: '2026-11-02T01:00:00Z', completedAt: '2026-11-02T01:20:00Z', questions: [
      { id: 'q', number: 1, text: 'Choose', type: 'MCQ', correctAnswer: 'B', maxPoints: 1, studentAnswer: 'B', status: 'CORRECT', choiceLabels: ['A', 'B', 'C'] },
      { id: 'w', number: 2, text: 'Explain', type: 'ESSAY', correctAnswer: 'Model', maxPoints: 4, studentAnswer: 'Draft', status: 'PENDING' },
    ] },
    { id: 'b', studentName: 'B', attemptNumber: 1, score: null, totalMarks: 10, startedAt: '2026-11-02T01:00:00Z', completedAt: null, questions: [
      { id: 'q', number: 1, text: 'Choose', type: 'MCQ', correctAnswer: 'B', maxPoints: 1, studentAnswer: 'A', status: 'INCORRECT' },
      { id: 'w', number: 2, text: 'Explain', type: 'ESSAY', correctAnswer: 'Model', maxPoints: 4, studentAnswer: null, status: 'PENDING' },
    ] },
  ];
  const overview = buildResponseOverview(attempts);
  assert.equal(overview.averagePercent, 80);
  assert.equal(overview.medianPercent, 80);
  assert.equal(overview.averageSeconds, 1200);
  assert.equal(overview.pendingAttempts, 2);
  assert.deepEqual(overview.questions.map(q => [q.correct, q.incorrect, q.partial, q.pending]), [[1, 1, 0, 0], [0, 0, 0, 2]]);
  assert.deepEqual(overview.questions[0].distribution.map(row => [row.answer, row.count, row.correct]), [['A', 1, false], ['B', 1, true], ['C', 0, false]]);
});

test('graded answers stay separate from pending work and provisional marks do not affect class scores', () => {
  const question = { id: 'essay', number: 1, text: 'Explain', type: 'ESSAY', correctAnswer: null, maxPoints: 5, studentAnswer: 'Answer' };
  const attempt = { attemptNumber: 1, totalMarks: 5, startedAt: null, completedAt: null };
  const overview = buildResponseOverview([
    { ...attempt, id: 'first', studentName: 'Ada', score: 0, status: 'GRADED', questions: [{ ...question, status: 'GRADED' }] },
    { ...attempt, id: 'second', studentName: 'Bao', score: 3, status: 'NEEDS_GRADING', questions: [{ ...question, status: 'PENDING' }] },
    { ...attempt, id: 'third', studentName: 'Cam', score: null, status: 'NEEDS_GRADING', questions: [] },
  ]);
  assert.equal(overview.pendingAttempts, 2);
  assert.equal(overview.gradedScores, 1);
  assert.equal(overview.averagePercent, 0);
  assert.equal(overview.medianPercent, 0);
  assert.deepEqual(overview.scoreRange, [0, 0]);
  assert.equal(overview.questions[0].graded, 1);
  assert.equal(overview.questions[0].pending, 1);
  assert.deepEqual(overview.questions[0].responses.map(response => response.status), ['GRADED', 'PENDING']);
});
