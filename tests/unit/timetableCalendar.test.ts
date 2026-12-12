import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkScheduleDates, closesClass, closureOn, normalizeClockTime, normalizeDayOfWeek, occursOnDateKey,
  schedulesCanCoincide, toDateKey, weekdayOfKey, type CalendarScheduleEntry,
} from '../../shared/timetableCalendar';
import { occursOn, type TimetableEntry } from '../../src/lib/timetable';

const weekly = (overrides: Partial<CalendarScheduleEntry> = {}): CalendarScheduleEntry => ({
  dayOfWeek: 'Monday', recurrence: 'WEEKLY', effectiveFrom: '2026-09-07', effectiveUntil: '2026-12-31',
  scheduleType: 'CLASS', status: 'ACTIVE', classId: 'ged-a', ...overrides,
});

test('weekdays come from the calendar date, not the server time zone', () => {
  assert.equal(weekdayOfKey('2026-12-11'), 'Friday');
  assert.equal(weekdayOfKey('2026-12-14'), 'Monday');
  assert.equal(weekdayOfKey('2024-02-29'), 'Thursday');
  assert.equal(toDateKey(new Date('2026-12-14T00:00:00.000Z')), '2026-12-14');
  assert.equal(toDateKey('2026-02-30'), null);
});

test('day names and clock times from older callers are normalised', () => {
  assert.equal(normalizeDayOfWeek('MONDAY'), 'Monday');
  assert.equal(normalizeDayOfWeek('friday'), 'Friday');
  assert.equal(normalizeDayOfWeek('Funday'), null);
  assert.equal(normalizeClockTime('9:05'), '09:05');
  assert.equal(normalizeClockTime('14:30'), '14:30');
});

test('a weekly class runs only on its weekday inside its date window', () => {
  const entry = weekly();
  assert.equal(occursOnDateKey(entry, '2026-12-14'), true);
  assert.equal(occursOnDateKey(entry, '2026-12-15'), false);
  assert.equal(occursOnDateKey(entry, '2026-08-31'), false);
  assert.equal(occursOnDateKey(entry, '2027-01-04'), false);
});

test('a one-off item runs on its event date even if its stored weekday is wrong', () => {
  const entry = weekly({ recurrence: 'ONCE', eventDate: '2026-12-11', dayOfWeek: 'Monday' });
  assert.equal(occursOnDateKey(entry, '2026-12-11'), true);
  assert.equal(occursOnDateKey(entry, '2026-12-14'), false);
  const legacy = { id: 'x', dayOfWeek: 'Friday', recurrence: 'ONCE', eventDate: '2026-12-11' } as unknown as TimetableEntry;
  assert.equal(occursOn(legacy, new Date(2026, 11, 11)), true);
});

test('items on different dates or alternate weeks do not conflict', () => {
  const hallExam = weekly({ recurrence: 'ONCE', eventDate: '2026-12-14', scheduleType: 'EXAM' });
  const hallMeeting = weekly({ recurrence: 'ONCE', eventDate: '2026-12-21', scheduleType: 'MEETING' });
  assert.equal(schedulesCanCoincide(hallExam, hallMeeting), false);
  assert.equal(schedulesCanCoincide(hallExam, { ...hallMeeting, eventDate: '2026-12-14' }), true);

  const termOne = weekly({ effectiveFrom: '2026-01-05', effectiveUntil: '2026-04-30' });
  const termThree = weekly({ effectiveFrom: '2026-09-07', effectiveUntil: '2026-12-31' });
  assert.equal(schedulesCanCoincide(termOne, termThree), false);
  assert.equal(schedulesCanCoincide(termThree, weekly({ effectiveFrom: '2026-12-01', effectiveUntil: null })), true);

  const oddWeeks = weekly({ recurrence: 'BIWEEKLY', effectiveFrom: '2026-09-07' });
  const evenWeeks = weekly({ recurrence: 'BIWEEKLY', effectiveFrom: '2026-09-14' });
  assert.equal(schedulesCanCoincide(oddWeeks, evenWeeks), false);
  assert.equal(schedulesCanCoincide(oddWeeks, weekly({ recurrence: 'BIWEEKLY', effectiveFrom: '2026-09-21' })), true);
  assert.equal(schedulesCanCoincide(oddWeeks, weekly()), true);

  assert.equal(schedulesCanCoincide(hallExam, termOne), false);
  assert.equal(schedulesCanCoincide(hallExam, termThree), true);
  assert.equal(schedulesCanCoincide(weekly(), weekly({ dayOfWeek: 'Tuesday' })), false);
});

test('school holidays close weekly classes for everyone or for one class', () => {
  const schoolHoliday = weekly({ recurrence: 'ONCE', eventDate: '2026-12-25', scheduleType: 'HOLIDAY', classId: null, notes: 'Christmas Day' });
  const classTrip = weekly({ recurrence: 'ONCE', eventDate: '2026-12-14', scheduleType: 'HOLIDAY', classId: 'ged-b' });
  const cancelled = { ...schoolHoliday, eventDate: '2026-12-21', status: 'CANCELLED' };
  const entries = [schoolHoliday, classTrip, cancelled];
  assert.equal(closureOn(entries, '2026-12-25', 'ged-a')?.notes, 'Christmas Day');
  assert.equal(closureOn(entries, '2026-12-14', 'ged-a'), null);
  assert.equal(closureOn(entries, '2026-12-14', 'ged-b'), classTrip);
  assert.equal(closureOn(entries, '2026-12-21', 'ged-a'), null);
  assert.equal(closesClass(weekly()), true);
  assert.equal(closesClass(weekly({ recurrence: 'ONCE', eventDate: '2026-12-25' })), false);
  assert.equal(closesClass(weekly({ scheduleType: 'EXAM' })), false);
});

test('schedule dates are checked before saving', () => {
  assert.equal(checkScheduleDates({ recurrence: 'ONCE' })?.field, 'eventDate');
  assert.equal(checkScheduleDates({ recurrence: 'ONCE', eventDate: '2026-12-14' }), null);
  assert.equal(checkScheduleDates({ recurrence: 'WEEKLY', effectiveFrom: '2026-12-31', effectiveUntil: '2026-09-01' })?.field, 'effectiveUntil');
  assert.equal(checkScheduleDates({ recurrence: 'BIWEEKLY' })?.field, 'effectiveFrom');
  assert.equal(checkScheduleDates({ recurrence: 'WEEKLY', effectiveFrom: 'next week' })?.field, 'effectiveFrom');
  assert.equal(checkScheduleDates({ recurrence: 'WEEKLY' }), null);
});
