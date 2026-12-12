import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { isSameLocalDate, type ScheduleType, type TimetableEntry } from '@/src/lib/timetable';
import {
  activeFilterCount, buildDays, DEFAULT_FILTERS, filterOptions, monthGrid, SCHEDULE_TYPES,
  type CalendarFilters, type StatusFilter,
} from '@/src/lib/calendarModel';
import { TYPE_META } from './calendarMeta';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function MiniMonth({
  cursor, range, visible, all, onPick,
}: {
  cursor: Date;
  range: Date[];
  visible: TimetableEntry[];
  all: TimetableEntry[];
  onPick: (date: Date) => void;
}) {
  const [shown, setShown] = useState(() => new Date(cursor.getFullYear(), cursor.getMonth(), 1));
  useEffect(() => {
    setShown(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
  }, [cursor]);
  const days = useMemo(() => buildDays(visible, all, monthGrid(shown)), [visible, all, shown]);
  const today = new Date();
  const first = range[0];
  const last = range[range.length - 1];
  const inRange = (date: Date) => range.length < 28 && date >= first && date <= last;
  const move = (step: number) => setShown((current) => new Date(current.getFullYear(), current.getMonth() + step, 1));

  return (
    <div className="px-3 pb-3 pt-2">
      <div className="flex items-center justify-between">
        <p className="pl-1 text-sm font-semibold" aria-live="polite">{shown.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</p>
        <div className="flex">
          <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => move(1)}><ChevronRight /></Button>
        </div>
      </div>
      <div className="mt-1 grid grid-cols-7 text-center text-[11px] font-medium text-muted-foreground" aria-hidden="true">
        {WEEKDAYS.map((weekday, index) => <span key={index} className="py-1">{weekday}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {days.map((day) => {
          const outside = day.date.getMonth() !== shown.getMonth();
          const isToday = isSameLocalDate(day.date, today);
          const selected = isSameLocalDate(day.date, cursor);
          const busy = day.items.some((occurrence) => occurrence.entry.status !== 'CANCELLED' && !occurrence.closedBy)
            || day.holidays.some((holiday) => holiday.entry.status !== 'CANCELLED');
          return (
            <button
              key={day.key}
              type="button"
              onClick={() => onPick(day.date)}
              aria-current={selected ? 'date' : undefined}
              aria-label={day.date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              className={cn(
                'relative mx-auto grid size-8 place-items-center rounded-sm text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                inRange(day.date) && !selected && 'bg-accent text-accent-foreground',
                selected ? 'bg-primary font-semibold text-primary-foreground' : 'hover:bg-muted',
                !selected && isToday && 'font-semibold text-primary ring-1 ring-inset ring-primary/50',
                !selected && !isToday && outside && 'text-muted-foreground/70',
              )}
            >
              {day.date.getDate()}
              {busy && <span className={cn('absolute bottom-1 size-1 rounded-full', selected ? 'bg-primary-foreground' : 'bg-muted-foreground')} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

export function FilterPanel({
  entries, filters, onChange, counts, canFocus,
}: {
  entries: TimetableEntry[];
  filters: CalendarFilters;
  onChange: (filters: CalendarFilters) => void;
  counts: Record<ScheduleType, number>;
  canFocus: boolean;
}) {
  const options = useMemo(() => filterOptions(entries), [entries]);
  const toggleType = (type: ScheduleType, checked: boolean) => {
    const types = checked ? SCHEDULE_TYPES.filter((item) => item === type || filters.types.includes(item)) : filters.types.filter((item) => item !== type);
    onChange({ ...filters, types });
  };
  const active = activeFilterCount(filters);

  return (
    <div className="space-y-5 px-4 py-4">
      <fieldset className="space-y-1">
        <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Show</legend>
        {SCHEDULE_TYPES.map((type) => {
          const meta = TYPE_META[type];
          const checked = filters.types.includes(type);
          return (
            <label key={type} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-sm px-1 text-sm hover:bg-muted/60">
              <Checkbox checked={checked} onCheckedChange={(value) => toggleType(type, value === true)} />
              <span className={cn('size-2.5 shrink-0 rounded-[2px]', meta.swatch)} aria-hidden="true" />
              <span className="flex-1">{meta.plural}</span>
              <span className="text-xs tabular-nums text-muted-foreground">{counts[type]}</span>
            </label>
          );
        })}
      </fieldset>

      {canFocus && (
        <FilterField label="Focus on">
          <Select value={filters.focus || 'all'} onValueChange={(value) => onChange({ ...filters, focus: value === 'all' ? '' : String(value) })}>
            <SelectTrigger className="w-full" aria-label="Focus on"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Whole school</SelectItem>
              {options.classes.length > 0 && <><SelectSeparator /><SelectGroup><SelectLabel>Classes</SelectLabel>{options.classes.map((option) => <SelectItem key={option.value} value={`class:${option.value}`}>{option.label}</SelectItem>)}</SelectGroup></>}
              {options.teachers.length > 0 && <><SelectSeparator /><SelectGroup><SelectLabel>Teachers</SelectLabel>{options.teachers.map((option) => <SelectItem key={option.value} value={`teacher:${option.value}`}>{option.label}</SelectItem>)}</SelectGroup></>}
              {options.rooms.length > 0 && <><SelectSeparator /><SelectGroup><SelectLabel>Rooms</SelectLabel>{options.rooms.map((room) => <SelectItem key={room} value={`room:${room}`}>{room}</SelectItem>)}</SelectGroup></>}
            </SelectContent>
          </Select>
        </FilterField>
      )}

      <FilterField label="Status">
        <Select value={filters.status} onValueChange={(value) => onChange({ ...filters, status: value as StatusFilter })}>
          <SelectTrigger className="w-full" aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Running and cancelled</SelectItem>
            <SelectItem value="running">Running only</SelectItem>
            <SelectItem value="cancelled">Cancelled only</SelectItem>
          </SelectContent>
        </Select>
      </FilterField>

      {(options.years.length > 0 || options.terms.length > 0) && (
        <div className="grid grid-cols-2 gap-3">
          <FilterField label="Year">
            <Select value={filters.academicYear || 'all'} onValueChange={(value) => onChange({ ...filters, academicYear: value === 'all' ? '' : String(value) })}>
              <SelectTrigger className="w-full" aria-label="Academic year"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                {options.years.map((year) => <SelectItem key={year} value={year}>{year}</SelectItem>)}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label="Term">
            <Select value={filters.term || 'all'} onValueChange={(value) => onChange({ ...filters, term: value === 'all' ? '' : String(value) })}>
              <SelectTrigger className="w-full" aria-label="Term"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                {options.terms.map((term) => <SelectItem key={term} value={term}>{term}</SelectItem>)}
              </SelectContent>
            </Select>
          </FilterField>
        </div>
      )}

      {active > 0 && (
        <Button variant="outline" size="sm" className="w-full" onClick={() => onChange({ ...DEFAULT_FILTERS, types: [...DEFAULT_FILTERS.types] })}>
          Clear {active === 1 ? 'filter' : `${active} filters`}
        </Button>
      )}
    </div>
  );
}
