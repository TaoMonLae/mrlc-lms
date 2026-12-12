import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_RUBRIC, dutyAverage, levelFor, mergeRubric, monthBounds, monthScores, monthsBetween, scoreTotal, shiftMonth, summarisePeriod,
  type DutyAverage, type MonthScores,
} from '../../shared/participation';

const none: DutyAverage = { value: null, counted: 0, missed: 0, unrated: 0 };

test('duty average uses ratings, counts missed duties as 1 and skips excused or unrated ones', () => {
  const records = [
    { type: 'COOKING', status: 'COMPLETED', rating: 5 },
    { type: 'COOKING', status: 'COMPLETED', rating: 4 },
    { type: 'COOKING', status: 'SKIPPED', rating: null },
    { type: 'COOKING', status: 'EXCUSED', rating: null },
    { type: 'COOKING', status: 'COMPLETED', rating: null },
    { type: 'COOKING', status: 'ASSIGNED', rating: null },
    { type: 'CLEANING', status: 'COMPLETED', rating: 2 },
    { type: 'DISH_WASHING', status: 'FAILED', rating: null },
    { type: 'GARDENING', status: 'COMPLETED', rating: 5 },
  ];
  assert.deepEqual(dutyAverage(records, 'cooking'), { value: 3.3, counted: 3, missed: 1, unrated: 1 });
  assert.deepEqual(dutyAverage(records, 'cleaning'), { value: 1.5, counted: 2, missed: 1, unrated: 0 });
  assert.deepEqual(dutyAverage([], 'cooking'), none);
});

test('teacher override replaces the automatic duty score', () => {
  const scores = monthScores(
    { month: '2026-11', english: 4, presence: 5, extracurricular: null, respect: 3, cookingOverride: 2, cleaningOverride: null },
    { cooking: { ...none, value: 4.5, counted: 2 }, cleaning: { ...none, value: 3, counted: 1 } },
  );
  assert.deepEqual(scores, { cooking: 2, cleaning: 3, english: 4, presence: 5, extracurricular: null, respect: 3 });
});

test('total only counts rated areas and reports the percentage of those', () => {
  const full: MonthScores = { cooking: 5, cleaning: 4, english: 3, presence: 5, extracurricular: 4, respect: 5 };
  assert.deepEqual(scoreTotal(full), { total: 26, max: 30, rated: 6, percent: 87, complete: true });
  assert.deepEqual(scoreTotal({ ...full, extracurricular: null }), { total: 22, max: 25, rated: 5, percent: 88, complete: false });
  assert.deepEqual(scoreTotal({ cooking: null, cleaning: null, english: null, presence: null, extracurricular: null, respect: null }), { total: 0, max: 0, rated: 0, percent: null, complete: false });
});

test('a term averages each area over the months it was rated', () => {
  const summary = summarisePeriod('2026-09', '2026-11', [
    { month: '2026-10', scores: { cooking: 4, cleaning: 3, english: 3, presence: 5, extracurricular: null, respect: 4 }, comment: 'Settling in well.', ratedByName: 'Ms Aye' },
    { month: '2026-09', scores: { cooking: 3, cleaning: 3, english: 2, presence: 4, extracurricular: 3, respect: 4 }, comment: null },
    { month: '2026-11', scores: { cooking: null, cleaning: 4, english: 4, presence: 5, extracurricular: 5, respect: 5 }, comment: '  ' },
  ]);
  assert.deepEqual(summary.months.map((row) => row.month), ['2026-09', '2026-10', '2026-11']);
  assert.deepEqual(summary.averages, { cooking: 3.5, cleaning: 3.3, english: 3, presence: 4.7, extracurricular: 4, respect: 4.3 });
  assert.equal(summary.monthsRated.extracurricular, 2);
  assert.equal(summary.total.total, 22.8);
  assert.equal(summary.total.max, 30);
  assert.deepEqual(summary.latestComment, { month: '2026-10', text: 'Settling in well.', by: 'Ms Aye' });
});

test('month helpers handle year boundaries and reject bad ranges', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.deepEqual(monthsBetween('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.deepEqual(monthsBetween('2026-12', '2026-11'), []);
  assert.deepEqual(monthsBetween('2026-13', '2027-01'), []);
  assert.equal(monthBounds('2026-12').end.toISOString(), '2027-01-01T00:00:00.000Z');
});

test('stored rubric text replaces defaults only where it is filled in', () => {
  const merged = mergeRubric([
    { criterion: 'english', guidance: '', descriptors: { '5': 'Speaks English in the dormitory too.', '3': '   ' } },
    { criterion: 'unknown', guidance: 'x', descriptors: {} },
  ]);
  assert.equal(merged.english.descriptors['5'], 'Speaks English in the dormitory too.');
  assert.equal(merged.english.descriptors['3'], DEFAULT_RUBRIC.english.descriptors['3']);
  assert.equal(merged.english.guidance, DEFAULT_RUBRIC.english.guidance);
  assert.equal(levelFor(4.4), 'Good');
  assert.equal(levelFor(null), null);
});
