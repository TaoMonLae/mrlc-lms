import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isSameLocalDate, timetableEntryTitle } from '@/src/lib/timetable';
import { scheduleTypeOf, type DayBucket, type Occurrence } from '@/src/lib/calendarModel';
import { isStruck, metaFor, occurrenceNote, occurrenceTone, TYPE_META } from './calendarMeta';
import { MonCalendarDay } from './MonCalendarDay';

type OpenHandler = (occurrence: Occurrence, anchor: HTMLElement) => void;

export function AgendaRow({
  occurrence, meta, onOpen,
}: {
  occurrence: Occurrence;
  meta: string;
  onOpen: OpenHandler;
}) {
  const { entry } = occurrence;
  const typeMeta = metaFor(entry);
  const Icon = typeMeta.icon;
  const title = timetableEntryTitle(entry);
  const note = occurrenceNote(occurrence);
  const holiday = scheduleTypeOf(entry) === 'HOLIDAY';
  return (
    <button
      type="button"
      onClick={(event) => onOpen(occurrence, event.currentTarget)}
      className="grid w-full grid-cols-[3.5rem_minmax(0,1fr)] items-start gap-3 px-4 sm:grid-cols-[4.75rem_minmax(0,1fr)] py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <span className="pt-0.5 text-sm tabular-nums">
        {holiday ? <span className="font-semibold">All day</span> : (
          <>
            <span className="block font-semibold">{entry.startTime}</span>
            <span className="block text-xs text-muted-foreground">{entry.endTime}</span>
          </>
        )}
      </span>
      <span className="flex min-w-0 items-start gap-3">
        <span className={cn('grid size-8 shrink-0 place-items-center rounded-sm border', occurrenceTone(occurrence))} aria-hidden="true">
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('line-clamp-2 text-sm font-semibold sm:line-clamp-1', isStruck(occurrence) && 'line-through decoration-1')}>{title}</span>
          <span className="block text-xs text-muted-foreground sm:truncate">{[typeMeta.label, meta].filter(Boolean).join(' · ')}</span>
          {note && <span className="mt-1 inline-flex rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-foreground">{note}</span>}
        </span>
      </span>
    </button>
  );
}

export function DayAgenda({
  day, describe, onOpen, empty,
}: {
  day: DayBucket;
  describe: (occurrence: Occurrence) => string;
  onOpen: OpenHandler;
  empty?: ReactNode;
}) {
  const rows = [...day.holidays, ...day.items.filter((occurrence) => !occurrence.closedBy)];
  const closed = day.items.filter((occurrence) => occurrence.closedBy);
  if (!rows.length && !closed.length) {
    return <div className="px-4 py-6 text-sm text-muted-foreground">{empty || 'Nothing scheduled.'}</div>;
  }
  return (
    <div className="divide-y divide-border">
      {rows.map((occurrence) => <AgendaRow key={occurrence.key} occurrence={occurrence} meta={describe(occurrence)} onOpen={onOpen} />)}
      {closed.length > 0 && (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm text-muted-foreground hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden="true" />
            {closed.length} {closed.length === 1 ? 'class is' : 'classes are'} off for the holiday
          </summary>
          <div className="divide-y divide-border border-t border-border">
            {closed.map((occurrence) => <AgendaRow key={occurrence.key} occurrence={occurrence} meta={describe(occurrence)} onOpen={onOpen} />)}
          </div>
        </details>
      )}
    </div>
  );
}

export function AgendaList({
  days, describe, onOpen, onPickDay, emptyMessage,
}: {
  days: DayBucket[];
  describe: (occurrence: Occurrence) => string;
  onOpen: OpenHandler;
  onPickDay: (date: Date) => void;
  emptyMessage?: ReactNode;
}) {
  const today = new Date();
  return (
    <div>
      {days.map((day) => {
        const isToday = isSameLocalDate(day.date, today);
        const count = day.items.filter((occurrence) => !occurrence.closedBy).length + day.holidays.length;
        return (
          <section key={day.key} aria-labelledby={`agenda-${day.key}`} className="border-b border-border last:border-b-0">
            <div className="flex flex-wrap items-center gap-x-3 bg-muted/40 px-4 py-2 text-sm">
              <h3 id={`agenda-${day.key}`}>
                <button type="button" onClick={() => onPickDay(day.date)} className="rounded-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                  {day.date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}
                </button>
              </h3>
              {isToday && <span className="rounded-sm bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">Today</span>}
              <MonCalendarDay date={day.date} />
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">{count ? `${count} ${count === 1 ? 'item' : 'items'}` : ''}</span>
            </div>
            {!emptyMessage && (count || day.items.length ? (
              <DayAgenda day={day} describe={describe} onOpen={onOpen} />
            ) : (
              <p className="px-4 py-3 text-sm text-muted-foreground">Nothing scheduled.</p>
            ))}
          </section>
        );
      })}
      {emptyMessage && <div className="px-6 py-8 text-center">{emptyMessage}</div>}
    </div>
  );
}

export function WeekStrip({
  days, selected, onSelect,
}: {
  days: DayBucket[];
  selected: Date;
  onSelect: (date: Date) => void;
}) {
  const today = new Date();
  return (
    <div className="grid grid-cols-7 gap-1 border-b border-border px-2 py-2">
      {days.map((day) => {
        const isSelected = isSameLocalDate(day.date, selected);
        const isToday = isSameLocalDate(day.date, today);
        const first = [...day.holidays, ...day.items].find((occurrence) => occurrence.entry.status !== 'CANCELLED' && !occurrence.closedBy);
        return (
          <button
            key={day.key}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(day.date)}
            aria-label={day.date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
            className={cn(
              'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-sm text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring',
              isSelected ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
              !isSelected && isToday && 'text-primary ring-1 ring-inset ring-primary/50',
            )}
          >
            <span className={cn('font-medium', !isSelected && !isToday && 'text-muted-foreground')}>
              {day.date.toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2)}
            </span>
            <span className="text-base font-semibold tabular-nums">{day.date.getDate()}</span>
            <span className={cn('size-1.5 rounded-full', first ? (isSelected ? 'bg-primary-foreground' : TYPE_META[scheduleTypeOf(first.entry)].swatch) : 'bg-transparent')} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
