import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ChartColumn, Check, Search } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { attendanceRosterSummary, belowAttendanceThreshold } from '@/shared/schoolReports';
import { ReportPage, type ReportView } from './ReportPage';
import { classFilter, monthFilter, sessionClassFilter, subjectFilter, type Filters } from './ReportFilters';

type Row = {
  studentId: string;
  canViewStudent?: boolean;
  className: string;
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  rate: number;
};

type DailyRow = Row & { name: string; code: string };
type SessionRow = Row & { studentName: string; studentCode: string; subjectName: string };
interface AttendanceData {
  rows: (DailyRow | SessionRow)[];
  subjectStats?: {
    subjectName: string;
    totalStudents: number;
    totalSessions: number;
    totalRecords: number;
    avgRate: number;
  }[];
}

function buildReport(data: AttendanceData, session: boolean, search: string, below: boolean): ReportView {
  const labels: Record<string, string> = {};
  if (search) labels.Student = search;
  if (below) labels.Rate = 'Below 80%';
  const query = search.toLowerCase().normalize();
  const rows = data.rows
    .map((row) => ('name' in row ? { ...row, studentName: row.name, studentCode: row.code } : row))
    .filter(
      (row) =>
        (!below || belowAttendanceThreshold(row)) &&
        (!query ||
          [row.studentName, row.studentCode].some((value) => value?.toLowerCase().normalize().includes(query))),
    );
  const unit = session ? 'sessions' : 'days';
  if (!rows.length)
    return {
      sections: [],
      empty: data.rows.length
        ? 'No students match these filters. Clear the search or change the rate filter.'
        : session
          ? 'No session attendance records. Try another month, class or subject.'
          : 'No daily attendance records. Try another month or class.',
    };
  const { totalRecords, overallRate, perfectCount, atRiskCount } = attendanceRosterSummary(rows);
  const sections: ReportView['sections'] = [
    {
      heading: session ? 'Attendance by student and subject' : 'Daily attendance',
      rowDetails: rows.map((row) =>
        [session && 'subjectName' in row && row.subjectName, row.rate + '%'].filter(Boolean).join(' · '),
      ),
      rowLinks: rows.map((row) =>
        row.studentId && row.canViewStudent !== false
          ? '/students/' + encodeURIComponent(row.studentId)
          : undefined,
      ),
      columns: [
        'Student',
        session ? 'Code' : 'ID',
        'Class',
        ...(session ? ['Subject'] : []),
        session ? 'Sessions' : 'Days',
        'Present',
        'Absent',
        'Late',
        'Excused',
        'Rate (%)',
      ],
      numericFrom: session ? 4 : 3,
      rows: rows.map((row) => [
        row.studentName,
        row.studentCode,
        row.className,
        ...(session && 'subjectName' in row ? [row.subjectName] : []),
        row.total,
        row.present,
        row.absent,
        row.late,
        row.excused,
        row.rate,
      ]),
    },
  ];
  if (data.subjectStats && !search && !below)
    sections.push({
      heading: 'Subject summary',
      columns: ['Subject', 'Students', 'Sessions', 'Records', 'Rate (%)'],
      numericFrom: 1,
      rows: data.subjectStats.map((row) => [
        row.subjectName,
        row.totalStudents,
        row.totalSessions,
        row.totalRecords,
        row.avgRate,
      ]),
    });
  return {
    labels,
    summary: [
      { label: 'Attendance rate', value: overallRate + '%' },
      { label: 'Records', value: totalRecords.toLocaleString() },
      {
        label: 'Perfect attendance',
        value: String(perfectCount),
      },
      { label: 'Below 80%', value: String(atRiskCount) },
    ],
    sections,
    note: `Present and late ${unit} count toward attendance. Each row counts once per student${session ? ', class and subject' : ' and class'}.`,
  };
}

export default function AttendanceReport({ session = false }: { session?: boolean }) {
  const [search, setSearch] = useState('');
  const [below, setBelow] = useState(false);
  const filters: Filters | undefined = useLocation().state?.attendanceFilters;
  const query = search.trim();
  return (
    <ReportPage
      title={session ? 'Session Attendance Report' : 'Daily Attendance Report'}
      endpoint={session ? 'session-attendance' : 'attendance'}
      filters={[monthFilter('attendance'), ...(session ? [sessionClassFilter, subjectFilter] : [classFilter])]}
      initialFilters={filters}
      instant={session}
      csv
      related={(active) => (
        <Link
          to={session ? '/analytics/attendance?mode=session' : '/analytics/attendance'}
          state={{ attendanceFilters: active }}
          className={buttonVariants({ variant: 'ghost', className: '-mr-3 text-primary' })}
        >
          <ChartColumn /> View analytics
        </Link>
      )}
      refine={
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <label className="relative block min-w-0 flex-1 basis-44 sm:max-w-xs">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Find student by name or ID"
              placeholder="Student name or ID"
              type="search"
              className="h-11 bg-card pl-9 sm:h-10"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <Button
            variant="outline"
            aria-pressed={below}
            className="max-sm:h-11 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
            onClick={() => setBelow(!below)}
          >
            {below && <Check aria-hidden="true" />} Below 80%
          </Button>
          {(query || below) && (
            <Button
              variant="ghost"
              className="max-sm:h-11"
              onClick={() => {
                setSearch('');
                setBelow(false);
              }}
            >
              Clear
            </Button>
          )}
          {session && (query || below) && (
            <p className="basis-full text-sm text-muted-foreground">
              Only matching rows are included. Clear filters to see the subject summary.
            </p>
          )}
        </div>
      }
      build={(data: AttendanceData) => buildReport(data, session, query, below)}
    />
  );
}
