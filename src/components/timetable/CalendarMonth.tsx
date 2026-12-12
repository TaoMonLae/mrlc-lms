import { BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isSameLocalDate, timetableEntryTitle } from '@/src/lib/timetable';
import {
  holidaySegments, isRunning, laneCount, scheduleTypeOf, SCHEDULE_TYPES, type DayBucket, type Occurrence,
} from '@/src/lib/calendarModel';
import { isStruck, metaFor, occurrenceTone, TYPE_META } from './calendarMeta';
import { MonCalendarDay } from './MonCalendarDay';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const VISIBLE_ITEMS = 3;

type OpenHandler = (occurrence: Occurrence, anchor: HTMLElement) => void;

function chunk(days: DayBucket[]) {
  const weeks: DayBucket[][] = [];
  for (let index = 0; index < days.length; index += 7) weeks.push(days.slice(index, index + 7));
  return weeks;
}

function dayLabel(date: Date) {
  return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function CalendarMonth({
  days, cursor, onOpen, onPickDay,
}: {
  days: DayBucket[];
  cursor: Date;
  onOpen: OpenHandler;
  onPickDay: (date: Date) => void;
}) {
  const today = new Date();
  return (
    <div aria-label={cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}>
      <div className="grid grid-cols-7 border-b border-border">
        {WEEKDAYS.map((weekday) => (
          <div key={weekday} className="border-l border-border px-2 py-2 text-xs font-medium text-muted-foreground first:border-l-0">{weekday}</div>
        ))}
      </div>
      {chunk(days).map((week) => {
        const segments = holidaySegments(week);
        const lanes = laneCount(segments);
        return (
          <div key={week[0].key} className="relative grid grid-cols-7 border-b border-border last:border-b-0">
            {week.map((day) => {
              const outside = day.date.getMonth() !== cursor.getMonth();
              const isToday = isSameLocalDate(day.date, today);
              const others = day.items.filter((occurrence) => scheduleTypeOf(occurrence.entry) !== 'CLASS');
              const classes = day.items.filter((occurrence) => scheduleTypeOf(occurrence.entry) === 'CLASS' && isRunning(occurrence));
              const shown = others.slice(0, VISIBLE_ITEMS);
              const hidden = others.length - shown.length;
              const closed = day.holidays.some((holiday) => holiday.entry.status !== 'CANCELLED' && !holiday.entry.classId);
              return (
                <div
                  key={day.key}
                  className={cn(
                    'flex min-h-[7.5rem] min-w-0 flex-col gap-1 border-l border-border px-1.5 pb-1.5 pt-1 first:border-l-0',
                    outside && 'bg-muted/35',
                    closed && 'bg-muted/50',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onPickDay(day.date)}
                    className={cn(
                      'grid h-6 min-w-6 place-items-center self-start rounded-sm px-1 text-xs font-semibold tabular-nums transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring',
                      isToday && 'bg-primary text-primary-foreground hover:bg-primary/90',
                      outside && !isToday && 'text-muted-foreground',
                    )}
                    aria-label={`Open ${dayLabel(day.date)} in day view`}
                  >
                    {day.date.getDate()}
                  </button>
                  {lanes > 0 && <div aria-hidden="true" style={{ height: lanes * 24 - 2 }} />}
                  <MonCalendarDay date={day.date} />
                  {shown.map((occurrence) => {
                    const Icon = metaFor(occurrence.entry).icon;
                    const title = timetableEntryTitle(occurrence.entry);
                    return (
                      <button
                        key={occurrence.key}
                        type="button"
                        onClick={(event) => onOpen(occurrence, event.currentTarget)}
                        className={cn(
                          'flex min-w-0 items-center gap-1 rounded-sm border px-1.5 py-0.5 text-left text-[11px] leading-4 text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                          occurrenceTone(occurrence),
                        )}
                        aria-label={`${title}, ${dayLabel(day.date)}, ${occurrence.entry.startTime} to ${occurrence.entry.endTime}`}
                      >
                        <Icon className="size-3 shrink-0" aria-hidden="true" />
                        <span className="shrink-0 tabular-nums text-muted-foreground">{occurrence.entry.startTime}</span>
                        <span className={cn('truncate font-medium', isStruck(occurrence) && 'line-through')}>{title}</span>
                      </button>
                    );
                  })}
                  {(classes.length > 0 || hidden > 0) && (
                    <button
                      type="button"
                      onClick={() => onPickDay(day.date)}
                      className="mt-auto flex items-center gap-1 self-start rounded-sm px-1 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {classes.length > 0 && <><BookOpen className="size-3" aria-hidden="true" />{classes.length} {classes.length === 1 ? 'class' : 'classes'}</>}
                      {classes.length > 0 && hidden > 0 && <span aria-hidden="true">·</span>}
                      {hidden > 0 && <span>{hidden} more</span>}
                    </button>
                  )}
                </div>
              );
            })}
            {lanes > 0 && (
              <div
                className="pointer-events-none absolute inset-x-0 top-8 grid grid-cols-7 gap-y-1"
                style={{ gridTemplateRows: `repeat(${lanes}, 1.25rem)` }}
              >
                {segments.map((segment) => {
                  const title = timetableEntryTitle(segment.occurrence.entry);
                  const Icon = metaFor(segment.occurrence.entry).icon;
                  return (
                    <button
                      key={segment.occurrence.key}
                      type="button"
                      onClick={(event) => onOpen(segment.occurrence, event.currentTarget)}
                      style={{ gridColumn: `${segment.start + 1} / span ${segment.span}`, gridRow: segment.lane + 1 }}
                      className={cn(
                        'pointer-events-auto mx-1 flex min-w-0 items-center gap-1 rounded-sm border px-1.5 text-left text-[11px] font-semibold leading-4 text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                        occurrenceTone(segment.occurrence),
                      )}
                      aria-label={`${title}, holiday from ${dayLabel(week[segment.start].date)}${segment.span > 1 ? ` to ${dayLabel(week[segment.start + segment.span - 1].date)}` : ''}`}
                    >
                      <Icon className="size-3 shrink-0" aria-hidden="true" />
                      <span className={cn('truncate', isStruck(segment.occurrence) && 'line-through')}>{title}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function CompactMonth({
  days, cursor, selected, onSelect,
}: {
  days: DayBucket[];
  cursor: Date;
  selected: Date;
  onSelect: (date: Date) => void;
}) {
  const today = new Date();
  return (
    <div>
      <div className="grid grid-cols-7 px-1 pt-1">
        {WEEKDAYS.map((weekday) => <div key={weekday} className="py-1 text-center text-[11px] font-medium text-muted-foreground">{weekday.slice(0, 1)}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-0.5 px-1 pb-2">
        {days.map((day) => {
          const outside = day.date.getMonth() !== cursor.getMonth();
          const isSelected = isSameLocalDate(day.date, selected);
          const isToday = isSameLocalDate(day.date, today);
          const types = SCHEDULE_TYPES.filter((type) => [...day.holidays, ...day.items].some((occurrence) => scheduleTypeOf(occurrence.entry) === type && occurrence.entry.status !== 'CANCELLED' && !occurrence.closedBy));
          return (
            <button
              key={day.key}
              type="button"
              onClick={() => onSelect(day.date)}
              aria-pressed={isSelected}
              aria-label={`${dayLabel(day.date)}${types.length ? `: ${types.map((type) => TYPE_META[type].plural.toLowerCase()).join(', ')}` : ', nothing scheduled'}`}
              className={cn(
                'flex h-14 flex-col items-center justify-start gap-1 rounded-sm pt-1.5 text-sm font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                isSelected ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                !isSelected && isToday && 'text-primary ring-1 ring-primary/50 ring-inset',
                !isSelected && outside && 'text-muted-foreground',
              )}
            >
              {day.date.getDate()}
              <span className="flex h-1.5 items-center gap-0.5" aria-hidden="true">
                {types.slice(0, 3).map((type) => (
                  <span key={type} className={cn('size-1.5 rounded-full', isSelected ? 'bg-primary-foreground' : TYPE_META[type].swatch)} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
