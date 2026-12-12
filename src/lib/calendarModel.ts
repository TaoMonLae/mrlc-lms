import { localDateKey } from '../../shared/timetableCalendar';
import {
  addCalendarDays, closureForDay, isClosedClass, isHolidayEntry, mondayOfWeek, occursOn,
  timetableEntryTitle, toMinutes, type ScheduleType, type TimetableEntry,
} from './timetable';

export type CalendarView = 'day' | 'week' | 'month' | 'list';
export type StatusFilter = 'all' | 'running' | 'cancelled';

export const CALENDAR_VIEWS: CalendarView[] = ['day', 'week', 'month', 'list'];
export const SCHEDULE_TYPES: ScheduleType[] = ['CLASS', 'EXAM', 'MEETING', 'SPECIAL_EVENT', 'HOLIDAY'];

export type CalendarFilters = {
  types: ScheduleType[];
  status: StatusFilter;
  focus: string;
  academicYear: string;
  term: string;
};

export const DEFAULT_FILTERS: CalendarFilters = {
  types: [...SCHEDULE_TYPES],
  status: 'all',
  focus: '',
  academicYear: '',
  term: '',
};

export type Occurrence = {
  key: string;
  entry: TimetableEntry;
  date: Date;
  closedBy: TimetableEntry | null;
};

export type DayBucket = {
  date: Date;
  key: string;
  holidays: Occurrence[];
  items: Occurrence[];
};

export type HolidaySegment = {
  occurrence: Occurrence;
  start: number;
  span: number;
  lane: number;
};

export function isCalendarView(value: string | null | undefined): value is CalendarView {
  return CALENDAR_VIEWS.includes(value as CalendarView);
}

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function parseDateParam(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

export function dateParam(date: Date) {
  return localDateKey(date);
}

export function scheduleTypeOf(entry: TimetableEntry): ScheduleType {
  return entry.scheduleType || 'CLASS';
}

export function monthGrid(cursor: Date) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const start = mondayOfWeek(first);
  const end = addCalendarDays(mondayOfWeek(last), 6);
  const days: Date[] = [];
  for (let day = start; day <= end; day = addCalendarDays(day, 1)) days.push(day);
  return days;
}

export function rangeFor(view: CalendarView, cursor: Date) {
  const day = startOfDay(cursor);
  if (view === 'day') return [day];
  if (view === 'month') return monthGrid(day);
  const monday = mondayOfWeek(day);
  return Array.from({ length: 7 }, (_, index) => addCalendarDays(monday, index));
}

export function shiftCursor(view: CalendarView, cursor: Date, step: number) {
  if (view === 'day') return addCalendarDays(cursor, step);
  if (view === 'month') {
    const target = new Date(cursor.getFullYear(), cursor.getMonth() + step, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    return new Date(target.getFullYear(), target.getMonth(), Math.min(cursor.getDate(), lastDay));
  }
  return addCalendarDays(cursor, step * 7);
}

export function rangeIncludesToday(view: CalendarView, cursor: Date, today = new Date()) {
  if (view === 'month') return cursor.getFullYear() === today.getFullYear() && cursor.getMonth() === today.getMonth();
  const days = rangeFor(view, cursor);
  const key = localDateKey(today);
  return days.some((day) => localDateKey(day) === key);
}

export function rangeTitle(view: CalendarView, cursor: Date) {
  if (view === 'day') {
    return cursor.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  if (view === 'month') return cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const days = rangeFor(view, cursor);
  const first = days[0];
  const last = days[days.length - 1];
  const month = (date: Date) => date.toLocaleDateString('en-GB', { month: 'short' });
  if (first.getFullYear() !== last.getFullYear()) {
    return `${first.getDate()} ${month(first)} ${first.getFullYear()} – ${last.getDate()} ${month(last)} ${last.getFullYear()}`;
  }
  if (first.getMonth() !== last.getMonth()) {
    return `${first.getDate()} ${month(first)} – ${last.getDate()} ${month(last)} ${last.getFullYear()}`;
  }
  return `${first.getDate()} – ${last.getDate()} ${month(last)} ${last.getFullYear()}`;
}

function isSchoolWide(entry: TimetableEntry) {
  const type = scheduleTypeOf(entry);
  return !entry.classId && (type === 'HOLIDAY' || type === 'SPECIAL_EVENT');
}

export function matchesFilters(entry: TimetableEntry, filters: CalendarFilters) {
  if (!filters.types.includes(scheduleTypeOf(entry))) return false;
  if (filters.status === 'running' && entry.status === 'CANCELLED') return false;
  if (filters.status === 'cancelled' && entry.status !== 'CANCELLED') return false;
  if (filters.academicYear && entry.academicYear && entry.academicYear !== filters.academicYear) return false;
  if (filters.term && entry.term && entry.term !== filters.term) return false;
  if (!filters.focus) return true;
  const separator = filters.focus.indexOf(':');
  const kind = filters.focus.slice(0, separator);
  const value = filters.focus.slice(separator + 1);
  if (isSchoolWide(entry)) return true;
  if (kind === 'class') return entry.classId === value;
  if (kind === 'teacher') {
    const allStaff = scheduleTypeOf(entry) === 'MEETING' && !entry.classId && !entry.teacherId;
    return allStaff || entry.teacherId === value || entry.substituteTeacherId === value;
  }
  if (kind === 'room') return entry.room === value;
  return true;
}

export function activeFilterCount(filters: CalendarFilters) {
  return [
    filters.types.length !== SCHEDULE_TYPES.length,
    filters.status !== 'all',
    Boolean(filters.focus),
    Boolean(filters.academicYear),
    Boolean(filters.term),
  ].filter(Boolean).length;
}

export function filterOptions(entries: TimetableEntry[]) {
  const classes = new Map<string, string>();
  const teachers = new Map<string, string>();
  const rooms = new Set<string>();
  const years = new Set<string>();
  const terms = new Set<string>();
  entries.forEach((entry) => {
    if (entry.classId) classes.set(entry.classId, entry.className || classes.get(entry.classId) || 'Unnamed class');
    if (entry.teacherId) teachers.set(entry.teacherId, entry.teacherName || teachers.get(entry.teacherId) || 'Unnamed teacher');
    if (entry.substituteTeacherId) {
      teachers.set(entry.substituteTeacherId, entry.substituteTeacherName || teachers.get(entry.substituteTeacherId) || 'Unnamed teacher');
    }
    if (entry.room?.trim()) rooms.add(entry.room.trim());
    if (entry.academicYear?.trim()) years.add(entry.academicYear.trim());
    if (entry.term?.trim()) terms.add(entry.term.trim());
  });
  const sorted = (map: Map<string, string>) => Array.from(map, ([value, label]) => ({ value, label }))
    .sort((first, second) => first.label.localeCompare(second.label));
  return {
    classes: sorted(classes),
    teachers: sorted(teachers),
    rooms: Array.from(rooms).sort((first, second) => first.localeCompare(second)),
    years: Array.from(years).sort().reverse(),
    terms: Array.from(terms).sort(),
  };
}

export function occurrencesOn(visible: TimetableEntry[], all: TimetableEntry[], date: Date): Occurrence[] {
  const key = localDateKey(date);
  return visible
    .filter((entry) => occursOn(entry, date))
    .map((entry) => ({
      key: `${entry.id}:${key}`,
      entry,
      date,
      closedBy: isClosedClass(entry, all, date) ? closureForDay(all, date, entry.classId) : null,
    }))
    .sort((first, second) => toMinutes(first.entry.startTime) - toMinutes(second.entry.startTime)
      || toMinutes(first.entry.endTime) - toMinutes(second.entry.endTime)
      || timetableEntryTitle(first.entry).localeCompare(timetableEntryTitle(second.entry)));
}

export function buildDays(visible: TimetableEntry[], all: TimetableEntry[], days: Date[]): DayBucket[] {
  return days.map((date) => {
    const occurrences = occurrencesOn(visible, all, date);
    return {
      date,
      key: localDateKey(date),
      holidays: occurrences.filter((occurrence) => isHolidayEntry(occurrence.entry)),
      items: occurrences.filter((occurrence) => !isHolidayEntry(occurrence.entry)),
    };
  });
}

function holidayGroupKey(entry: TimetableEntry) {
  return [timetableEntryTitle(entry), entry.classId || '', entry.status || 'ACTIVE'].join('|');
}

export function holidaySegments(days: DayBucket[]): HolidaySegment[] {
  const segments: HolidaySegment[] = [];
  const open = new Map<string, HolidaySegment>();
  days.forEach((day, index) => {
    const seen = new Set<string>();
    day.holidays.forEach((occurrence) => {
      const group = holidayGroupKey(occurrence.entry);
      if (seen.has(group)) return;
      seen.add(group);
      const current = open.get(group);
      if (current && current.start + current.span === index) {
        current.span += 1;
      } else {
        const segment = { occurrence, start: index, span: 1, lane: 0 };
        segments.push(segment);
        open.set(group, segment);
      }
    });
  });
  const laneEnds: number[] = [];
  segments
    .sort((first, second) => first.start - second.start || second.span - first.span)
    .forEach((segment) => {
      let lane = laneEnds.findIndex((end) => end <= segment.start);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(0);
      }
      laneEnds[lane] = segment.start + segment.span;
      segment.lane = lane;
    });
  return segments;
}

export function laneCount(segments: HolidaySegment[]) {
  return segments.reduce((count, segment) => Math.max(count, segment.lane + 1), 0);
}

export function hourWindow(days: DayBucket[], fallbackStart = 8, fallbackEnd = 16) {
  const timed = days.flatMap((day) => day.items);
  const starts = timed.map((occurrence) => toMinutes(occurrence.entry.startTime));
  const ends = timed.map((occurrence) => toMinutes(occurrence.entry.endTime));
  const start = Math.max(0, Math.floor(Math.min(fallbackStart * 60, ...starts) / 60));
  const end = Math.min(24, Math.ceil(Math.max(fallbackEnd * 60, ...ends) / 60));
  return { start, end: Math.max(end, start + 1) };
}

export function isRunning(occurrence: Occurrence) {
  return occurrence.entry.status !== 'CANCELLED' && !occurrence.closedBy;
}

export function rangeSummary(days: DayBucket[]) {
  const items = days.flatMap((day) => day.items);
  const running = items.filter(isRunning);
  const holidayDays = days.filter((day) => day.holidays.some((holiday) => holiday.entry.status !== 'CANCELLED')).length;
  return {
    classes: running.filter((occurrence) => scheduleTypeOf(occurrence.entry) === 'CLASS').length,
    exams: running.filter((occurrence) => scheduleTypeOf(occurrence.entry) === 'EXAM').length,
    meetings: running.filter((occurrence) => scheduleTypeOf(occurrence.entry) === 'MEETING').length,
    events: running.filter((occurrence) => scheduleTypeOf(occurrence.entry) === 'SPECIAL_EVENT').length,
    cancelled: items.filter((occurrence) => occurrence.entry.status === 'CANCELLED').length,
    holidayDays,
  };
}

export function countByType(days: DayBucket[]) {
  const counts = Object.fromEntries(SCHEDULE_TYPES.map((type) => [type, 0])) as Record<ScheduleType, number>;
  days.forEach((day) => {
    [...day.holidays, ...day.items].forEach((occurrence) => {
      counts[scheduleTypeOf(occurrence.entry)] += 1;
    });
  });
  return counts;
}

export function formatOccurrenceDate(date: Date) {
  return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatStoredDate(value: string | null | undefined) {
  if (!value) return '';
  const date = parseDateParam(value.slice(0, 10));
  return date ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}

export function describeRepeat(entry: TimetableEntry) {
  if (entry.eventDate) return 'One-time item';
  const repeat = entry.recurrence === 'BIWEEKLY' ? `Every other ${entry.dayOfWeek}` : `Every ${entry.dayOfWeek}`;
  const from = formatStoredDate(entry.effectiveFrom);
  const until = formatStoredDate(entry.effectiveUntil);
  if (from && until) return `${repeat}, ${from} to ${until}`;
  if (from) return `${repeat}, from ${from}`;
  if (until) return `${repeat}, until ${until}`;
  return repeat;
}

export type PlacedOccurrence = {
  occurrence: Occurrence;
  lane: number;
  lanes: number;
  span: number;
};

export function layoutOccurrences(items: Occurrence[]): PlacedOccurrence[] {
  const startOf = (occurrence: Occurrence) => toMinutes(occurrence.entry.startTime);
  const endOf = (occurrence: Occurrence) => Math.max(startOf(occurrence) + 1, toMinutes(occurrence.entry.endTime));
  const sorted = [...items].sort((first, second) => startOf(first) - startOf(second) || endOf(second) - endOf(first));
  const placed: PlacedOccurrence[] = [];
  let cluster: Array<{ occurrence: Occurrence; lane: number }> = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;

  const flush = () => {
    const lanes = Math.max(1, laneEnds.length);
    cluster.forEach((item) => {
      let span = 1;
      for (let lane = item.lane + 1; lane < lanes; lane += 1) {
        const blocked = cluster.some((other) => other.lane === lane
          && startOf(other.occurrence) < endOf(item.occurrence)
          && startOf(item.occurrence) < endOf(other.occurrence));
        if (blocked) break;
        span += 1;
      }
      placed.push({ occurrence: item.occurrence, lane: item.lane, lanes, span });
    });
    cluster = [];
    laneEnds = [];
    clusterEnd = -Infinity;
  };

  sorted.forEach((occurrence) => {
    const start = startOf(occurrence);
    if (cluster.length && start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(endOf(occurrence));
    } else {
      laneEnds[lane] = endOf(occurrence);
    }
    cluster.push({ occurrence, lane });
    clusterEnd = Math.max(clusterEnd, endOf(occurrence));
  });
  if (cluster.length) flush();
  return placed;
}
