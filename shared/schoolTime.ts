export const SCHOOL_TIME_ZONE = 'Asia/Kuala_Lumpur';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const dayKeyFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: SCHOOL_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

export function schoolDateKey(value: Date = new Date()): string {
  const parts = dayKeyFormatter.formatToParts(value);
  const part = (type: string) => parts.find((item) => item.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function isDateOnlyKey(value: string): boolean {
  const match = DATE_ONLY.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value;
}

export function isAfterSchoolToday(input: string | Date, now: Date = new Date()): boolean {
  if (typeof input === 'string' && isDateOnlyKey(input)) return input > schoolDateKey(now);
  const date = input instanceof Date ? input : new Date(input);
  return date.getTime() > now.getTime();
}

function zoneOffsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at);
  const part = (type: string) => Number(parts.find((item) => item.type === type)!.value);
  const asUtc = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

export function schoolDayStart(key: string, timeZone: string = SCHOOL_TIME_ZONE): Date | null {
  if (!isDateOnlyKey(key)) return null;
  const midnightUtc = Date.parse(`${key}T00:00:00.000Z`);
  const firstGuess = midnightUtc - zoneOffsetMs(new Date(midnightUtc), timeZone);
  return new Date(midnightUtc - zoneOffsetMs(new Date(firstGuess), timeZone));
}
