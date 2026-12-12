import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Ban, BookOpen, CalendarDays, ChevronLeft, ChevronRight, Edit, Filter, MapPin,
  Plus, Printer, RefreshCw, RotateCcw, Trash2, User,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { usePermissions } from '@/src/lib/permissions';
import { qs } from '../../lib/api';
import {
  TIMETABLE_DAYS, addCalendarDays, formatTimetableDay, formatTimetableRange,
  closureForDay, isClosedClass, isHolidayEntry, isSameLocalDate, layoutTimetableDay, mondayOfWeek, occursOn,
  timetableEntryTitle, toMinutes, type TimetableEntry,
} from '../../lib/timetable';

export type { DayOfWeek, TimetableEntry } from '../../lib/timetable';

const PX_PER_MINUTE = 1.05;

function scheduleTypeLabel(entry: TimetableEntry) {
  return (entry.scheduleType || 'CLASS').replaceAll('_', ' ');
}

function eventTone(entry: TimetableEntry, closed = false) {
  if (closed) return 'border-border bg-muted/50 text-muted-foreground';
  if (entry.status === 'CANCELLED') return 'border-academic-coral bg-academic-coral/10 text-foreground';
  if (entry.status === 'SUBSTITUTED') return 'border-academic-gold bg-academic-gold/14 text-foreground';
  return 'border-academic-teal bg-card text-foreground';
}

function currentTimeTop(minHour: number, maxHour: number) {
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < minHour * 60 || minutes > maxHour * 60) return null;
  return (minutes - minHour * 60) * PX_PER_MINUTE;
}

export default function TimetablePage() {
  const [viewType, setViewType] = useState<'class' | 'teacher' | 'room'>('class');
  const [selectedIdentifier, setSelectedIdentifier] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [scheduleType, setScheduleType] = useState('all');
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [weekStart, setWeekStart] = useState(() => mondayOfWeek(new Date()));
  const [deleteTarget, setDeleteTarget] = useState<TimetableEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<{ entry: TimetableEntry; date: Date; closedBy: TimetableEntry | null } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [working, setWorking] = useState(false);
  const { isAdmin, hasPermission, isTeacher, isStudent } = usePermissions();

  const canManage = isAdmin || hasPermission('manage_timetable');
  const weekDates = useMemo(
    () => TIMETABLE_DAYS.map((_, index) => addCalendarDays(weekStart, index)),
    [weekStart],
  );
  const isCurrentWeek = isSameLocalDate(weekStart, mondayOfWeek(new Date()));

  const loadTimetable = async () => {
    setLoading(true);
    try {
      const token = sessionStorage.getItem('auth_token');
      const response = await fetch(`/api/timetable${qs({ academicYear, term, status, scheduleType })}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Failed to fetch timetable');
      const data: TimetableEntry[] = await response.json();
      setTimetable(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching timetable:', error);
      toast.error('Failed to load timetable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTimetable();
    // Filters are deliberately applied with the Apply button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const identifierOptions = useMemo(() => {
    const options = new Map<string, string>();
    timetable.forEach((entry) => {
      if (viewType === 'teacher') {
        if (entry.teacherId) {
          options.set(entry.teacherId, entry.teacherName || options.get(entry.teacherId) || 'Unnamed teacher');
        }
        if (entry.substituteTeacherId) {
          options.set(
            entry.substituteTeacherId,
            entry.substituteTeacherName || options.get(entry.substituteTeacherId) || 'Unnamed teacher',
          );
        }
      } else if (viewType === 'room' && entry.room) {
        options.set(entry.room, entry.room);
      } else if (viewType === 'class' && entry.classId) {
        options.set(entry.classId, entry.className || options.get(entry.classId) || 'Unnamed class');
      }
    });
    return Array.from(options, ([value, label]) => ({ value, label }))
      .sort((first, second) => first.label.localeCompare(second.label));
  }, [timetable, viewType]);

  useEffect(() => {
    if (selectedIdentifier && !identifierOptions.some((option) => option.value === selectedIdentifier)) {
      setSelectedIdentifier('');
    }
  }, [identifierOptions, selectedIdentifier]);

  const filteredTimetable = useMemo(() => {
    if (isTeacher || isStudent || !selectedIdentifier) return timetable;
    return timetable.filter((entry) => {
      if (!entry.classId && (entry.scheduleType === 'HOLIDAY' || entry.scheduleType === 'SPECIAL_EVENT')) return true;
      if (viewType === 'teacher') return entry.teacherId === selectedIdentifier || entry.substituteTeacherId === selectedIdentifier;
      if (viewType === 'room') return entry.room === selectedIdentifier;
      return entry.classId === selectedIdentifier;
    });
  }, [isStudent, isTeacher, selectedIdentifier, timetable, viewType]);

  const weekEntries = useMemo(
    () => TIMETABLE_DAYS.map((day, index) => filteredTimetable.filter(
      (entry) => occursOn(entry, weekDates[index]),
    )),
    [filteredTimetable, weekDates],
  );
  const closedIds = useMemo(() => new Set(weekEntries.flatMap((entries, index) => entries
    .filter((entry) => isClosedClass(entry, timetable, weekDates[index]))
    .map((entry) => `${entry.id}:${index}`))), [timetable, weekDates, weekEntries]);
  const isClosedOn = (entry: TimetableEntry, index: number) => closedIds.has(`${entry.id}:${index}`);

  const dayHolidays = useMemo(() => weekEntries.map((entries) => entries.filter(isHolidayEntry)), [weekEntries]);
  const gridEntries = useMemo(() => weekEntries.map((entries) => entries.filter((entry) => !isHolidayEntry(entry))), [weekEntries]);
  const allVisible = weekEntries.flat();
  const allTimed = gridEntries.flat();
  const minHour = allTimed.length
    ? Math.max(0, Math.floor(Math.min(...allTimed.map((entry) => toMinutes(entry.startTime))) / 60))
    : 8;
  const maxHour = allTimed.length
    ? Math.min(24, Math.ceil(Math.max(...allTimed.map((entry) => toMinutes(entry.endTime))) / 60))
    : 16;
  const gridHeight = Math.max(1, maxHour - minHour) * 60 * PX_PER_MINUTE;
  const hours = Array.from({ length: Math.max(1, maxHour - minHour) + 1 }, (_, index) => minHour + index);
  const nowTop = currentTimeTop(minHour, maxHour);
  const activeCount = weekEntries.reduce((sum, entries, index) => sum + entries.filter((entry) => entry.status !== 'CANCELLED' && !isHolidayEntry(entry) && !isClosedOn(entry, index)).length, 0);
  const exceptionCount = allVisible.filter(
    (entry) => entry.status !== 'ACTIVE' || (entry.scheduleType && entry.scheduleType !== 'CLASS'),
  ).length;
  const classCount = new Set(allVisible.map((entry) => entry.classId).filter(Boolean)).size;
  const staffCount = new Set(allVisible.flatMap((entry) => [entry.teacherId, entry.substituteTeacherId]).filter(Boolean)).size;

  const deleteEntry = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = sessionStorage.getItem('auth_token');
      const response = await fetch(`/api/timetable/${deleteTarget.id}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'The item could not be deleted. Try again.');
      }
      setTimetable((current) => current.filter((entry) => entry.id !== deleteTarget.id));
      setDeleteTarget(null);
      setSelected(null);
      toast.success(`${timetableEntryTitle(deleteTarget)} deleted`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The item could not be deleted.');
    } finally {
      setDeleting(false);
    }
  };

  const openItem = (entry: TimetableEntry, date: Date) => {
    setCancelling(false);
    setCancelReason('');
    setSelected({ entry, date, closedBy: isClosedClass(entry, timetable, date) ? closureForDay(timetable, date, entry.classId) : null });
  };

  const changeStatus = async (entry: TimetableEntry, nextStatus: 'CANCELLED' | 'ACTIVE', reason = '') => {
    setWorking(true);
    try {
      const token = sessionStorage.getItem('auth_token');
      const response = nextStatus === 'CANCELLED'
        ? await fetch(`/api/timetable/${entry.id}/cancel`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ reason: reason.trim() || undefined }),
        })
        : await fetch(`/api/timetable/${entry.id}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ status: entry.substituteTeacherId ? 'SUBSTITUTED' : 'ACTIVE', cancellationReason: null }),
        });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const details = Array.isArray(body.conflicts) ? ` ${body.conflicts.map((conflict: { message: string }) => conflict.message).join('; ')}` : '';
        throw new Error(`${body.error || 'The change could not be saved.'}${details}`);
      }
      const updated: TimetableEntry = { ...entry, ...body };
      const hidden = status !== 'all' && updated.status !== status && !(status === 'ACTIVE' && updated.status === 'SUBSTITUTED');
      setTimetable((current) => hidden ? current.filter((item) => item.id !== entry.id) : current.map((item) => item.id === entry.id ? updated : item));
      setSelected(hidden ? null : (current) => current && { ...current, entry: updated });
      setCancelling(false);
      setCancelReason('');
      if (nextStatus === 'CANCELLED') {
        toast.success(`${timetableEntryTitle(entry)} cancelled`, {
          description: hidden ? 'It is hidden while the Status filter shows active items.' : undefined,
          action: { label: 'Undo', onClick: () => void changeStatus(updated, 'ACTIVE') },
        });
      } else {
        toast.success(`${timetableEntryTitle(entry)} restored`);
        if (hidden) void loadTimetable();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The change could not be saved.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-12 print:max-w-none print:bg-white">
      <header className="flex flex-col gap-5 border-b border-foreground pb-5 lg:flex-row lg:items-end lg:justify-between print:hidden">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-academic-teal">Academics / Weekly field plan</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.035em] sm:text-3xl">Timetable control desk</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Read teaching load, room use, substitutions, and school exceptions on one ruled weekly canvas.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" className="rounded-none border-foreground" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print evidence
          </Button>
          {canManage && (
            <Button className="rounded-none" render={<Link to="/timetable/new" />} nativeButton={false}>
              <Plus className="h-4 w-4" /> Add schedule item
            </Button>
          )}
        </div>
      </header>

      <div className="hidden print:block">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">MRLC / Weekly timetable evidence</p>
        <h1 className="mt-1 text-xl font-semibold">{formatTimetableRange(weekDates[0], weekDates[6])}</h1>
        <p className="mt-1 text-xs text-muted-foreground">{academicYear || 'All academic years'} · {term || 'All terms'}</p>
      </div>

      <section className="border border-foreground bg-card print:hidden" aria-label="Timetable controls">
        {!isTeacher && !isStudent && (
          <div className="grid border-b border-foreground sm:grid-cols-[180px_1fr]">
            <div className="flex items-center border-b border-foreground bg-academic-navy-deep px-4 py-3 text-white sm:border-b-0 sm:border-r">
              <p className="font-mono text-[11px] uppercase tracking-[0.13em] text-[#6dd4cb]">Arrange the week by</p>
            </div>
            <div className="grid grid-cols-3">
              {(['class', 'teacher', 'room'] as const).map((mode) => (
                <button
                  key={mode} type="button" aria-pressed={viewType === mode}
                  onClick={() => { setViewType(mode); setSelectedIdentifier(''); }}
                  className={`min-h-11 border-r border-border px-3 text-left text-xs font-semibold uppercase tracking-[0.08em] transition-colors last:border-r-0 ${viewType === mode ? 'bg-academic-gold text-academic-navy-deep' : 'bg-card text-muted-foreground hover:bg-muted/45 hover:text-foreground'}`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-px bg-border lg:grid-cols-[minmax(180px,1.15fr)_minmax(150px,.8fr)_minmax(130px,.7fr)_minmax(160px,.9fr)_minmax(170px,1fr)_auto]">
          {!isTeacher && !isStudent ? (
            <FilterSelect label={`${viewType} focus`} value={selectedIdentifier || 'all'} onValueChange={(value) => setSelectedIdentifier(value === 'all' ? '' : value)} options={identifierOptions} allLabel={`All ${viewType}s`} />
          ) : <div className="hidden bg-card lg:block" />}
          <FilterInput label="Academic year" value={academicYear} onChange={setAcademicYear} placeholder="2026-2027" />
          <FilterInput label="Term" value={term} onChange={setTerm} placeholder="Term 1" />
          <FilterSelect label="Status" value={status} onValueChange={setStatus} allLabel="All statuses" options={[
            { value: 'ACTIVE', label: 'Active' }, { value: 'SUBSTITUTED', label: 'Substituted' }, { value: 'CANCELLED', label: 'Cancelled' },
          ]} />
          <FilterSelect label="Schedule type" value={scheduleType} onValueChange={setScheduleType} allLabel="All types" options={[
            { value: 'CLASS', label: 'Class periods' }, { value: 'EXAM', label: 'Exams' },
            { value: 'MEETING', label: 'Meetings' }, { value: 'HOLIDAY', label: 'Holidays' },
            { value: 'SPECIAL_EVENT', label: 'Special events' },
          ]} />
          <div className="flex items-end bg-card p-3">
            <Button className="w-full rounded-none" onClick={() => void loadTimetable()} disabled={loading}>
              {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Filter className="h-4 w-4" />} Apply records
            </Button>
          </div>
        </div>
      </section>

      <section className="grid border border-foreground bg-card sm:grid-cols-2 xl:grid-cols-4" aria-label="Week summary">
        <WeekMeasure label="Published sessions" value={String(activeCount)} note="Active in this date window" />
        <WeekMeasure label="Classes in view" value={String(classCount)} note={`Grouped by ${viewType}`} />
        <WeekMeasure label="Teaching staff" value={String(staffCount)} note="Primary and substitute" />
        <WeekMeasure label="Exceptions" value={String(exceptionCount)} note="Events, exams, substitutions, or cancellations" attention={exceptionCount > 0} />
      </section>

      <section className="timetable-print-area border border-foreground bg-card">
        <header className="grid border-b border-foreground lg:grid-cols-[1fr_auto]">
          <div className="flex min-w-0 items-center gap-2 px-3 py-3 sm:px-4">
            <Button variant="ghost" size="icon-sm" aria-label="Previous week" onClick={() => setWeekStart(addCalendarDays(weekStart, -7))} className="print:hidden"><ChevronLeft /></Button>
            <div className="min-w-0 flex-1 text-center lg:text-left">
              <p className="truncate font-mono text-sm font-semibold tabular-nums">{formatTimetableRange(weekDates[0], weekDates[6])}</p>
              <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">Monday start · local school time</p>
            </div>
            <Button variant="ghost" size="icon-sm" aria-label="Next week" onClick={() => setWeekStart(addCalendarDays(weekStart, 7))} className="print:hidden lg:hidden"><ChevronRight /></Button>
          </div>
          <div className="hidden items-center border-l border-foreground lg:flex print:hidden">
            {!isCurrentWeek && <Button variant="ghost" className="h-full rounded-none border-r border-foreground px-4" onClick={() => setWeekStart(mondayOfWeek(new Date()))}>Current week</Button>}
            <Button variant="ghost" size="icon" aria-label="Next week" onClick={() => setWeekStart(addCalendarDays(weekStart, 7))}><ChevronRight /></Button>
          </div>
        </header>

        <div className="hidden overflow-x-auto lg:block print:block" tabIndex={0} role="region" aria-label="Weekly timetable grid">
          <div className="min-w-[1120px] print:min-w-0">
            <div className="grid grid-cols-[70px_repeat(7,minmax(0,1fr))] border-b border-foreground bg-muted/35">
              <div className="flex items-end border-r border-foreground px-3 py-3 font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">Time</div>
              {TIMETABLE_DAYS.map((day, index) => {
                const isToday = isSameLocalDate(weekDates[index], new Date());
                return (
                  <div key={day} className={`border-r border-border px-3 py-3 last:border-r-0 ${isToday ? 'bg-academic-gold/22' : ''}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{day.slice(0, 3)}</span>
                      <span className={`font-mono text-sm font-semibold tabular-nums ${isToday ? 'text-academic-gold-foreground' : ''}`}>{formatTimetableDay(weekDates[index])}</span>
                    </div>
                    <p className="mt-2 text-[11px] text-muted-foreground">{gridEntries[index].length} item{gridEntries[index].length === 1 ? '' : 's'}</p>
                    {dayHolidays[index].map((holiday) => <HolidayBanner key={holiday.id} entry={holiday} onOpen={() => openItem(holiday, weekDates[index])} />)}
                  </div>
                );
              })}
            </div>

            {loading ? (
              <div className="grid min-h-96 place-items-center"><div className="text-center"><RefreshCw className="mx-auto h-5 w-5 animate-spin text-academic-teal" /><p className="mt-3 font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">Reading timetable ledger</p></div></div>
            ) : allVisible.length === 0 ? <EmptyWeek canManage={canManage} /> : (
              <div className="grid grid-cols-[70px_repeat(7,minmax(0,1fr))]">
                <div className="relative border-r border-foreground" style={{ height: gridHeight }}>
                  {hours.map((hour, position) => <div key={hour} className={`absolute right-3 font-mono text-[11px] tabular-nums text-muted-foreground ${position === 0 ? 'translate-y-1' : position === hours.length - 1 ? '-translate-y-full' : '-translate-y-1/2'}`} style={{ top: (hour - minHour) * 60 * PX_PER_MINUTE }}>{String(hour).padStart(2, '0')}:00</div>)}
                </div>
                {TIMETABLE_DAYS.map((day, index) => {
                  const isToday = isSameLocalDate(weekDates[index], new Date());
                  return (
                    <div key={day} className={`relative border-r border-border last:border-r-0 ${dayHolidays[index].some((holiday) => holiday.status !== 'CANCELLED') ? 'bg-muted/45' : isToday ? 'bg-academic-gold/[0.045]' : ''}`} style={{ height: gridHeight }}>
                      {hours.slice(1).map((hour) => <div key={hour} className="pointer-events-none absolute inset-x-0 border-t border-border/65" style={{ top: (hour - minHour) * 60 * PX_PER_MINUTE }} />)}
                      {isToday && nowTop !== null && <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: nowTop }} aria-hidden="true"><span className="h-2 w-2 -translate-x-1/2 bg-academic-coral" /><span className="h-px flex-1 bg-academic-coral" /></div>}
                      {layoutTimetableDay(gridEntries[index]).map(({ entry, lane, lanes }) => {
                        const top = (toMinutes(entry.startTime) - minHour * 60) * PX_PER_MINUTE;
                        const height = Math.max(38, (toMinutes(entry.endTime) - toMinutes(entry.startTime)) * PX_PER_MINUTE - 2);
                        const width = 100 / lanes;
                        return <div key={entry.id} className="absolute px-0.5 py-px" style={{ top, height, left: `${lane * width}%`, width: `${width}%` }}><ScheduleBlock entry={entry} viewType={viewType} compact={height < 72} closed={isClosedOn(entry, index)} onOpen={() => openItem(entry, weekDates[index])} /></div>;
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="lg:hidden print:hidden">
          {loading ? <div className="px-5 py-12 text-center text-sm text-muted-foreground">Reading timetable ledger…</div> : allVisible.length === 0 ? <EmptyWeek canManage={canManage} /> : TIMETABLE_DAYS.map((day, index) => {
            const entries = [...gridEntries[index]].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
            if (!entries.length && !dayHolidays[index].length) return null;
            const isToday = isSameLocalDate(weekDates[index], new Date());
            return (
              <section key={day} className="border-b border-foreground last:border-b-0">
                <header className={`flex items-center justify-between px-4 py-3 ${isToday ? 'bg-academic-gold/22' : 'bg-muted/35'}`}>
                  <div><p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{day}</p><p className="mt-0.5 text-sm font-semibold">{formatTimetableDay(weekDates[index])}</p></div>
                  <span className="font-mono text-xs text-muted-foreground">{entries.length} scheduled</span>
                </header>
                {dayHolidays[index].length > 0 && <div className="border-b border-border px-4 py-2">{dayHolidays[index].map((holiday) => <HolidayBanner key={holiday.id} entry={holiday} onOpen={() => openItem(holiday, weekDates[index])} />)}</div>}
                <div className="divide-y divide-border">{entries.map((entry) => <ScheduleBlock key={entry.id} entry={entry} viewType={viewType} mobile closed={isClosedOn(entry, index)} onOpen={() => openItem(entry, weekDates[index])} />)}</div>
              </section>
            );
          })}
        </div>
      </section>

      <div className="grid border border-foreground bg-card text-xs sm:grid-cols-2 xl:grid-cols-4 print:hidden">
        <LegendItem marker="border-academic-teal" label="Published teaching or school item" />
        <LegendItem marker="border-academic-gold" label="Substitute or changed assignment" />
        <LegendItem marker="border-academic-coral" label="Cancelled — requires attention" />
        <LegendItem marker="border-border" label="No class — school holiday" />
      </div>

      <Dialog open={Boolean(selected) && !deleteTarget} onOpenChange={(open) => { if (!open && !working) setSelected(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-none border-foreground sm:max-w-lg" showCloseButton={!working}>
          {selected && (() => {
            const { entry, date, closedBy } = selected;
            const recurring = !entry.eventDate;
            const isCancelled = entry.status === 'CANCELLED';
            return <>
              <DialogHeader>
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-academic-teal">{isHolidayEntry(entry) ? (entry.classId ? 'Class holiday' : 'School holiday') : scheduleTypeLabel(entry)}{isCancelled ? ' · cancelled' : entry.status === 'SUBSTITUTED' ? ' · substituted' : ''}</p>
                <DialogTitle className={isCancelled ? 'line-through decoration-1' : ''}>{timetableEntryTitle(entry)}</DialogTitle>
                <DialogDescription>{describeWhen(entry)}</DialogDescription>
              </DialogHeader>
              {closedBy && <p className="border-l-[3px] border-academic-coral bg-academic-coral/10 px-3 py-2 text-sm">No class on {date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}: {timetableEntryTitle(closedBy)}.</p>}
              <dl className="divide-y divide-border border-y border-border">
                {entry.className && <DetailRow label="Class" value={entry.className} />}
                {entry.subjectName && <DetailRow label="Subject" value={entry.subjectName} />}
                {(entry.teacherName || entry.teacherId) && <DetailRow label="Teacher" value={entry.teacherName || 'Unnamed teacher'} />}
                {entry.substituteTeacherName && <DetailRow label="Substitute" value={entry.substituteTeacherName} />}
                {!isHolidayEntry(entry) && <DetailRow label="Room" value={entry.room || 'No room'} />}
                {entry.notes && entry.notes.trim() !== timetableEntryTitle(entry) && <DetailRow label="Notes" value={entry.notes} />}
                {isCancelled && <DetailRow label="Reason" value={entry.cancellationReason || 'No reason recorded'} />}
              </dl>
              {canManage && cancelling && <div className="space-y-2">
                <label htmlFor="timetable-cancel-reason" className="text-sm font-medium">Reason for cancelling (optional)</label>
                <Textarea id="timetable-cancel-reason" value={cancelReason} maxLength={300} onChange={(event) => setCancelReason(event.target.value)} placeholder="e.g. Teacher at a training day" disabled={working} />
                <p className="text-xs text-muted-foreground">The item stays on the timetable, crossed out, so you can restore it later.</p>
              </div>}
              {canManage && recurring && <p className="text-xs leading-5 text-muted-foreground">This is a repeating item. Edits, cancelling and deleting change every week in the series. To stop it for one day only, add a one-time school holiday or class holiday for that date.</p>}
              {canManage && <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
                {cancelling ? <>
                  <Button variant="outline" className="rounded-none" disabled={working} onClick={() => setCancelling(false)}>Back</Button>
                  <Button variant="destructive" className="rounded-none" disabled={working} onClick={() => void changeStatus(entry, 'CANCELLED', cancelReason)}><Ban className="h-4 w-4" />{working ? 'Cancelling…' : 'Cancel this item'}</Button>
                </> : <>
                  <Button variant="ghost" className="rounded-none text-academic-coral hover:text-academic-coral" disabled={working} onClick={() => setDeleteTarget(entry)}><Trash2 className="h-4 w-4" />Delete</Button>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    {isCancelled
                      ? <Button variant="outline" className="rounded-none" disabled={working} onClick={() => void changeStatus(entry, 'ACTIVE')}><RotateCcw className="h-4 w-4" />{working ? 'Restoring…' : 'Restore'}</Button>
                      : <Button variant="outline" className="rounded-none" disabled={working} onClick={() => setCancelling(true)}><Ban className="h-4 w-4" />Cancel item</Button>}
                    <Button className="rounded-none" render={<Link to={`/timetable/${entry.id}/edit`} />} nativeButton={false}><Edit className="h-4 w-4" />Edit</Button>
                  </div>
                </>}
              </DialogFooter>}
            </>;
          })()}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && !deleting && setDeleteTarget(null)}>
        <DialogContent className="rounded-none border-foreground" showCloseButton={!deleting}>
          <DialogHeader>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-academic-coral">Permanent timetable change</p>
            <DialogTitle>Delete this schedule item?</DialogTitle>
            <DialogDescription>{deleteTarget ? `${timetableEntryTitle(deleteTarget)} · ${describeWhen(deleteTarget)}` : ''}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{deleteTarget && !deleteTarget.eventDate ? 'This removes every week of this repeating item. ' : ''}Attendance already taken stays in the records. To keep it visible but not running, cancel it instead.</p>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" className="rounded-none" disabled={deleting} />}>Keep item</DialogClose>
            <Button variant="destructive" className="rounded-none" onClick={() => void deleteEntry()} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete item'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FilterInput({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="block bg-card p-3"><span className="font-mono text-[11px] uppercase tracking-[0.11em] text-muted-foreground">{label}</span><Input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="mt-1 h-8 rounded-none border-0 border-b border-input bg-transparent px-0 shadow-none focus-visible:border-academic-teal focus-visible:ring-0" /></label>;
}

function FilterSelect({ label, value, onValueChange, options, allLabel }: { label: string; value: string; onValueChange: (value: string) => void; options: { value: string; label: string }[]; allLabel: string }) {
  return <div className="bg-card p-3"><p className="font-mono text-[11px] uppercase tracking-[0.11em] text-muted-foreground">{label}</p><Select value={value} onValueChange={onValueChange}><SelectTrigger className="mt-1 h-8 w-full rounded-none border-0 border-b border-input px-0 shadow-none focus-visible:ring-0"><SelectValue /></SelectTrigger><SelectContent className="rounded-none"><SelectItem value="all">{allLabel}</SelectItem>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>;
}

function WeekMeasure({ label, value, note, attention = false }: { label: string; value: string; note: string; attention?: boolean }) {
  return <div className="border-b border-border px-4 py-4 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0"><p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{label}</p><p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${attention ? 'text-academic-coral' : 'text-foreground'}`}>{value}</p><p className="mt-1 text-[11px] text-muted-foreground">{note}</p></div>;
}

function EmptyWeek({ canManage }: { canManage: boolean }) {
  return <div className="grid min-h-80 place-items-center px-6 py-12 text-center"><div className="max-w-sm"><CalendarDays className="mx-auto h-7 w-7 text-academic-teal" /><h2 className="mt-4 text-lg font-semibold">The weekly field is clear</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">No records match this date window and filter set. Change the focus or publish a schedule item.</p>{canManage && <Button className="mt-5 rounded-none" render={<Link to="/timetable/new" />} nativeButton={false}><Plus className="h-4 w-4" /> Add first item</Button>}</div></div>;
}

function ScheduleBlock({ entry, viewType, onOpen, mobile = false, compact = false, closed = false }: { entry: TimetableEntry; viewType: 'class' | 'teacher' | 'room'; onOpen: () => void; mobile?: boolean; compact?: boolean; closed?: boolean }) {
  const counterpart = viewType === 'teacher' ? entry.className || 'No class' : entry.teacherName || 'Unassigned';
  const DetailIcon = viewType === 'teacher' ? BookOpen : User;
  const cancelled = entry.status === 'CANCELLED' || closed;
  const typeLabel = closed ? 'Holiday · no class' : scheduleTypeLabel(entry);
  const opener = <button type="button" onClick={onOpen} className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring" aria-label={`Open ${timetableEntryTitle(entry)}, ${entry.startTime} to ${entry.endTime}`} />;

  if (mobile) {
    return <article className={`relative grid grid-cols-[74px_minmax(0,1fr)] border-l-4 px-4 py-4 transition-colors hover:bg-accent/45 ${eventTone(entry, closed)}`}>{opener}<div><p className="font-mono text-xs font-semibold tabular-nums">{entry.startTime}</p><p className="mt-1 font-mono text-[11px] text-muted-foreground">{entry.endTime}</p></div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[11px] uppercase tracking-[0.1em] text-academic-teal">{typeLabel}</span>{!closed && entry.status && entry.status !== 'ACTIVE' && <span className={cancelled ? 'text-academic-coral' : 'text-academic-gold-foreground'}>· {entry.status}</span>}</div><h3 className={`mt-1 truncate text-sm font-semibold ${cancelled ? 'line-through opacity-70' : ''}`}>{timetableEntryTitle(entry)}</h3><p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{entry.room || 'No room'}</span><span className="inline-flex items-center gap-1"><DetailIcon className="h-3.5 w-3.5" />{counterpart}</span></p></div></article>;
  }

  return <article className={`group relative h-full overflow-hidden border-l-[3px] border-y border-r px-2 py-1.5 transition-colors hover:bg-accent/45 ${eventTone(entry, closed)}`}>{opener}<p className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] tabular-nums text-muted-foreground">{entry.startTime}–{entry.endTime}</p><h3 className={`truncate font-semibold leading-tight ${compact ? 'mt-0.5 text-[11px]' : 'mt-1 text-xs'} ${cancelled ? 'line-through opacity-65' : ''}`}>{timetableEntryTitle(entry)}</h3>{!compact && <div className="mt-1.5 space-y-1 text-[11px] leading-tight text-muted-foreground"><p className="flex items-center gap-1 truncate"><MapPin className="h-3 w-3 shrink-0" />{entry.room || 'No room'}</p><p className="flex items-center gap-1 truncate"><DetailIcon className="h-3 w-3 shrink-0" />{counterpart}</p><p className="truncate font-mono text-[11px] uppercase tracking-[0.08em] text-academic-teal">{typeLabel}{!closed && entry.status && entry.status !== 'ACTIVE' ? ` · ${entry.status}` : ''}</p></div>}</article>;
}

function HolidayBanner({ entry, onOpen }: { entry: TimetableEntry; onOpen: () => void }) {
  const cancelled = entry.status === 'CANCELLED';
  return <button type="button" onClick={onOpen} className="mt-2 block w-full border-l-[3px] border-academic-coral bg-academic-coral/10 px-2 py-1 text-left text-foreground hover:bg-academic-coral/16 focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Open ${timetableEntryTitle(entry)}`}><span className="block font-mono text-[10px] uppercase tracking-[0.1em]">{cancelled ? 'Holiday cancelled' : entry.classId ? `Holiday · ${entry.className || 'one class'}` : 'School holiday'}</span><span className={`block truncate text-xs font-semibold ${cancelled ? 'line-through opacity-65' : ''}`}>{timetableEntryTitle(entry)}</span></button>;
}

function formatEntryDate(value: string | null | undefined) {
  if (!value) return '';
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function describeWhen(entry: TimetableEntry) {
  const time = isHolidayEntry(entry) ? 'All day' : `${entry.startTime}–${entry.endTime}`;
  if (entry.eventDate) return `${formatEntryDate(entry.eventDate)} · ${time}`;
  const repeat = entry.recurrence === 'BIWEEKLY' ? `Every other ${entry.dayOfWeek}` : `Every ${entry.dayOfWeek}`;
  const from = formatEntryDate(entry.effectiveFrom);
  const until = formatEntryDate(entry.effectiveUntil);
  const window = from && until ? ` · ${from} to ${until}` : from ? ` · from ${from}` : until ? ` · until ${until}` : '';
  return `${repeat} · ${time}${window}`;
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 py-2.5 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words font-medium">{value}</dd></div>;
}

function LegendItem({ marker, label }: { marker: string; label: string }) {
  return <div className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0"><span className={`h-5 w-3 border-l-4 ${marker}`} aria-hidden="true" /><span className="text-muted-foreground">{label}</span></div>;
}
