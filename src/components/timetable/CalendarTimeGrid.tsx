import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { isSameLocalDate, timetableEntryTitle, toMinutes } from '@/src/lib/timetable';
import {
  holidaySegments, hourWindow, laneCount, layoutOccurrences, type DayBucket, type Occurrence,
} from '@/src/lib/calendarModel';
import { isStruck, metaFor, occurrenceNote, occurrenceTone } from './calendarMeta';
import { MonCalendarDay } from './MonCalendarDay';

const PX_PER_MINUTE = 1.1;
const GUTTER = '3.5rem';

type OpenHandler = (occurrence: Occurrence, anchor: HTMLElement) => void;

function useNowMinutes() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function CalendarTimeGrid({
  days, mode, describe, onOpen, onPickDay, emptyMessage,
}: {
  days: DayBucket[];
  mode: 'week' | 'day';
  describe: (occurrence: Occurrence, detailed: boolean) => string;
  onOpen: OpenHandler;
  onPickDay: (date: Date) => void;
  emptyMessage?: ReactNode;
}) {
  const now = useNowMinutes();
  const { start, end } = hourWindow(days);
  const hours = Array.from({ length: end - start + 1 }, (_, index) => start + index);
  const height = (end - start) * 60 * PX_PER_MINUTE;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowTop = nowMinutes >= start * 60 && nowMinutes <= end * 60 ? (nowMinutes - start * 60) * PX_PER_MINUTE : null;
  const segments = holidaySegments(days);
  const lanes = laneCount(segments);
  const columns = `repeat(${days.length}, minmax(0, 1fr))`;
  const template = `${GUTTER} ${columns}`;
  const detailed = mode === 'day';

  return (
    <div className="overflow-x-auto" role="region" aria-label={mode === 'day' ? 'Day schedule' : 'Week schedule'} tabIndex={-1}>
      <div className={cn(mode === 'week' && 'min-w-[49rem]')}>
        <div className="grid border-b border-border" style={{ gridTemplateColumns: template }}>
          <div aria-hidden="true" />
          {days.map((day) => {
            const today = isSameLocalDate(day.date, now);
            const label = (
              <>
                <span className={cn('text-xs font-medium', today ? 'text-primary' : 'text-muted-foreground')}>
                  {day.date.toLocaleDateString('en-GB', { weekday: mode === 'day' ? 'long' : 'short' })}
                </span>
                <span className={cn(
                  'grid h-7 min-w-7 place-items-center rounded-sm px-1 text-base font-semibold tabular-nums',
                  mode === 'week' && '-ml-1',
                  today ? 'bg-primary text-primary-foreground' : 'text-foreground',
                )}>
                  {day.date.getDate()}
                </span>
              </>
            );
            return (
              <div key={day.key} className={cn('min-w-0 border-l border-border px-2 py-1.5', detailed && 'flex items-center gap-4')}>
                {detailed ? (
                  <div className="flex items-center gap-2">{label}</div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onPickDay(day.date)}
                    className="flex w-full items-center justify-between rounded-sm hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring"
                    aria-label={`Open ${day.date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} in day view`}
                  >
                    {label}
                  </button>
                )}
                <MonCalendarDay date={day.date} />
              </div>
            );
          })}
        </div>

        {lanes > 0 && (
          <div className="grid border-b border-border" style={{ gridTemplateColumns: template }}>
            <div className="flex items-start justify-end pr-2 pt-1.5 text-[11px] text-muted-foreground">All day</div>
            <div
              className="grid gap-y-1 border-l border-border px-1 py-1"
              style={{ gridColumn: `2 / span ${days.length}`, gridTemplateColumns: columns, gridTemplateRows: `repeat(${lanes}, auto)` }}
            >
              {segments.map((segment) => {
                const { occurrence } = segment;
                const Icon = metaFor(occurrence.entry).icon;
                const cancelled = occurrence.entry.status === 'CANCELLED';
                const title = timetableEntryTitle(occurrence.entry);
                return (
                  <button
                    key={occurrence.key}
                    type="button"
                    onClick={(event) => onOpen(occurrence, event.currentTarget)}
                    style={{ gridColumn: `${segment.start + 1} / span ${segment.span}`, gridRow: segment.lane + 1 }}
                    className={cn(
                      'mx-0.5 flex min-w-0 items-center gap-1.5 rounded-sm border px-2 py-1 text-left text-xs font-semibold text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                      occurrenceTone(occurrence),
                    )}
                    aria-label={`${title}, ${occurrence.entry.classId ? occurrence.entry.className || 'class' : 'whole school'} holiday${cancelled ? ', cancelled' : ''}`}
                  >
                    <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className={cn('truncate', cancelled && 'line-through')}>{title}</span>
                    {occurrence.entry.classId && <span className="hidden truncate font-normal text-muted-foreground xl:inline">· {occurrence.entry.className}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="relative grid" style={{ gridTemplateColumns: template }}>
          <div className="relative" style={{ height }}>
            {hours.map((hour, position) => (
              <span
                key={hour}
                className={cn(
                  'absolute right-2 text-[11px] tabular-nums text-muted-foreground',
                  position === 0 ? 'translate-y-0.5' : position === hours.length - 1 ? '-translate-y-full' : '-translate-y-1/2',
                )}
                style={{ top: (hour - start) * 60 * PX_PER_MINUTE }}
              >
                {String(hour).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          {days.map((day) => {
            const today = isSameLocalDate(day.date, now);
            const closed = day.holidays.some((holiday) => holiday.entry.status !== 'CANCELLED' && !holiday.entry.classId);
            return (
              <div key={day.key} className={cn('relative border-l border-border', closed && 'bg-muted')} style={{ height }}>
                {hours.slice(1, -1).map((hour) => (
                  <div key={hour} className="pointer-events-none absolute inset-x-0 border-t border-border/70" style={{ top: (hour - start) * 60 * PX_PER_MINUTE }} />
                ))}
                {today && nowTop !== null && (
                  <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: nowTop }} aria-hidden="true">
                    <span className="-ml-1 size-2 rounded-full bg-academic-coral" />
                    <span className="h-0.5 flex-1 bg-academic-coral" />
                  </div>
                )}
                {layoutOccurrences(mode === 'week' ? day.items.filter((occurrence) => !occurrence.closedBy) : day.items).map(({ occurrence, lane, lanes: laneTotal, span }) => (
                  <GridBlock
                    key={occurrence.key}
                    occurrence={occurrence}
                    top={(toMinutes(occurrence.entry.startTime) - start * 60) * PX_PER_MINUTE}
                    blockHeight={Math.max(26, (toMinutes(occurrence.entry.endTime) - toMinutes(occurrence.entry.startTime)) * PX_PER_MINUTE - 2)}
                    lane={lane}
                    lanes={laneTotal}
                    span={span}
                    meta={describe(occurrence, detailed)}
                    onOpen={onOpen}
                  />
                ))}
              </div>
            );
          })}
          {emptyMessage && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center p-6" style={{ left: GUTTER }}>
              <div className="pointer-events-auto max-w-sm rounded-sm border border-border bg-card px-5 py-4 text-center">{emptyMessage}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function GridBlock({
  occurrence, top, blockHeight, lane, lanes, span, meta, onOpen,
}: {
  occurrence: Occurrence;
  top: number;
  blockHeight: number;
  lane: number;
  lanes: number;
  span: number;
  meta: string;
  onOpen: OpenHandler;
}) {
  const { entry } = occurrence;
  const Icon = metaFor(entry).icon;
  const title = timetableEntryTitle(entry);
  const note = occurrenceNote(occurrence);
  const struck = isStruck(occurrence);
  const width = 100 / lanes;
  return (
    <button
      type="button"
      onClick={(event) => onOpen(occurrence, event.currentTarget)}
      className={cn(
        'absolute z-10 flex flex-col overflow-hidden rounded-sm border px-1.5 py-1 text-left text-foreground transition-colors focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
        occurrenceTone(occurrence),
      )}
      style={{ top: top + 1, height: blockHeight, left: `calc(${lane * width}% + 2px)`, width: `calc(${width * span}% - 4px)` }}
      aria-label={`${title}, ${entry.startTime} to ${entry.endTime}${meta ? `, ${meta}` : ''}${note ? `, ${note}` : ''}`}
    >
      <span className={cn('block truncate text-xs font-semibold leading-4', struck && 'line-through decoration-1')}>{title}</span>
      <span className="flex min-w-0 items-center gap-1 text-[11px] leading-4 text-muted-foreground tabular-nums">
        <Icon className="size-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{entry.startTime}–{entry.endTime}</span>
      </span>
      {blockHeight >= 50 && meta && <span className="block truncate text-[11px] leading-4 text-muted-foreground">{meta}</span>}
      {blockHeight >= 66 && note && <span className="mt-auto block truncate text-[11px] font-semibold leading-4">{note}</span>}
    </button>
  );
}
