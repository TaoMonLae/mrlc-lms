import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  Banknote,
  BookOpenCheck,
  CalendarCheck,
  ChartColumn,
  ChevronRight,
  Clock3,
  Download,
  GraduationCap,
  Landmark,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SCHOOL_TIME_ZONE } from '@/shared/schoolTime';
import { useApiList } from '../../hooks/useApiList';
import { usePermissions } from '../../lib/permissions';
import { apiGet } from '../../lib/api';

interface ReportSummary {
  students: number;
  classes: number;
  exams: number;
  attendanceRate: number | null;
  feeCollectionRate: number | null;
}

type Report = {
  title: string;
  path: string;
  detail: string;
  icon: LucideIcon;
  metric?: string;
};

function count(value: number | undefined, label: string) {
  if (value == null) return;
  return `${value.toLocaleString()} ${label}${value === 1 ? '' : label === 'class' ? 'es' : 's'}`;
}

export default function ReportsDashboard() {
  const { isTeacher, isAdmin } = usePermissions();
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    apiGet<ReportSummary>('/api/reports/summary', { signal: controller.signal, timeoutMs: 15000 })
      .then((data) => {
        if (!controller.signal.aborted) setSummary(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [revision]);

  const academic: Report[] = [
    {
      title: 'Daily attendance',
      icon: CalendarCheck,
      path: '/reports/attendance',
      detail: 'Days present, late, absent and excused by student.',
      metric:
        summary?.attendanceRate != null
          ? `${summary.attendanceRate}% today`
          : summary
            ? 'No records today'
            : undefined,
    },
    {
      title: 'Session attendance',
      icon: Clock3,
      path: '/attendance/session-reports',
      detail: 'Attendance by lesson, class and subject.',
    },
    {
      title: 'Exam results',
      icon: GraduationCap,
      path: '/reports/exams',
      detail: 'Compare student averages across subjects.',
      metric: count(summary?.exams, 'exam'),
    },
    {
      title: 'Class performance',
      icon: ChartColumn,
      path: '/reports/classes',
      detail: 'Compare results across classes.',
      metric: count(summary?.classes, 'class'),
    },
    {
      title: 'Student profiles',
      icon: Users,
      path: '/reports/students',
      detail: 'Class rosters with student and guardian contact details.',
      metric: count(summary?.students, 'student'),
    },
  ];
  const operations: Report[] = [
    {
      title: 'Monthly summary',
      icon: BookOpenCheck,
      path: '/reports/monthly-summary',
      detail: 'Enrollment, attendance, fees and student support cases.',
    },
    {
      title: 'Fee payments',
      icon: Banknote,
      path: '/reports/fees',
      detail: 'Amounts due, payments and balances by student.',
      metric: summary?.feeCollectionRate != null ? `${summary.feeCollectionRate}% collected overall` : undefined,
    },
    {
      title: 'Monthly income & expenses',
      icon: Landmark,
      path: '/financial/reports/monthly',
      detail: 'Compare income and paid expenses month by month.',
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <header>
        <h1 className="text-2xl font-bold text-foreground">{isTeacher ? 'Reports' : 'Reports & Export'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isTeacher
            ? 'Review, print or export records for your assigned classes.'
            : 'Open a report to review the records, adjust filters, print or export.'}
        </p>
      </header>
      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm"
        >
          Summary figures are unavailable. You can still open reports.
          <Button size="sm" variant="outline" onClick={() => setRevision((v) => v + 1)}>
            Retry summary
          </Button>
        </div>
      ) : (
        !summary && (
          <span role="status" className="sr-only">
            Loading summary figures
          </span>
        )
      )}
      <ReportGroup title={isTeacher ? 'My classes' : 'Students and learning'} reports={academic} />
      {isAdmin && <ReportGroup title="School operations" reports={operations} />}
      {isTeacher && <ReportHistory />}
    </div>
  );
}

function ReportGroup({ title, reports }: { title: string; reports: Report[] }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
        {reports.map(({ title, path, detail, metric, icon: Icon }) => (
          <li key={path}>
            <Link
              to={path}
              className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:gap-4 sm:px-5"
            >
              <Icon className="size-5 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden />
              <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div>
                  <h3 className="text-base font-semibold text-primary">{title}</h3>
                  <p className="text-sm text-muted-foreground">{detail}</p>
                </div>
                {metric && <span className="shrink-0 text-sm font-medium tabular-nums">{metric}</span>}
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Generation = { id: string; reportName: string; status: string; fileUrl?: string; createdAt: string };

function ReportHistory() {
  const [open, setOpen] = useState(false);
  return (
    <section className="border-t border-border pt-3">
      <h2>
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-between gap-3 text-left font-semibold hover:text-primary focus-visible:outline-ring"
          aria-controls="report-history"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Saved report history <ChevronRight aria-hidden className={`size-4 ${open ? 'rotate-90' : ''}`} />
        </button>
      </h2>
      <div id="report-history" hidden={!open}>
        {open && <RecentReports />}
      </div>
    </section>
  );
}

function RecentReports() {
  const { data, loading, error, reload } = useApiList<Generation>('/api/reports/generations');
  if (loading)
    return (
      <p role="status" className="py-4 text-sm text-muted-foreground">
        Loading report history…
      </p>
    );
  if (error)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        Could not load report history.{' '}
        <Button variant="outline" size="sm" onClick={reload}>
          Retry history
        </Button>
      </div>
    );
  if (!data.length)
    return (
      <p className="py-3 text-sm text-muted-foreground">
        No saved reports yet. Files you export directly are saved on your device.
      </p>
    );
  return (
    <ul className="divide-y divide-border">
      {data.map((report) => (
        <li key={report.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
          <div className="min-w-0">
            <h3 className="font-semibold wrap-anywhere">{report.reportName}</h3>
            <p className="text-muted-foreground">
              {new Date(report.createdAt).toLocaleDateString('en-GB', {
                dateStyle: 'medium',
                timeZone: SCHOOL_TIME_ZONE,
              })}{' '}
              · <span className="capitalize">{report.status.toLowerCase().replaceAll('_', ' ')}</span>
            </p>
          </div>
          {report.status === 'COMPLETED' &&
            report.fileUrl &&
            /^(?:\/(?![\/\\])|https:\/\/)/i.test(report.fileUrl) && (
              <Button
                variant="outline"
                size="sm"
                render={<a href={report.fileUrl} download target="_blank" rel="noopener noreferrer" />}
                nativeButton={false}
              >
                <Download /> Download
              </Button>
            )}
        </li>
      ))}
    </ul>
  );
}
