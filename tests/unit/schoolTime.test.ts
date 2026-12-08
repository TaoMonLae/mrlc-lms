import assert from 'node:assert/strict';
import test from 'node:test';
import { isAfterSchoolToday, isDateOnlyKey, schoolDateKey } from '../../shared/schoolTime';

test('school date key follows Kuala Lumpur, not UTC', () => {
  assert.equal(schoolDateKey(new Date('2026-12-07T16:30:00.000Z')), '2026-12-08');
  assert.equal(schoolDateKey(new Date('2026-12-07T15:59:59.999Z')), '2026-12-07');
});

test('date-only keys reject impossible calendar days', () => {
  assert.equal(isDateOnlyKey('2026-02-28'), true);
  assert.equal(isDateOnlyKey('2026-02-30'), false);
  assert.equal(isDateOnlyKey('2026-2-3'), false);
  assert.equal(isDateOnlyKey('2026-12-08T00:00:00Z'), false);
});

test('today in Kuala Lumpur is not treated as the future before 08:00', () => {
  const earlyMorning = new Date('2026-12-07T19:00:00.000Z');
  assert.equal(isAfterSchoolToday('2026-12-08', earlyMorning), false);
  assert.equal(isAfterSchoolToday('2026-12-09', earlyMorning), true);
  assert.equal(isAfterSchoolToday('2026-12-07', earlyMorning), false);
});

test('timestamps are compared to the current instant', () => {
  const now = new Date('2026-12-08T04:00:00.000Z');
  assert.equal(isAfterSchoolToday('2026-12-08T03:59:00.000Z', now), false);
  assert.equal(isAfterSchoolToday('2026-12-08T04:01:00.000Z', now), true);
  assert.equal(isAfterSchoolToday(new Date('2026-12-08T05:00:00.000Z'), now), true);
});
