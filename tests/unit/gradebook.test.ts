import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_GRADE_ITEM_MARKS,
  computeOverall,
  gedExamStats,
  isGradeCategory,
  normalizeGradeItemTitle,
  parseCategoryWeight,
  parseGradeItemDate,
  parseGradeItemMaxMarks,
  parseGradeMarks,
  planGradeChanges,
} from '../../shared/gradebook';

test('grade item titles are trimmed and bounded', () => {
  assert.equal(normalizeGradeItemTitle('  Algebra Quiz 1  '), 'Algebra Quiz 1');
  assert.equal(normalizeGradeItemTitle('   '), null);
  assert.equal(normalizeGradeItemTitle('x'.repeat(121)), null);
});

test('grade item maximum marks must be positive, finite, and reasonably bounded', () => {
  assert.equal(parseGradeItemMaxMarks('100'), 100);
  assert.equal(parseGradeItemMaxMarks('2.5'), 2.5);
  assert.equal(parseGradeItemMaxMarks(0), null);
  assert.equal(parseGradeItemMaxMarks(-1), null);
  assert.equal(parseGradeItemMaxMarks('not-a-number'), null);
  assert.equal(parseGradeItemMaxMarks(MAX_GRADE_ITEM_MARKS + 1), null);
});

test('grade marks distinguish an empty mark from an invalid mark', () => {
  assert.equal(parseGradeMarks('', 100), null);
  assert.equal(parseGradeMarks('74.5', 100), 74.5);
  assert.equal(parseGradeMarks('-1', 100), undefined);
  assert.equal(parseGradeMarks('101', 100), undefined);
  assert.equal(parseGradeMarks('not-a-number', 100), undefined);
});

test('category weights accept only whole percentages between zero and one hundred', () => {
  assert.equal(parseCategoryWeight('20'), 20);
  assert.equal(parseCategoryWeight(0), 0);
  assert.equal(parseCategoryWeight(20.5), null);
  assert.equal(parseCategoryWeight(-1), null);
  assert.equal(parseCategoryWeight(101), null);
});

test('categories and dates reject unsupported values', () => {
  assert.equal(isGradeCategory('QUIZ'), true);
  assert.equal(isGradeCategory('PROJECT'), false);
  assert.equal(parseGradeItemDate('2026-08-06')?.toISOString(), '2026-08-06T00:00:00.000Z');
  assert.equal(parseGradeItemDate('not-a-date'), null);
  assert.equal(parseGradeItemDate('2026-02-29'), null);
  assert.equal(parseGradeItemDate('2026-02-30T03:00:00Z'), null);
  assert.equal(parseGradeItemDate('2028-02-29')?.toISOString(), '2028-02-29T00:00:00.000Z');
  assert.equal(parseGradeItemDate(undefined, new Date('2026-12-12T16:01:00Z'))?.toISOString(), '2026-12-13T00:00:00.000Z');
});

test('numeric inputs reject coercions and preserve the distinction between zero and blank', () => {
  for (const value of [true, false, [1], {}, '0x10', Infinity]) {
    assert.equal(parseGradeMarks(value, 100), undefined);
    assert.equal(parseGradeItemMaxMarks(value), null);
    assert.equal(parseCategoryWeight(value), null);
  }
  assert.equal(parseGradeMarks('  ', 100), null);
  assert.equal(parseGradeMarks(' 0 ', 100), 0);
  assert.equal(parseGradeMarks('.5', 1), 0.5);
  assert.equal(parseCategoryWeight('  '), null);
});

test('grade changes preserve omitted feedback, ignore untouched rows and support deliberate clears', () => {
  const updatedAt = new Date();
  const existing = [{ studentId: 'a', marks: 4, comment: 'Revise', updatedAt }];
  const plan = (entries: unknown[]) => planGradeChanges(entries, 10, new Set(['a', 'b']), existing);
  assert.deepEqual(plan([{ studentId: 'a', marks: 4 }, { studentId: 'b', marks: null, comment: '' }]), { changes: [] });
  assert.deepEqual(plan([{ studentId: 'a', marks: 0, expectedUpdatedAt: updatedAt.toISOString() }]), {
    changes: [{ studentId: 'a', marks: 0, previousMarks: 4, comment: 'Revise' }],
  });
  assert.deepEqual(plan([{ studentId: 'a', marks: null, comment: '' }]), {
    changes: [{ studentId: 'a', marks: null, previousMarks: 4, comment: null }],
  });
  assert.deepEqual(plan([{ studentId: 'b', marks: null, comment: 'See me', expectedUpdatedAt: null }]), {
    changes: [{ studentId: 'b', marks: null, previousMarks: null, comment: 'See me' }],
  });
});

test('the entire save is rejected for a stale, duplicate, malformed or unenrolled entry', () => {
  const existing = [{ studentId: 'a', marks: 4, comment: null, updatedAt: new Date() }];
  const first = { studentId: 'b', marks: 7 };
  const plan = (entry: unknown) => planGradeChanges([first, entry], 10, new Set(['a', 'b']), existing);
  for (const entry of [null, first, {}, { studentId: 'a' }, { studentId: 'c', marks: 1 }, { studentId: 'a', marks: 11 }, { studentId: 'a', marks: 3, comment: 4 }]) {
    const result = plan(entry);
    assert.ok('error' in result);
    assert.equal(result.status, 400);
  }
  const stale = plan({ studentId: 'a', marks: 3, expectedUpdatedAt: null });
  assert.ok('error' in stale);
  assert.equal(stale.status, 409);
});

test('overall grades pool points per category, normalize active weights, and count zero marks', () => {
  const items = [
    { id: 'a', category: 'QUIZ', maxMarks: 10 }, { id: 'b', category: 'QUIZ', maxMarks: 30 },
    { id: 'c', category: 'FINAL', maxMarks: 80 }, { id: 'd', category: 'MOCK_GED', maxMarks: 100 },
  ];
  const weights = { QUIZ: 10, FINAL: 30, MOCK_GED: 60 };
  const grades = { a: { marks: 0 }, b: { marks: 30 }, c: { marks: 40 }, d: { marks: null } };
  assert.deepEqual(computeOverall(items, grades, weights), { categoryAverages: { QUIZ: 75, FINAL: 50 }, overall: 56.3 });
  assert.equal(computeOverall(items, { a: grades.a }, weights).overall, 0);
  assert.equal(computeOverall(items, { a: grades.a }, { QUIZ: 0 }).overall, null);
  assert.equal(computeOverall(items, {}, weights).overall, null);
});

test('GED averages include zeros and frozen exam totals and exclude withheld or invalid scores', () => {
  const exam = { subject: { code: 'GED-MATH', name: 'Algebra' }, totalMarks: 100, resultPolicy: null };
  const attempt = { score: 10, state: 'FINALIZED', exam };
  const stats = gedExamStats([
    { ...attempt, score: 0 },
    { ...attempt, frozenContent: [{ points: 5 }, { points: 15 }] },
    { ...attempt, score: null },
    { ...attempt, state: 'INVALIDATED' },
    { ...attempt, gradingStatus: 'PENDING' },
    { ...attempt, exam: { ...exam, totalMarks: 0 } },
    { ...attempt, exam: { ...exam, resultPolicy: { showScore: false } } },
    { ...attempt, exam: { ...exam, resultPolicy: { releaseMode: 'HIDDEN' } } },
    { ...attempt, exam: { ...exam, subject: { code: 'GED-SOC', name: 'Social Science' } } },
  ]);
  assert.deepEqual(stats.MATH, { attemptCount: 2, examAverage: 25 });
  assert.deepEqual(stats.SOCIAL_STUDIES, { attemptCount: 1, examAverage: 10 });
  assert.deepEqual(stats.SCIENCE, { attemptCount: 0, examAverage: 0 });
});
