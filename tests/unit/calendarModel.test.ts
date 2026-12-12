import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activeFilterCount, buildDays, DEFAULT_FILTERS, filterOptions, holidaySegments, hourWindow, layoutOccurrences,
  matchesFilters, monthGrid, parseDateParam, rangeFor, rangeSummary, rangeTitle, shiftCursor, type CalendarFilters,
} from '../../src/lib/calendarModel';
import type { TimetableEntry } from '../../src/lib/timetable';

const entry = (overrides: Partial<TimetableEntry>): TimetableEntry => ({
  id: overrides.id || 'entry', classId: 'ged-a', className: 'GED A', subjectId: null, subjectName: 'Science', subjectColor: null,
  teacherId: 'teacher-1', teacherName: 'Nai Mon', dayOfWeek: 'Monday', startTime: '08:30', endTime: '09:45', room: 'Room 1',
  scheduleType: 'CLASS', recurrence: 'WEEKLY', status: 'ACTIVE', effectiveFrom: '2026-11-02', effectiveUntil: '2027-03-31',
  eventDate: null, academicYear: '2026-2027', term: 'Term 1', ...overrides,
});

const filters = (overrides: Partial<CalendarFilters> = {}): CalendarFilters => ({ ...DEFAULT_FILTERS, types: [...DEFAULT_FILTERS.types], ...overrides });
const date = (value: string) => parseDateParam(value) as Date;

test('date params reject impossible dates', () => {
  assert.equal(parseDateParam('2026-02-30'), null);
  assert.equal(parseDateParam('16-12-2026'), null);
  assert.equal(parseDateParam('2026-12-16')?.getDate(), 16);
});

test('ranges start on Monday and months fill whole weeks', () => {
  const week = rangeFor('week', date('2026-12-16'));
  assert.equal(week.length, 7);
  assert.equal(week[0].getDate(), 14);
  assert.equal(rangeFor('day', date('2026-12-16')).length, 1);
  const month = monthGrid(date('2026-12-16'));
  assert.equal(month.length % 7, 0);
  assert.equal(month[0].getDay(), 1);
  assert.equal(month[0].getDate(), 30);
  assert.equal(month[month.length - 1].getDate(), 3);
});

test('moving by month keeps the day inside short months', () => {
  const moved = shiftCursor('month', date('2027-01-31'), 1);
  assert.equal(moved.getMonth(), 1);
  assert.equal(moved.getDate(), 28);
  assert.equal(shiftCursor('week', date('2026-12-16'), -1).getDate(), 9);
  assert.equal(rangeTitle('week', date('2026-12-30')), '28 Dec 2026 – 3 Jan 2027');
});

test('focus keeps school-wide holidays and all-staff meetings in view', () => {
  const holiday = entry({ id: 'h', classId: null, scheduleType: 'HOLIDAY', recurrence: 'ONCE', eventDate: '2026-12-16', notes: 'Founders Day' });
  const staffMeeting = entry({ id: 'm', classId: null, teacherId: null, scheduleType: 'MEETING', recurrence: 'ONCE', eventDate: '2026-12-16' });
  const otherClass = entry({ id: 'c2', classId: 'pre-ged', teacherId: 'teacher-2' });
  assert.equal(matchesFilters(holiday, filters({ focus: 'class:ged-a' })), true);
  assert.equal(matchesFilters(otherClass, filters({ focus: 'class:ged-a' })), false);
  assert.equal(matchesFilters(staffMeeting, filters({ focus: 'teacher:teacher-1' })), true);
  assert.equal(matchesFilters(staffMeeting, filters({ focus: 'class:ged-a' })), false);
  assert.equal(matchesFilters(entry({ status: 'CANCELLED' }), filters({ status: 'running' })), false);
  assert.equal(matchesFilters(entry({ term: null }), filters({ term: 'Term 2' })), true);
  assert.equal(matchesFilters(entry({}), filters({ types: ['EXAM'] })), false);
  assert.equal(activeFilterCount(filters({ status: 'running', focus: 'room:Hall' })), 2);
});

test('holidays close classes and merge into one bar across days', () => {
  const classes = entry({ id: 'class', dayOfWeek: 'Thursday' });
  const friday = entry({ id: 'class-fri', dayOfWeek: 'Friday' });
  const thu = entry({ id: 'h1', classId: null, scheduleType: 'HOLIDAY', recurrence: 'ONCE', eventDate: '2026-12-24', notes: 'Christmas break' });
  const fri = entry({ id: 'h2', classId: null, scheduleType: 'HOLIDAY', recurrence: 'ONCE', eventDate: '2026-12-25', notes: 'Christmas break' });
  const all = [classes, friday, thu, fri];
  const days = buildDays(all, all, rangeFor('week', date('2026-12-24')));
  const segments = holidaySegments(days);
  assert.equal(segments.length, 1);
  assert.equal(segments[0].start, 3);
  assert.equal(segments[0].span, 2);
  assert.equal(days[3].items[0].closedBy?.id, 'h1');
  const summary = rangeSummary(days);
  assert.equal(summary.classes, 0);
  assert.equal(summary.holidayDays, 2);
});

test('overlapping items share lanes and spread into free space', () => {
  const day = date('2026-12-14');
  const first = entry({ id: 'a', startTime: '08:30', endTime: '09:45' });
  const second = entry({ id: 'b', startTime: '08:30', endTime: '09:45', classId: 'pre-ged' });
  const later = entry({ id: 'c', startTime: '10:00', endTime: '11:00' });
  const long = entry({ id: 'd', startTime: '09:00', endTime: '12:00', scheduleType: 'SPECIAL_EVENT', classId: null });
  const all = [first, second, later, long];
  const [bucket] = buildDays(all, all, [day]);
  const placed = layoutOccurrences(bucket.items);
  const lanes = Object.fromEntries(placed.map((item) => [item.occurrence.entry.id, item]));
  assert.equal(lanes.a.lanes, 3);
  assert.equal(lanes.d.lane, 2);
  assert.equal(lanes.c.lane, 0);
  assert.equal(lanes.c.span, 2);
  assert.deepEqual(hourWindow([bucket]), { start: 8, end: 16 });
  assert.deepEqual(hourWindow([{ ...bucket, items: [{ ...bucket.items[0], entry: entry({ startTime: '06:15', endTime: '18:30' }) }] }]), { start: 6, end: 19 });
});

test('filter options are sorted and de-duplicated', () => {
  const options = filterOptions([
    entry({ id: '1', room: 'Room 2', className: 'GED A' }),
    entry({ id: '2', room: 'Hall', classId: 'pre', className: 'Pre-GED', academicYear: '2025-2026' }),
    entry({ id: '3', room: 'Room 2', teacherId: 'teacher-2', teacherName: 'Ann' }),
  ]);
  assert.deepEqual(options.rooms, ['Hall', 'Room 2']);
  assert.deepEqual(options.classes.map((option) => option.label), ['GED A', 'Pre-GED']);
  assert.deepEqual(options.teachers.map((option) => option.label), ['Ann', 'Nai Mon']);
  assert.deepEqual(options.years, ['2026-2027', '2025-2026']);
});
