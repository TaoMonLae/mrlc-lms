import { memo, type ReactNode, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Download, FileSpreadsheet, Printer, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { FilterField, hasValidMonth, useRequest, type Filter, type Filters } from './ReportFilters';
import { PrintLayout } from '../../components/reports/PrintLayout';
import { qs } from '../../lib/api';
import type { ExportSection } from '../../lib/exportReport';
import { usePermissions } from '../../lib/permissions';

export { classFilter, monthFilter } from './ReportFilters';

type Section = ExportSection & {
  rowDetails?: string[];
  rowLinks?: (string | undefined)[];
  numericFrom?: number;
  formatNumber?: (value: number) => string;
  footer?: (string | number)[];
  empty?: string;
};

export type ReportView = {
  sections: Section[];
  labels?: Record<string, string>;
  summary?: { label: string; value: string }[];
  note?: string;
  empty?: string;
};

interface ReportProps<T> {
  title: string;
  endpoint: string;
  filters?: Filter[];
  build: (data: T) => ReportView;
  initialFilters?: Filters;
  related?: (filters: Filters) => ReactNode;
  refine?: ReactNode;
  instant?: boolean;
  csv?: boolean;
}

const ReportTable = memo(function ReportTable({ section }: { section: Section }) {
  const { heading, rows, columns, footer, numericFrom = columns.length, formatNumber } = section;
  const align = (index: number) => (index >= numericFrom ? 'text-right' : 'text-left');
  const cells = (row: (string | number)[], link?: string, detail?: string) =>
    row.map((value, index) => {
      const display = typeof value === 'number' && formatNumber ? formatNumber(value) : value;
      return index === 0 ? (
        <th key={index} scope="row" className="text-left font-medium">
          {link ? (
            <Link className="text-primary underline-offset-2 hover:underline print:text-inherit" to={link}>
              {display}
            </Link>
          ) : (
            display
          )}
          {detail && (
            <span
              aria-hidden="true"
              className="mt-1 block text-xs font-normal text-muted-foreground lg:hidden print:hidden"
            >
              {detail}
            </span>
          )}
        </th>
      ) : (
        <td key={index} className={align(index)}>
          {display}
        </td>
      );
    });
  return (
    <section className="min-w-0">
      <h2 className="flex items-baseline justify-between gap-2 px-4 py-3 text-lg font-semibold sm:px-5 print:px-0">
        {heading}
        {rows.length > 0 && (
          <span className="shrink-0 text-sm font-normal tabular-nums text-muted-foreground">
            {rows.length.toLocaleString()} {rows.length === 1 ? 'row' : 'rows'}
          </span>
        )}
      </h2>
      {rows.length ? (
        <div
          role="region"
          tabIndex={0}
          aria-label={heading}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring print:overflow-visible"
        >
          <table className="report-table w-full text-sm tabular-nums" aria-label={heading}>
            <thead>
              <tr>
                {columns.map((column, index) => (
                  <th key={index} scope="col" className={align(index)}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>{cells(row, section.rowLinks?.[index], section.rowDetails?.[index])}</tr>
              ))}
            </tbody>
            {footer && (
              <tfoot>
                <tr>{cells(footer)}</tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : (
        <p className="px-4 pb-5 text-sm text-muted-foreground sm:px-5 print:px-0">{section.empty}</p>
      )}
    </section>
  );
});

export function ReportPage<T>({
  title,
  endpoint,
  filters: fields = [],
  build,
  instant,
  csv,
  initialFilters,
  related,
  refine,
}: ReportProps<T>) {
  const { user, isTeacher, isAccountant } = usePermissions();
  const backTo = isAccountant ? '/fees' : isTeacher ? '/teacher/reports' : '/reports';
  const filters = fields.map((field) =>
    isTeacher && field.name === 'classId'
      ? { ...field, options: [{ value: 'all', label: 'All my classes' }] }
      : field,
  );
  const [draft, setDraft] = useState<Filters>(() =>
    Object.fromEntries(filters.map((f) => [f.name, initialFilters?.[f.name] ?? f.options[0]])),
  );
  const [applied, setApplied] = useState(draft);
  const [downloading, setDownloading] = useState(false);
  const active = instant ? draft : applied;
  const changed = filters.some((f) => draft[f.name].value !== active[f.name].value);
  const valid = hasValidMonth(active);
  const params = Object.fromEntries(filters.map((f) => [f.name, active[f.name].value]));
  const labels = Object.fromEntries(filters.map((f) => [f.label, active[f.name].label]));
  if (endpoint === 'classes') labels.Scope = isTeacher ? 'My classes' : 'All Classes';
  const { data, error, retry } = useRequest<T>(valid ? '/api/reports/' + endpoint + qs(params) : undefined);
  const view = useMemo(() => (data ? build(data) : null), [build, data]);
  Object.assign(labels, view?.labels);
  const validDraft = hasValidMonth(draft);
  const inlineApply = filters.length === 1 || (filters.length === 2 && filters[0].monthInput);
  const disabled = changed || !view || !!view.empty || downloading;

  async function download(format: 'csv' | 'xlsx') {
    if (!view || disabled) return;
    setDownloading(true);
    try {
      const { exportReportToExcel, exportReportToCsv } = await import('../../lib/exportReport');
      const filename = [endpoint, params.month && params.month !== 'all' && params.month]
        .filter(Boolean)
        .join('-');
      if (format === 'csv') {
        exportReportToCsv(filename, view.sections[0]);
      } else {
        await exportReportToExcel({
          title,
          filename,
          subtitle: Object.values(labels).join(' · '),
          summary: view.summary,
          sections: view.sections.map(({ heading, columns, rows, footer }) => ({
            heading,
            columns,
            rows: footer ? [...rows, footer] : rows,
          })),
        });
      }
    } catch {
      toast.error('Could not download this report. Try again.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-4 pb-8 sm:space-y-5">
      <header className="space-y-2 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <Link
            to={backTo}
            className={buttonVariants({ variant: 'ghost', className: '-ml-3 text-muted-foreground' })}
          >
            <ArrowLeft /> {isAccountant ? 'Back to Fees' : 'Back to Reports'}
          </Link>
          {valid && !changed && related?.(active)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <div className="flex flex-wrap items-center gap-2 max-sm:[&_button]:h-11 max-sm:[&_button]:px-2.5">
            {csv && (
              <Button
                variant="outline"
                aria-label="Export CSV"
                disabled={disabled}
                onClick={() => download('csv')}
              >
                <Download />
                <span>
                  <span className="hidden sm:inline">Export </span>CSV
                </span>
              </Button>
            )}
            <Button
              variant="outline"
              aria-label="Download Excel"
              disabled={disabled}
              onClick={() => download('xlsx')}
            >
              <FileSpreadsheet />
              <span>
                <span className={csv ? 'hidden sm:inline' : ''}>Download </span>Excel
              </span>
            </Button>
            <Button variant="outline" disabled={disabled} onClick={() => window.print()}>
              <Printer /> Print / PDF
            </Button>
          </div>
        </div>
      </header>
      {filters.length > 0 && (
        <form
          className="space-y-2 print:hidden"
          onSubmit={(event) => {
            event.preventDefault();
            if (!validDraft) return;
            if (changed) setApplied(draft);
            else retry();
          }}
        >
          <div
            className={`grid items-end gap-3 sm:flex sm:flex-wrap ${inlineApply ? 'grid-cols-[minmax(0,1fr)_auto]' : 'min-[360px]:grid-cols-2'}`}
          >
            {filters.map((filter) => (
              <FilterField
                key={filter.name}
                filter={filter}
                selected={draft[filter.name]}
                onChange={(option) => setDraft((current) => ({ ...current, [filter.name]: option }))}
              />
            ))}
            {!instant && (
              <Button
                type="submit"
                disabled={!validDraft || (!changed && !data && !error)}
                className={`h-11 sm:h-10 ${filters.length === 2 && !inlineApply ? 'col-span-full' : ''}`}
              >
                Apply
              </Button>
            )}
          </div>
          {!validDraft && !instant ? (
            <p role="alert" className="text-sm text-destructive">
              Choose a valid month.
            </p>
          ) : (
            changed && (
              <p role="status" className="text-sm text-muted-foreground">
                Filters changed. Apply them to update the report before printing or downloading.
              </p>
            )
          )}
        </form>
      )}
      {refine}
      {!valid ? (
        <p role="alert" className="text-sm text-destructive">
          Choose a month to load attendance.
        </p>
      ) : error ? (
        <div role="alert" className="space-y-3 rounded-lg border border-border bg-card p-5">
          <p className="font-semibold">Couldn’t load this report</p>
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" onClick={retry}>
            <RotateCw /> Retry
          </Button>
        </div>
      ) : !view ? (
        <div role="status" className="space-y-3 rounded-lg border border-border bg-card p-5">
          <span className="sr-only">Loading report…</span>
          <Skeleton className="h-5 w-1/3 motion-reduce:animate-none" />
          <Skeleton className="h-9 motion-reduce:animate-none" />
          <Skeleton className="h-9 motion-reduce:animate-none" />
        </div>
      ) : view.empty ? (
        <p
          role="status"
          className="rounded-lg border border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground"
        >
          {view.empty}
        </p>
      ) : (
        <PrintLayout compactPreview title={title} filters={labels} preparedBy={user?.name}>
          {view.summary && (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-3 border-b border-border px-4 py-4 sm:flex sm:flex-wrap sm:gap-x-8 sm:px-5 print:flex print:px-0">
              {view.summary.map((item) => (
                <div key={item.label}>
                  <dt className="text-sm text-muted-foreground">{item.label}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{item.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {view.sections.map((section) => (
            <ReportTable key={section.heading} section={section} />
          ))}
          {view.note && <p className="px-4 py-3 text-sm text-muted-foreground sm:px-5 print:px-0">{view.note}</p>}
        </PrintLayout>
      )}
    </div>
  );
}
