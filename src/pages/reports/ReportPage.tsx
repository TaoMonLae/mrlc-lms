import { memo, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Download, FileSpreadsheet, Printer, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { feeMonthLabel, feeMonthOptions, normalizeFeeMonth } from '../../../shared/feePeriods';
import { schoolDateKey } from '../../../shared/schoolTime';
import { PrintLayout } from '../../components/reports/PrintLayout';
import { apiGet, qs } from '../../lib/api';
import type { ExportSection } from '../../lib/exportReport';
import { usePermissions } from '../../lib/permissions';

type Option = { value: string; label: string };
type Filter = { name: string; label: string; options: Option[]; source?: string; monthInput?: boolean };
type Filters = Record<string, Option>;
type Section = ExportSection & {
  rowLinks?: (string | undefined)[];
  numericFrom?: number;
  formatNumber?: (value: number) => string;
  footer?: (string | number)[];
  empty?: string;
};

type ReportView = {
  sections: Section[];
  summary?: { label: string; value: string }[];
  note?: string;
  empty?: string;
};

interface ReportProps<T> {
  title: string;
  endpoint: string;
  filters?: Filter[];
  build: (data: T) => ReportView;
  instant?: boolean;
  csv?: boolean;
}

export const classFilter: Filter = {
  name: 'classId',
  label: 'Class',
  options: [{ value: 'all', label: 'All Classes' }],
  source: '/api/reports/class-options',
};

export function monthFilter(kind: 'daily' | 'billing' | 'session' = 'daily'): Filter {
  const date = new Date(schoolDateKey() + 'T12:00:00');
  const billing = kind === 'billing';
  return {
    name: 'month',
    label: billing ? 'Billing month' : 'Month',
    monthInput: kind === 'session',
    options: billing
      ? [{ value: 'all', label: 'All months' }, ...feeMonthOptions(date, 36, 12)]
      : feeMonthOptions(date, 11, 0),
  };
}

function useRequest<T>(path?: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ path: string; version: number; data?: T; error?: string }>();
  useEffect(() => {
    setResult(undefined);
    if (!path) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiGet<T>(path, { signal, timeoutMs: 30000 })
      .then((data) => {
        if (!signal.aborted) setResult({ path, version, data });
      })
      .catch((error) => {
        if (!signal.aborted)
          setResult({ path, version, error: error.message || 'Check your connection and try again.' });
      });
    return () => controller.abort();
  }, [path, version]);

  const current = path && result?.path === path && result.version === version ? result : undefined;
  return { data: current?.data, error: current?.error, retry: () => setVersion((v) => v + 1) };
}

function FilterField({
  filter,
  selected,
  onChange,
}: {
  filter: Filter;
  selected: Option;
  onChange: (option: Option) => void;
}) {
  const { name, label, source } = filter;
  const { data, error, retry } = useRequest<{ id: string; name: string }[]>(source);
  const options = [...filter.options, ...(data ?? []).map((item) => ({ value: item.id, label: item.name }))];
  const id = 'report-' + name;
  return (
    <div className={`min-w-0 sm:w-56 sm:max-w-full ${filter.monthInput ? 'col-span-full' : ''}`}>
      <label className="mb-1.5 block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      {filter.monthInput ? (
        <Input
          id={id}
          type="month"
          required
          value={selected.value}
          aria-invalid={!normalizeFeeMonth(selected.value)}
          onChange={(event) => onChange({ value: event.target.value, label: feeMonthLabel(event.target.value) })}
          className="h-11 w-full min-w-0 bg-card sm:h-10"
        />
      ) : error ? (
        <Button
          type="button"
          variant="outline"
          aria-label={`Retry loading ${label.toLowerCase()} list`}
          id={id}
          onClick={retry}
          className="w-full"
        >
          <RotateCw /> Retry loading {label.toLowerCase()} list
        </Button>
      ) : (
        <Select
          value={selected.value}
          disabled={!!source && !data}
          onValueChange={(value) => {
            const option = options.find((item) => item.value === value);
            if (option) onChange(option);
          }}
        >
          <SelectTrigger
            id={id}
            aria-label={label}
            className="w-full rounded-sm bg-card data-[size=default]:h-11 sm:data-[size=default]:h-10"
          >
            <SelectValue className="min-w-0 truncate data-[slot=select-value]:block" />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

const ReportTable = memo(function ReportTable({ section }: { section: Section }) {
  const { heading, rows, columns, footer, numericFrom = columns.length, formatNumber } = section;
  const align = (index: number) => (index >= numericFrom ? 'text-right' : 'text-left');
  const cells = (row: (string | number)[], link?: string) =>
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
                <tr key={index}>{cells(row, section.rowLinks?.[index])}</tr>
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

export function ReportPage<T>({ title, endpoint, filters: fields = [], build, instant, csv }: ReportProps<T>) {
  const { user, isTeacher, isAccountant } = usePermissions();
  const backTo = isAccountant ? '/fees' : isTeacher ? '/teacher/reports' : '/reports';
  const filters = fields.map((field) =>
    isTeacher && field.name === 'classId'
      ? { ...field, options: [{ value: 'all', label: 'All my classes' }] }
      : field,
  );
  const [draft, setDraft] = useState<Filters>(() =>
    Object.fromEntries(filters.map((f) => [f.name, f.options[0]])),
  );
  const [applied, setApplied] = useState(draft);
  const [downloading, setDownloading] = useState(false);
  const active = instant ? draft : applied;
  const changed = filters.some((f) => draft[f.name].value !== active[f.name].value);
  const valid = !active.month || active.month.value === 'all' || !!normalizeFeeMonth(active.month.value);
  const params = Object.fromEntries(filters.map((f) => [f.name, active[f.name].value]));
  const labels = Object.fromEntries(filters.map((f) => [f.label, active[f.name].label]));
  if (endpoint === 'classes') labels.Scope = isTeacher ? 'My classes' : 'All Classes';
  const { data, error, retry } = useRequest<T>(valid ? '/api/reports/' + endpoint + qs(params) : undefined);
  const view = useMemo(() => (data ? build(data) : null), [build, data]);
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
    <div className="mx-auto min-w-0 max-w-6xl space-y-5 pb-8">
      <header className="space-y-2 print:hidden">
        <Link
          to={backTo}
          className={buttonVariants({ variant: 'ghost', className: '-ml-3 text-muted-foreground' })}
        >
          <ArrowLeft /> {isAccountant ? 'Back to Fees' : 'Back to Reports'}
        </Link>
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
            if (changed) setApplied(draft);
            else retry();
          }}
        >
          <div
            className={`grid items-end gap-3 sm:flex sm:flex-wrap ${filters.length === 1 ? 'grid-cols-[minmax(0,1fr)_auto]' : 'min-[360px]:grid-cols-2'}`}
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
                disabled={!changed && !data && !error}
                className={`h-11 sm:h-10 ${filters.length === 2 ? 'col-span-full' : ''}`}
              >
                Apply
              </Button>
            )}
          </div>
          {changed && (
            <p role="status" className="text-sm text-muted-foreground">
              Filters changed. Apply them to update the report before printing or downloading.
            </p>
          )}
        </form>
      )}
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
