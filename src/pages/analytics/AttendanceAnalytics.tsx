import { useState, useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { ArrowRight, FileSpreadsheet, RotateCw, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { isDateOnlyKey, schoolDateKey } from '@/shared/schoolTime';
import { feeMonthLabel, feeMonthRange } from '@/shared/feePeriods';
import type { AttendanceAnalyticsData } from '@/shared/schoolReports';
import { qs } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';
import {
  classFilter,
  FilterField,
  useRequest,
  type Filters,
  sessionClassFilter,
  subjectFilter,
} from '../reports/ReportFilters';
import { attendanceSections, AttendanceBreakdown, AttendanceTrend, formatPeriod } from './AttendanceBreakdown';

function monthDates(month: string) {
  const range = feeMonthRange(month)!;
  return {
    startDate: month + '-01',
    endDate: new Date(range.endExclusive.getTime() - 1).toISOString().slice(0, 10),
  };
}

function attendanceSummary({ overall }: AttendanceAnalyticsData) {
  return [
    { label: 'Attendance rate', value: overall.rate + '%' },
    { label: 'Students', value: overall.uniqueStudents.toLocaleString() },
    { label: 'Records', value: overall.totalRecords.toLocaleString() },
    { label: 'Present', value: overall.present.toLocaleString() },
    { label: 'Late', value: overall.late.toLocaleString() },
    { label: 'Absent', value: overall.absent.toLocaleString() },
    { label: 'Excused', value: overall.excused.toLocaleString() },
  ];
}

export default function AttendanceAnalytics() {
  const [params, setParams] = useSearchParams();
  const initial: Filters | undefined = useLocation().state?.attendanceFilters;
  const mode = params.get('mode') === 'session' ? 'session' : 'daily';
  const session = mode === 'session';
  const { isAdmin, isTeacher } = usePermissions();
  const today = schoolDateKey();
  const thisMonth = { startDate: today.slice(0, 7) + '-01', endDate: today };
  const lastMonth = monthDates(new Date(Date.parse(thisMonth.startDate) - 1).toISOString().slice(0, 7));
  const allClasses = { value: 'all', label: isTeacher ? 'All my classes' : 'All Classes' };
  const allSubjects = subjectFilter.options[0];
  const [draft, setDraft] = useState(() => ({
    ...(initial?.month && feeMonthRange(initial.month.value) ? monthDates(initial.month.value) : thisMonth),
    classId: initial?.classId ?? allClasses,
    subjectId: initial?.subjectId ?? allSubjects,
  }));
  const [active, setActive] = useState(draft);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersButton = useRef<HTMLButtonElement>(null);
  const [downloading, setDownloading] = useState(false);
  const changed =
    draft.classId.value !== active.classId.value ||
    draft.subjectId.value !== active.subjectId.value ||
    draft.startDate !== active.startDate ||
    draft.endDate !== active.endDate;
  const invalid =
    !isDateOnlyKey(draft.startDate) || !isDateOnlyKey(draft.endDate)
      ? 'Choose a start and end date.'
      : draft.startDate > draft.endDate
        ? 'The end date must be on or after the start date.'
        : null;
  const { startDate, endDate, classId, subjectId } = active;
  const path =
    '/api/analytics/attendance' +
    qs({ mode, startDate, endDate, classId: classId.value, subjectId: session ? subjectId.value : undefined });
  const { data, error, retry } = useRequest<AttendanceAnalyticsData>(path);
  const scope = [classId.label, session && subjectId.label, formatPeriod(startDate, endDate)]
    .filter(Boolean)
    .join(' · ');
  const summary = data ? attendanceSummary(data) : [];
  const sections = data ? attendanceSections(data, isAdmin) : [];
  const month = endDate.slice(0, 7);

  function apply(next: typeof draft) {
    setDraft(next);
    setActive(next);
    if (filtersOpen) {
      setFiltersOpen(false);
      filtersButton.current?.focus();
    }
  }

  function changeMode(next: string) {
    if (next === mode) return;
    setParams({ mode: next }, { replace: true, state: null });
    apply({ ...active, classId: allClasses, subjectId: allSubjects });
  }

  async function download() {
    if (!data?.overall.totalRecords || downloading || changed) return;
    setDownloading(true);
    try {
      const { exportReportToExcel } = await import('../../lib/exportReport');
      await exportReportToExcel({
        title: session ? 'Session attendance' : 'Daily attendance',
        filename: ['attendance', mode, startDate, endDate].join('-'),
        subtitle: scope,
        summary,
        sections,
      });
    } catch {
      toast.error('Could not download attendance. Try again.');
    } finally {
      setDownloading(false);
    }
  }

  const presets = (
    <div className="-mx-2 flex">
      <Button
        type="button"
        variant="ghost"
        className="px-2 max-sm:h-11"
        onClick={() => apply({ ...draft, ...lastMonth })}
      >
        Last month
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="px-2 max-sm:h-11"
        onClick={() => apply({ ...draft, ...thisMonth })}
      >
        This month
      </Button>
    </div>
  );
  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-5 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Attendance analytics</h1>
        <Button
          variant="outline"
          className="max-sm:h-11 max-sm:px-2.5"
          aria-label={downloading ? 'Preparing Excel' : 'Download Excel'}
          onClick={download}
          disabled={changed || !data?.overall.totalRecords || downloading}
        >
          <FileSpreadsheet />
          <span>
            <span className="hidden sm:inline">{downloading ? 'Preparing ' : 'Download '}</span>Excel
          </span>
        </Button>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border">
        <div role="group" aria-label="Attendance type" className="flex gap-2 sm:gap-5">
          {['daily', 'session'].map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={mode === value}
              onClick={() => changeMode(value)}
              className="min-h-11 border-b-2 border-transparent px-1 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:text-primary"
            >
              {value === 'daily' ? 'Daily roll call' : 'Class sessions'}
            </button>
          ))}
        </div>
        <div className="hidden sm:block">{presets}</div>
        <Button
          ref={filtersButton}
          className="h-11 px-2 sm:hidden"
          variant="ghost"
          aria-controls="attendance-filters"
          aria-expanded={filtersOpen}
          onClick={() => {
            if (filtersOpen) setDraft(active);
            setFiltersOpen(!filtersOpen);
          }}
        >
          <SlidersHorizontal /> Filters
        </Button>
      </div>
      <form
        id="attendance-filters"
        className={filtersOpen ? 'space-y-3' : 'hidden space-y-3 sm:block'}
        onSubmit={(event) => {
          event.preventDefault();
          if (invalid) return;
          if (!changed) retry();
          apply(draft);
        }}
      >
        <div className="sm:hidden">{presets}</div>
        <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
          <div className={session ? 'min-w-0' : 'col-span-full min-w-0'}>
            <FilterField
              filter={{ ...(session ? sessionClassFilter : classFilter), options: [allClasses] }}
              selected={draft.classId}
              onChange={(classId) => setDraft({ ...draft, classId })}
            />
          </div>
          {session && (
            <FilterField
              filter={subjectFilter}
              selected={draft.subjectId}
              onChange={(subjectId) => setDraft({ ...draft, subjectId })}
            />
          )}
          {(['startDate', 'endDate'] as const).map((key) => (
            <label key={key} className="min-w-0 text-sm font-medium sm:w-40">
              {key === 'startDate' ? 'Start date' : 'End date'}
              <Input
                type="date"
                required
                aria-invalid={!!invalid}
                aria-describedby={invalid ? 'date-error' : undefined}
                className="mt-1.5 h-11 w-full min-w-0 bg-card px-2 sm:h-10"
                value={draft[key]}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
              />
            </label>
          ))}
          <Button
            type="submit"
            className="col-span-full h-11 sm:h-10"
            disabled={!!invalid || (!changed && !data && !error)}
          >
            Apply
          </Button>
        </div>
        {invalid ? (
          <p id="date-error" role="alert" className="text-sm text-destructive">
            {invalid}
          </p>
        ) : (
          changed && (
            <p role="status" className="text-sm text-muted-foreground">
              Apply the filters to update the results and download.
            </p>
          )
        )}
      </form>
      {error ? (
        <div role="alert" className="space-y-3 rounded-lg border border-border bg-card p-5">
          <p className="font-semibold">Couldn’t load attendance</p>
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" onClick={retry}>
            <RotateCw /> Retry
          </Button>
        </div>
      ) : !data ? (
        <div role="status" className="space-y-4 rounded-lg border border-border bg-card p-5">
          <span className="sr-only">Loading attendance…</span>
          <Skeleton className="h-6 w-1/2 motion-reduce:animate-none" />
          <Skeleton className="h-44 motion-reduce:animate-none" />
        </div>
      ) : (
        <>
          <section aria-label="Attendance overview" className="min-w-0 rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-t-lg border-b border-border bg-muted/40 px-4 py-1 sm:px-5">
              <p className="min-w-0 py-2 text-sm font-medium wrap-anywhere">{scope}</p>
              <Link
                className={buttonVariants({ variant: 'ghost', className: '-mx-2 px-2 text-primary max-sm:h-11' })}
                to={session ? '/attendance/session-reports' : '/attendance/reports'}
                state={{
                  attendanceFilters: { month: { value: month, label: feeMonthLabel(month) }, classId, subjectId },
                }}
              >
                {feeMonthLabel(month)} report <ArrowRight />
              </Link>
            </div>
            {data.overall.totalRecords ? (
              <>
                <dl className="grid grid-cols-4 gap-x-2 gap-y-3 px-4 pt-4 tabular-nums sm:flex sm:flex-wrap sm:gap-x-8 sm:px-5">
                  {summary.map((item) => (
                    <div key={item.label} className="first:col-span-2">
                      <dt className="text-sm text-muted-foreground">{item.label}</dt>
                      <dd className="text-xl font-semibold">{item.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="px-4 pt-2 pb-4 text-sm text-muted-foreground sm:px-5">
                  Present and late marks count toward the {session ? 'session' : 'daily'} attendance rate.
                </p>
                <AttendanceTrend days={data.trend} />
              </>
            ) : (
              <p role="status" className="px-5 py-10 text-center text-sm text-muted-foreground">
                No {session ? 'session' : 'daily'} attendance recorded for this selection. Try another class or
                date range.
              </p>
            )}
          </section>
          <AttendanceBreakdown sections={sections} />
        </>
      )}
    </div>
  );
}
