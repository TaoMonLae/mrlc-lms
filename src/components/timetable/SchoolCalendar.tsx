import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CalendarOff, ChevronLeft, ChevronRight, Plus, SlidersHorizontal, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadError } from '@/src/components/ui/load-error';
import { useMediaQuery } from '@/src/hooks/useMediaQuery';
import { isSameLocalDate, timetableEntryTitle, type TimetableEntry } from '@/src/lib/timetable';
import {
  activeFilterCount, buildDays, countByType, DEFAULT_FILTERS, describeRepeat, formatOccurrenceDate,
  isCalendarView, matchesFilters, parseDateParam, dateParam, rangeFor, rangeIncludesToday, rangeSummary,
  rangeTitle, scheduleTypeOf, SCHEDULE_TYPES, shiftCursor, startOfDay,
  type CalendarFilters, type CalendarView, type DayBucket, type Occurrence,
} from '@/src/lib/calendarModel';
import { AgendaList, DayAgenda, WeekStrip } from './CalendarAgenda';
import { CalendarMonth, CompactMonth } from './CalendarMonth';
import { FilterPanel, MiniMonth } from './CalendarRail';
import { CalendarTimeGrid } from './CalendarTimeGrid';
import { MonCalendarDay } from './MonCalendarDay';
import { PrintableTimetable } from './PrintableTimetable';
import { metaFor, occurrenceNote, occurrenceTone } from './calendarMeta';

export type CalendarActions = (occurrence: Occurrence, close: () => void) => ReactNode;

const VIEW_LABELS: Record<CalendarView, string> = { day: 'Day', week: 'Week', month: 'Month', list: 'List' };
const STEP_LABELS: Record<CalendarView, string> = { day: 'day', week: 'week', month: 'month', list: 'week' };

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function teacherOf(entry: TimetableEntry) {
  return entry.status === 'SUBSTITUTED' && entry.substituteTeacherName ? entry.substituteTeacherName : entry.teacherName;
}

export function SchoolCalendar({
  entries, loading, error, onRetry, canFocus = false, addHref, renderActions, printTitle, onDaysChange,
}: {
  entries: TimetableEntry[];
  loading: boolean;
  error?: string;
  onRetry?: () => void;
  canFocus?: boolean;
  addHref?: string;
  renderActions?: CalendarActions;
  printTitle: string;
  onDaysChange?: (days: DayBucket[]) => void;
}) {
  const [params, setParams] = useSearchParams();
  const narrow = useMediaQuery('(max-width: 1023px)');
  const [filters, setFilters] = useState<CalendarFilters>(() => ({ ...DEFAULT_FILTERS, types: [...SCHEDULE_TYPES] }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState<{ occurrence: Occurrence; anchor: HTMLElement } | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);

  const viewParam = params.get('view');
  const dateValue = params.get('date');
  const view: CalendarView = isCalendarView(viewParam) ? viewParam : narrow ? 'day' : 'week';
  const shownView: CalendarView = narrow && view === 'week' ? 'list' : view;
  const cursor = useMemo(() => parseDateParam(dateValue) || startOfDay(new Date()), [dateValue]);

  const navigate = (next: { view?: CalendarView; date?: Date }) => {
    setParams((current) => {
      const updated = new URLSearchParams(current);
      if (next.view) updated.set('view', next.view);
      if (next.date) {
        if (isSameLocalDate(next.date, new Date())) updated.delete('date');
        else updated.set('date', dateParam(next.date));
      }
      return updated;
    }, { replace: true });
  };

  const close = () => setSelected(null);
  useEffect(() => { setSelected(null); }, [shownView, dateValue]);
  const liveEntry = selected ? entries.find((entry) => entry.id === selected.occurrence.entry.id) : undefined;
  const liveOccurrence = selected && liveEntry ? { ...selected.occurrence, entry: liveEntry } : null;
  useEffect(() => {
    if (selected && (!liveEntry || !matchesFilters(liveEntry, filters))) setSelected(null);
  }, [selected, liveEntry, filters]);

  const visible = useMemo(() => entries.filter((entry) => matchesFilters(entry, filters)), [entries, filters]);
  const typeless = useMemo(() => entries.filter((entry) => matchesFilters(entry, { ...filters, types: [...SCHEDULE_TYPES] })), [entries, filters]);
  const range = useMemo(() => rangeFor(shownView, cursor), [shownView, cursor]);
  const days = useMemo(() => buildDays(visible, entries, range), [visible, entries, range]);
  const counts = useMemo(() => countByType(buildDays(typeless, entries, range)), [typeless, entries, range]);
  const stripDays = useMemo(
    () => (narrow && shownView === 'day' ? buildDays(visible, entries, rangeFor('week', cursor)) : []),
    [narrow, shownView, visible, entries, cursor],
  );
  useEffect(() => { onDaysChange?.(days); }, [days, onDaysChange]);
  const summary = rangeSummary(days);
  const total = days.reduce((sum, day) => sum + day.items.length + day.holidays.length, 0);
  const filterCount = activeFilterCount(filters);
  const focusKind = filters.focus.slice(0, filters.focus.indexOf(':'));
  const atToday = rangeIncludesToday(shownView, cursor);
  const title = narrow && shownView === 'day'
    ? cursor.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : rangeTitle(shownView, cursor);

  const describe = (occurrence: Occurrence, detailed = false) => {
    const { entry } = occurrence;
    const type = scheduleTypeOf(entry);
    if (type === 'HOLIDAY') return entry.classId ? entry.className || 'One class' : 'Whole school';
    const teacher = teacherOf(entry);
    const parts = focusKind === 'teacher' ? [entry.className, entry.room]
      : focusKind === 'class' ? [teacher, entry.room]
        : focusKind === 'room' ? [entry.className, teacher]
          : detailed ? [entry.className, teacher, entry.room] : [entry.room, entry.className];
    const filled = parts.filter(Boolean) as string[];
    if (!filled.length && type === 'MEETING') return 'All staff';
    return filled.join(' · ');
  };

  const open = (occurrence: Occurrence, anchor: HTMLElement) => {
    anchorRef.current = anchor;
    setSelected({ occurrence, anchor });
  };
  const pickDay = (date: Date) => navigate({ view: 'day', date });

  const summaryText = [
    summary.classes && plural(summary.classes, 'class', 'classes'),
    summary.exams && plural(summary.exams, 'exam', 'exams'),
    summary.meetings && plural(summary.meetings, 'meeting', 'meetings'),
    summary.events && plural(summary.events, 'event', 'events'),
    summary.holidayDays && plural(summary.holidayDays, 'holiday day', 'holiday days'),
    summary.cancelled && `${summary.cancelled} cancelled`,
  ].filter(Boolean).join(' · ');

  const clearFilters = () => setFilters({ ...DEFAULT_FILTERS, types: [...SCHEDULE_TYPES] });
  const emptyMessage = (
    <div className="space-y-3">
      <CalendarOff className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
      {filterCount > 0 && entries.length > 0 ? (
        <>
          <p className="text-sm font-semibold">Nothing in this {STEP_LABELS[shownView]} matches your filters</p>
          <Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>
        </>
      ) : (
        <>
          <p className="text-sm font-semibold">Nothing is scheduled for this {STEP_LABELS[shownView]}</p>
          {addHref && <Button size="sm" render={<Link to={addHref} />} nativeButton={false}><Plus /> Add schedule item</Button>}
        </>
      )}
    </div>
  );

  const filterPanel = (
    <FilterPanel entries={entries} filters={filters} onChange={setFilters} counts={counts} canFocus={canFocus} />
  );

  const selectedDay = days.find((day) => isSameLocalDate(day.date, cursor)) || stripDays.find((day) => isSameLocalDate(day.date, cursor));

  let body: ReactNode;
  if (error) {
    body = <div className="p-4"><LoadError message={error} onRetry={onRetry || (() => window.location.reload())} /></div>;
  } else if (loading) {
    body = <CalendarSkeleton />;
  } else if (shownView === 'month') {
    body = narrow ? (
      <>
        <CompactMonth days={days} cursor={cursor} selected={cursor} onSelect={(date) => navigate({ date })} />
        <div className="border-t border-border">
          <div className="flex flex-wrap items-center gap-x-3 bg-muted/40 px-4 py-2">
            <h3 className="text-sm font-semibold">{formatOccurrenceDate(cursor)}</h3>
            <MonCalendarDay date={cursor} />
          </div>
          {selectedDay && <DayAgenda day={selectedDay} describe={(occurrence) => describe(occurrence, true)} onOpen={open} />}
        </div>
      </>
    ) : (
      <CalendarMonth days={days} cursor={cursor} onOpen={open} onPickDay={pickDay} />
    );
  } else if (shownView === 'list') {
    body = (
      <AgendaList
        days={days}
        describe={(occurrence) => describe(occurrence, true)}
        onOpen={open}
        onPickDay={pickDay}
        emptyMessage={total === 0 ? emptyMessage : undefined}
      />
    );
  } else if (narrow) {
    body = (
      <>
        <WeekStrip days={stripDays} selected={cursor} onSelect={(date) => navigate({ date })} />
        <div className="border-b border-border px-4 py-1"><MonCalendarDay date={cursor} /></div>
        {selectedDay && (
          <DayAgenda
            day={selectedDay}
            describe={(occurrence) => describe(occurrence, true)}
            onOpen={open}
            empty={<div className="py-8 text-center">{emptyMessage}</div>}
          />
        )}
      </>
    );
  } else {
    body = (
      <CalendarTimeGrid
        days={days}
        mode={shownView === 'day' ? 'day' : 'week'}
        describe={describe}
        onOpen={open}
        onPickDay={pickDay}
        emptyMessage={total === 0 ? emptyMessage : undefined}
      />
    );
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="hidden overflow-hidden rounded-sm border border-border bg-card xl:block print:hidden" aria-label="Calendar filters">
        <MiniMonth cursor={cursor} range={range} visible={visible} all={entries} onPick={(date) => navigate({ date })} />
        <div className="border-t border-border">{filterPanel}</div>
      </aside>

      <section className="timetable-print-area min-w-0 overflow-hidden rounded-sm border border-border bg-card print:overflow-visible print:border-0" aria-label="School calendar">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-3 py-2.5 print:hidden">
          <Button variant="outline" size="sm" onClick={() => navigate({ date: startOfDay(new Date()) })} disabled={atToday}>Today</Button>
          <div className="flex items-center">
            <Button variant="ghost" size="icon-sm" aria-label={`Previous ${STEP_LABELS[shownView]}`} onClick={() => navigate({ date: shiftCursor(shownView, cursor, -1) })}><ChevronLeft /></Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Next ${STEP_LABELS[shownView]}`} onClick={() => navigate({ date: shiftCursor(shownView, cursor, 1) })}><ChevronRight /></Button>
          </div>
          <div className="min-w-0 flex-1 basis-40">
            <h2 className="truncate text-base font-semibold tabular-nums" aria-live="polite">{title}</h2>
            {!loading && !error && <p className="truncate text-xs text-muted-foreground tabular-nums">{summaryText || 'Nothing scheduled'}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="xl:hidden" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal /> Filters{filterCount > 0 && <span className="rounded-sm bg-primary px-1.5 text-[11px] text-primary-foreground tabular-nums">{filterCount}</span>}
            </Button>
            <div className="inline-flex rounded-sm border border-border bg-muted/50 p-0.5" role="group" aria-label="Calendar view">
              {(Object.keys(VIEW_LABELS) as CalendarView[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={shownView === option}
                  onClick={() => navigate({ view: option })}
                  className={cn(
                    'h-7 rounded-[0.2rem] px-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                    option === 'week' && 'hidden lg:block',
                    shownView === option ? 'bg-card text-foreground ring-1 ring-border' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {VIEW_LABELS[option]}
                </button>
              ))}
            </div>
          </div>
        </div>
        {body}
      </section>

      <PrintableTimetable days={days} view={shownView} title={title} printTitle={printTitle} summary={summaryText} loading={loading} error={error} />

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side={narrow ? 'bottom' : 'right'} className="max-h-[88dvh] gap-0 rounded-t-lg p-0 sm:rounded-none">
          <SheetHeader className="border-b border-border px-4 py-3">
            <SheetTitle>Filters</SheetTitle>
          </SheetHeader>
          {filterPanel}
        </SheetContent>
      </Sheet>

      <Popover open={Boolean(liveOccurrence)} onOpenChange={(next) => { if (!next) close(); }}>
        <PopoverContent
          anchor={selected?.anchor}
          side={narrow ? 'bottom' : 'right'}
          align="start"
          sideOffset={6}
          collisionPadding={12}
          finalFocus={anchorRef}
          aria-labelledby="calendar-item-title"
          className="w-[min(24rem,calc(100vw-1.5rem))] max-h-[min(36rem,var(--available-height))] overflow-y-auto rounded-sm p-0"
        >
          {liveOccurrence && (
            <OccurrenceDetails occurrence={liveOccurrence} onClose={close} actions={renderActions?.(liveOccurrence, close)} />
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

function OccurrenceDetails({ occurrence, onClose, actions }: { occurrence: Occurrence; onClose: () => void; actions?: ReactNode }) {
  const { entry, date, closedBy } = occurrence;
  const meta = metaFor(entry);
  const Icon = meta.icon;
  const type = scheduleTypeOf(entry);
  const cancelled = entry.status === 'CANCELLED';
  const note = occurrenceNote(occurrence);
  const time = type === 'HOLIDAY' ? 'All day' : `${entry.startTime}–${entry.endTime}`;
  const scope = type === 'HOLIDAY' ? (entry.classId ? `Class holiday for ${entry.className || 'one class'}` : 'Whole-school holiday') : meta.label;
  const teacher = entry.teacherName;
  const rows: Array<[string, string]> = [
    ['Class', entry.className || ''],
    ['Subject', type === 'CLASS' || type === 'EXAM' ? entry.subjectName || '' : ''],
    ['Teacher', teacher || ''],
    ['Cover', entry.substituteTeacherName || ''],
    ['Room', type === 'HOLIDAY' ? '' : entry.room || 'No room set'],
    ['Term', [entry.academicYear, entry.term].filter(Boolean).join(' · ')],
    ['Notes', entry.notes && entry.notes.trim() !== timetableEntryTitle(entry) ? entry.notes : ''],
    ['Reason', cancelled ? entry.cancellationReason || 'No reason recorded' : ''],
  ];
  return (
    <div>
      <div className="flex items-start gap-3 px-4 pb-3 pt-4">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-sm border text-foreground', occurrenceTone(occurrence))} aria-hidden="true">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">{scope}{note ? ` · ${note}` : ''}</p>
          <h3 id="calendar-item-title" className={cn('break-words text-base font-semibold leading-6', (cancelled || closedBy) && 'line-through decoration-1')}>
            {timetableEntryTitle(entry)}
          </h3>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close details" onClick={onClose} className="-mr-1 -mt-1"><X /></Button>
      </div>
      <div className="space-y-3 px-4 pb-4">
        <div className="text-sm">
          <p className="font-medium tabular-nums">{formatOccurrenceDate(date)} · {time}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{describeRepeat(entry)}</p>
        </div>
        {closedBy && (
          <p className="flex gap-2 rounded-sm border border-academic-coral/60 bg-academic-coral/10 px-3 py-2 text-sm">
            <CalendarOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>No class on this day because of {timetableEntryTitle(closedBy)}.</span>
          </p>
        )}
        <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t border-border pt-3 text-sm">
          {rows.filter(([, value]) => value).map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {actions}
    </div>
  );
}

function CalendarSkeleton() {
  const heights = [['h-20', 'h-14'], ['h-14', 'h-24'], ['h-20', 'h-10'], ['h-24', 'h-14'], ['h-16', 'h-20'], ['h-10'], []];
  return (
    <div className="p-3" aria-busy="true" aria-label="Loading calendar">
      <div className="grid grid-cols-7 gap-2">
        {heights.map((column, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-7 rounded-sm" />
            {column.map((height, row) => <Skeleton key={row} className={cn('rounded-sm', height)} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

