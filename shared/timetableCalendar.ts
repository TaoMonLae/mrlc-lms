export type CalendarDayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

export const CALENDAR_DAYS: CalendarDayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const DAY_MS = 86_400_000;
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface CalendarScheduleEntry {
  id?: string;
  dayOfWeek: string;
  recurrence?: string | null;
  eventDate?: string | Date | null;
  effectiveFrom?: string | Date | null;
  effectiveUntil?: string | Date | null;
  scheduleType?: string | null;
  status?: string | null;
  classId?: string | null;
  notes?: string | null;
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE_KEY.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3]);
}

export function toDateKey(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const key = value.slice(0, 10);
  return isDateKey(key) ? key : null;
}

export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dayIndex(key: string): number {
  const [year, month, day] = key.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

function keyFromIndex(index: number): string {
  return new Date(index * DAY_MS).toISOString().slice(0, 10);
}

export function addDaysToKey(key: string, days: number): string {
  return keyFromIndex(dayIndex(key) + days);
}

export function weekdayOfKey(key: string): CalendarDayOfWeek {
  return CALENDAR_DAYS[(dayIndex(key) + 3) % 7];
}

function mondayIndex(key: string): number {
  const index = dayIndex(key);
  return index - ((index + 3) % 7);
}

export function normalizeDayOfWeek(value: unknown): CalendarDayOfWeek | null {
  if (typeof value !== 'string') return null;
  const lower = value.trim().toLowerCase();
  return CALENDAR_DAYS.find((day) => day.toLowerCase() === lower) ?? null;
}

export function normalizeClockTime(value: string): string {
  const [hours, minutes] = value.split(':');
  return `${String(Number(hours)).padStart(2, '0')}:${String(Number(minutes)).padStart(2, '0')}`;
}

export function clockMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

function isOneOff(entry: CalendarScheduleEntry): boolean {
  return Boolean(toDateKey(entry.eventDate));
}

export function occursOnDateKey(entry: CalendarScheduleEntry, key: string): boolean {
  const eventKey = toDateKey(entry.eventDate);
  if (eventKey) return eventKey === key;
  if (normalizeDayOfWeek(entry.dayOfWeek) !== weekdayOfKey(key)) return false;
  if (entry.recurrence === 'ONCE') return true;
  const from = toDateKey(entry.effectiveFrom);
  const until = toDateKey(entry.effectiveUntil);
  if (from && key < from) return false;
  if (until && key > until) return false;
  if (entry.recurrence === 'BIWEEKLY' && from) {
    const weeks = Math.round((mondayIndex(key) - mondayIndex(from)) / 7);
    return weeks % 2 === 0;
  }
  return true;
}

export function schedulesCanCoincide(first: CalendarScheduleEntry, second: CalendarScheduleEntry): boolean {
  const firstKey = toDateKey(first.eventDate);
  const secondKey = toDateKey(second.eventDate);
  if (firstKey && secondKey) return firstKey === secondKey;
  if (firstKey) return occursOnDateKey(second, firstKey);
  if (secondKey) return occursOnDateKey(first, secondKey);
  const day = normalizeDayOfWeek(first.dayOfWeek);
  if (!day || day !== normalizeDayOfWeek(second.dayOfWeek)) return false;
  const froms = [first.effectiveFrom, second.effectiveFrom].map(toDateKey).filter((key): key is string => Boolean(key));
  const untils = [first.effectiveUntil, second.effectiveUntil].map(toDateKey).filter((key): key is string => Boolean(key));
  const start = froms.length ? froms.sort().at(-1)! : '2000-01-03';
  const end = untils.length ? untils.sort()[0] : null;
  if (end && end < start) return false;
  let candidate = start;
  while (weekdayOfKey(candidate) !== day) candidate = addDaysToKey(candidate, 1);
  for (let week = 0; week < 2; week += 1) {
    const key = addDaysToKey(candidate, week * 7);
    if (end && key > end) return false;
    if (occursOnDateKey(first, key) && occursOnDateKey(second, key)) return true;
  }
  return false;
}

export function isSchoolClosure(entry: CalendarScheduleEntry): boolean {
  return entry.scheduleType === 'HOLIDAY' && entry.status !== 'CANCELLED';
}

export function closureOn<T extends CalendarScheduleEntry>(entries: T[], key: string, classId?: string | null): T | null {
  return entries.find((entry) => isSchoolClosure(entry)
    && (!entry.classId || (classId != null && entry.classId === classId))
    && occursOnDateKey(entry, key)) ?? null;
}

export function closesClass(entry: CalendarScheduleEntry): boolean {
  return (entry.scheduleType ?? 'CLASS') === 'CLASS' && !isOneOff(entry);
}

export function closureTitle(entry: CalendarScheduleEntry): string {
  return entry.notes?.trim() || 'School holiday';
}

export type ScheduleDateIssue = { field: 'eventDate' | 'effectiveFrom' | 'effectiveUntil'; message: string };

export function checkScheduleDates(entry: {
  recurrence?: string | null;
  eventDate?: string | Date | null;
  effectiveFrom?: string | Date | null;
  effectiveUntil?: string | Date | null;
}): ScheduleDateIssue | null {
  const recurrence = entry.recurrence || 'WEEKLY';
  for (const field of ['eventDate', 'effectiveFrom', 'effectiveUntil'] as const) {
    const value = entry[field];
    if (value && !toDateKey(value)) return { field, message: 'Use a real date in YYYY-MM-DD format.' };
  }
  if (recurrence === 'ONCE') {
    return toDateKey(entry.eventDate) ? null : { field: 'eventDate', message: 'Choose the date of this one-time item.' };
  }
  const from = toDateKey(entry.effectiveFrom);
  const until = toDateKey(entry.effectiveUntil);
  if (recurrence === 'BIWEEKLY' && !from) return { field: 'effectiveFrom', message: 'An every-two-weeks item needs a start date to know which weeks it runs.' };
  if (from && until && until < from) return { field: 'effectiveUntil', message: 'The end date must be on or after the start date.' };
  return null;
}
