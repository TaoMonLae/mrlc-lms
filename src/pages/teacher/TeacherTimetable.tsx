import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ClipboardCheck, Download, Edit, Plus, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { SchoolCalendar } from '@/src/components/timetable/SchoolCalendar';
import { metaFor } from '@/src/components/timetable/calendarMeta';
import { apiGet } from '../../lib/api';
import {
  addCalendarDays, csvCell, isSameLocalDate, timetableEntryTitle, toMinutes, type DayOfWeek, type TimetableEntry,
} from '../../lib/timetable';
import {
  buildDays, isRunning, scheduleTypeOf, startOfDay, type DayBucket, type Occurrence,
} from '../../lib/calendarModel';

const API_DAY: Record<string, DayOfWeek> = {
  MONDAY: 'Monday', TUESDAY: 'Tuesday', WEDNESDAY: 'Wednesday',
  THURSDAY: 'Thursday', FRIDAY: 'Friday', SATURDAY: 'Saturday', SUNDAY: 'Sunday',
};

function normalizeEntry(entry: TimetableEntry): TimetableEntry {
  return { ...entry, dayOfWeek: API_DAY[String(entry.dayOfWeek).toUpperCase()] || entry.dayOfWeek };
}

function nextSession(schedule: TimetableEntry[]) {
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const days = buildDays(schedule, schedule, Array.from({ length: 21 }, (_, index) => addCalendarDays(startOfDay(now), index)));
  for (const day of days) {
    const candidate = day.items.find((occurrence) => isRunning(occurrence)
      && ['CLASS', 'EXAM', 'MEETING'].includes(scheduleTypeOf(occurrence.entry))
      && (!isSameLocalDate(day.date, now) || toMinutes(occurrence.entry.endTime) > nowMinutes));
    if (candidate) return candidate;
  }
  return null;
}

export default function TeacherTimetable() {
  const [schedule, setSchedule] = useState<TimetableEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [visibleDays, setVisibleDays] = useState<DayBucket[]>([]);

  const load = useCallback(() => {
    let active = true;
    setLoading(true);
    apiGet<TimetableEntry[]>('/api/timetable')
      .then((rows) => {
        if (!active) return;
        setSchedule((rows || []).map(normalizeEntry));
        setError('');
      })
      .catch(() => {
        if (!active) return;
        setSchedule([]);
        setError('Your teaching schedule could not be loaded. Check your connection and try again.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => load(), [load]);

  const upcoming = useMemo(() => (loading ? null : nextSession(schedule)), [loading, schedule]);
  const exportable = visibleDays.flatMap((day) => day.items.map((occurrence) => ({ day, occurrence })));

  const exportCsv = () => {
    const header = ['Date', 'Day', 'Start', 'End', 'Session', 'Class', 'Room', 'Status'].map(csvCell).join(',');
    const rows = exportable.map(({ day, occurrence }) => {
      const { entry } = occurrence;
      const status = occurrence.closedBy ? 'HOLIDAY' : entry.status || 'ACTIVE';
      return [
        csvCell(day.key), csvCell(day.date.toLocaleDateString('en-GB', { weekday: 'long' })),
        csvCell(entry.startTime), csvCell(entry.endTime), csvCell(timetableEntryTitle(entry)),
        csvCell(entry.className), csvCell(entry.room), csvCell(status),
      ].join(',');
    });
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `teaching-schedule-${visibleDays[0]?.key || 'export'}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success('Visible dates exported');
  };

  const actions = (occurrence: Occurrence) => {
    const type = scheduleTypeOf(occurrence.entry);
    const canEdit = Boolean(occurrence.entry.teacherId) && ['CLASS', 'EXAM', 'MEETING'].includes(type);
    const canTakeRoll = type === 'CLASS' && isRunning(occurrence) && isSameLocalDate(occurrence.date, new Date());
    if (!canEdit && !canTakeRoll) return null;
    return (
      <div className="flex flex-wrap gap-2 border-t border-border bg-muted/30 px-4 py-3">
        {canTakeRoll && <Button size="sm" render={<Link to="/teacher/attendance" />} nativeButton={false}><ClipboardCheck /> Take attendance</Button>}
        {canEdit && (
          <Button variant={canTakeRoll ? 'outline' : 'default'} size="sm" render={<Link to={`/timetable/${occurrence.entry.id}/edit`} />} nativeButton={false}>
            <Edit /> Edit
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="teaching-workspace mx-auto max-w-[1600px] space-y-4 pb-12 print:max-w-none">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">Teaching timetable</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your classes, exams and meetings, with school holidays and events.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.print()}><Printer /> Print</Button>
          <Button variant="outline" onClick={exportCsv} disabled={!exportable.length}><Download /> Export CSV</Button>
          <Button render={<Link to="/timetable/new" />} nativeButton={false}><Plus /> Schedule session</Button>
        </div>
      </header>

      {upcoming && <NextSession occurrence={upcoming} />}

      <SchoolCalendar
        entries={schedule}
        loading={loading}
        error={error}
        onRetry={load}
        addHref="/timetable/new"
        printTitle="Teaching timetable"
        renderActions={actions}
        onDaysChange={setVisibleDays}
      />
    </div>
  );
}

function NextSession({ occurrence }: { occurrence: Occurrence }) {
  const { entry, date } = occurrence;
  const Icon = metaFor(entry).icon;
  const today = isSameLocalDate(date, new Date());
  const when = today ? 'Today' : date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
  return (
    <section aria-label="Next session" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sm border border-border bg-card px-4 py-3 print:hidden">
      <span className="grid size-9 shrink-0 place-items-center rounded-sm bg-accent text-accent-foreground" aria-hidden="true"><Icon className="size-4" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted-foreground">Next session</p>
        <p className="truncate text-sm font-semibold">
          {timetableEntryTitle(entry)}
          <span className="font-normal text-muted-foreground"> · {when}, {entry.startTime}–{entry.endTime}{entry.room ? ` · ${entry.room}` : ''}{entry.className ? ` · ${entry.className}` : ''}</span>
        </p>
      </div>
      {today && scheduleTypeOf(entry) === 'CLASS' && (
        <Button variant="outline" size="sm" render={<Link to="/teacher/attendance" />} nativeButton={false}>Take attendance</Button>
      )}
    </section>
  );
}
