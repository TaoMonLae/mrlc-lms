import { useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRequest } from '../../hooks/useRequest';
import { LoadError } from '../../components/ui/load-error';
import { exportReportToCsv } from '../../lib/exportReport';
import { displayDeadline, useSchoolToday } from '../../lib/workDeadlines';
import type { attendanceSummary } from '@/shared/schoolReports';

const statuses = {
  PRESENT: 'Present',
  LATE: 'Late',
  ABSENT: 'Absent',
  EXCUSED: 'Excused',
};

type Attendance = {
  records: { id: string; date: string; status: keyof typeof statuses; subject: string; time: string; remarks: string }[];
  summary: ReturnType<typeof attendanceSummary>;
};

function shiftMonth(month: string, offset: number) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

function monthLabel(month: string) {
  return new Date(month + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export default function StudentAttendance() {
  const currentMonth = useSchoolToday().slice(0, 7);
  const [selection, setSelection] = useState('');
  const [mode, setMode] = useState('daily');
  const month = selection || currentMonth;
  const { data, error, retry } = useRequest<Attendance>('/api/student/attendance?month=' + month + '&mode=' + mode);
  const { records, summary } = data ?? {};
  const sessions = mode === 'sessions';
  const months = Array.from({ length: 12 }, (_, index) => shiftMonth(currentMonth, -index));
  if (!months.includes(month)) months.push(month);
  const subjectLabel = sessions ? 'Subject' : 'Class';
  const exportRecords = () => {
    if (!records?.length) return;
    exportReportToCsv('attendance-' + mode + '-' + month, {
      columns: ['Date', ...(sessions ? ['Start time'] : []), subjectLabel, 'Status', 'Remarks'],
      rows: records.map(row => [row.date, ...(sessions ? [row.time] : []), row.subject, statuses[row.status], row.remarks]),
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">My Attendance</h1>
        <Button variant="outline" onClick={exportRecords} disabled={!records?.length}><Download aria-hidden />Export CSV</Button>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setSelection(shiftMonth(month, -1))}>
            <ChevronLeft aria-hidden />
          </Button>
          <select aria-label="Attendance month" value={month} onChange={event => setSelection(event.target.value)}
            className="h-11 min-w-0 rounded-sm border border-input bg-card px-2 font-semibold focus-visible:ring-2 focus-visible:ring-ring">
            {months.map(value => <option key={value} value={value}>{monthLabel(value)}</option>)}
          </select>
          <Button variant="outline" size="icon" aria-label="Next month" disabled={month >= currentMonth} onClick={() => setSelection(shiftMonth(month, 1))}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {month !== currentMonth && <Button variant="ghost" onClick={() => setSelection('')}>This month</Button>}
          <select aria-label="Attendance type" value={mode} onChange={event => setMode(event.target.value)}
            className="h-11 rounded-sm border border-input bg-card px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring">
            <option value="daily">Daily attendance</option>
            <option value="sessions">Class sessions</option>
          </select>
        </div>
      </div>
      {error || (data !== undefined && (!summary || !Array.isArray(records))) ? (
        <LoadError message="Could not load attendance. Check your connection and try again." onRetry={retry} />
      ) : !data ? <p role="status">Loading attendance…</p> : !records.length ? (
        <p role="status" className="rounded-lg border border-border bg-card p-5">
          No {sessions ? 'class sessions' : 'daily attendance records'} for {monthLabel(month)}.
        </p>
      ) : <>
        <section className="rounded-lg border border-border bg-card" aria-label="Attendance summary">
          <dl className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-5 sm:p-5">
            {[
              ['Attendance rate', summary.percentage + '%'], ['Present', summary.present], ['Late', summary.late],
              ['Absent', summary.absent], ['Excused', summary.excused],
            ].map(([label, value]) => (
              <div key={label} className="first:col-span-2 sm:first:col-span-1">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-5">
            Present or late for {summary.present + summary.late} of {summary.total} {sessions ? 'sessions' : 'days'} recorded.
          </p>
        </section>
        <section aria-label="Attendance history" className="rounded-lg border border-border bg-card text-sm">
          <div aria-hidden className="hidden grid-cols-[10rem_1fr_7rem_1.5fr] gap-4 border-b border-border px-5 py-3 font-medium text-muted-foreground md:grid">
            <span>Date</span><span>{subjectLabel}</span><span>Status</span><span>Remarks</span>
          </div>
          <ul className="divide-y divide-border">
            {records.map(row => (
              <li key={row.id} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 p-4 wrap-anywhere md:grid-cols-[10rem_1fr_7rem_1.5fr] md:px-5">
                <p className="font-medium tabular-nums">{displayDeadline(row.date)}{row.time && ' · ' + row.time}</p>
                <p className="col-start-1 md:col-start-auto">{row.subject}</p>
                <p className={'col-start-2 row-start-1 font-semibold md:col-auto md:row-auto ' +
                  (row.status === 'ABSENT' ? 'text-destructive' : row.status === 'PRESENT' ? 'text-success' : '')}>{statuses[row.status]}</p>
                <p className="col-span-2 whitespace-pre-wrap text-muted-foreground md:col-auto">{row.remarks || <span className="hidden md:inline">—</span>}</p>
              </li>
            ))}
          </ul>
        </section>
      </>}
      <section className="space-y-1 text-sm text-muted-foreground">
        <h2 className="font-semibold text-foreground">Attendance policy</h2>
        <p>Maintenance of 75% attendance is mandatory to appear for end-of-year examinations. If you have been absent due to medical reasons, please submit your medical certificate to the school office within 3 days.</p>
      </section>
    </div>
  );
}
