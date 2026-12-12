import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MailCheck,
  Search,
  Send,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiSend, downloadAuthenticatedFile } from '../../lib/api';
import { useRequest } from '../../hooks/useRequest';
import { useDebounce } from '../../hooks/use-debounce';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  PLACEMENT_LEVEL_LABELS,
  PLACEMENT_LEVELS,
  PLACEMENT_SECTIONS,
  type PlacementLevel,
  type SectionScore,
} from '../../../shared/placementTest';
import { LevelBadge, PlacementHeader, placementDate, statusLabel } from './placementShared';

interface PlacementRow {
  id: string;
  referenceNo: string;
  fullName: string;
  contactNumber: string;
  email: string;
  formId: string;
  age: number | null;
  totalCorrect: number;
  totalQuestions: number;
  recommendedLevel: PlacementLevel;
  finalLevel: PlacementLevel | null;
  status: string;
  flags: string[];
  sectionScores: SectionScore[];
  submittedAt: string;
  reviewedByName: string | null;
  admissionApplicationId: string | null;
  decisionEmailedAt: string | null;
}

const statusTabs = [
  { value: '', label: 'Open' },
  { value: 'NEW', label: 'New' },
  { value: 'REVIEWED', label: 'Reviewed' },
  { value: 'CONTACTED', label: 'Contacted' },
  { value: 'ARCHIVED', label: 'Archived' },
  { value: 'any', label: 'All' },
];

const defaults = { status: '', level: '', form: '', from: '', to: '', q: '', page: 1 };
type Filters = typeof defaults;
interface ResultPage {
  items: PlacementRow[];
  counts: Record<string, number>;
  total: number;
  pageSize: number;
  forms: string[];
}

export default function PlacementResults() {
  const location = useLocation();
  const [filters, setFilters] = useState<Filters>(location.state?.placementFilters ?? defaults);
  const { status, level, form, from, to, q, page } = filters;
  const advancedCount = [level, form, from, to].filter(Boolean).length;
  const [expanded, setExpanded] = useState(advancedCount > 0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const pending = useDebounce(q.trim(), 250) !== q.trim();
  const invalid = Boolean(from && to && from > to);
  const criteria = new URLSearchParams(
    Object.entries({ status, level, form, from, to, q: q.trim() }).filter(([, value]) => value),
  );
  const { data, error, retry } = useRequest<ResultPage>(
    invalid || pending ? undefined : `/api/placement-tests?page=${page}&${criteria}`,
  );
  const rows = data?.items ?? [];
  const counts = data?.counts ?? {};
  const loading = !data && !error && !invalid;
  const first = data ? (page - 1) * data.pageSize + 1 : 0;
  const selectedRows = rows.filter((row) => selected.has(row.id));
  const archived = selectedRows.filter((row) => row.status === 'ARCHIVED');
  const active = selectedRows.filter((row) => row.status !== 'ARCHIVED');
  const canEmail = active.filter((row) => row.finalLevel);
  const change = (values: Partial<Filters>) => {
    setFilters((prev) => ({ ...prev, page: 1, ...values }));
    setSelected(new Set());
    setConfirming(false);
  };
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAll = () => setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.id)));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const bulk = async (action: 'archive' | 'unarchive' | 'email-results') => {
    const targets = action === 'archive' ? active : action === 'unarchive' ? archived : canEmail;
    if (!targets.length || busy) return;
    setBusy(action);
    try {
      const result = await apiSend<{
        updated?: number;
        sent?: number;
        skipped?: { referenceNo: string; reason: string }[];
        emailConfigured?: boolean;
      }>('/api/placement-tests/bulk', 'POST', { ids: targets.map((row) => row.id), action });
      if (action === 'email-results') {
        const skipped = result.skipped?.length ?? 0;
        toast.success(
          `${result.sent} result email${result.sent === 1 ? '' : 's'} queued${skipped ? `, ${skipped} skipped` : ''}.`,
          skipped
            ? {
                description: result
                  .skipped!.slice(0, 4)
                  .map((s) => `${s.referenceNo}: ${s.reason}`)
                  .join(' · '),
              }
            : undefined,
        );
        if (result.emailConfigured === false)
          toast.warning('School email is not set up on this server. The emails wait in the outbox until it is.');
      } else {
        toast.success(
          `${result.updated} test${result.updated === 1 ? '' : 's'} ${action === 'archive' ? 'archived' : 'restored'}.`,
        );
      }
      setSelected(new Set());
      setConfirming(false);
      if (page > 1 && result.updated === rows.length && status !== 'any') change({ page: page - 1 });
      else retry();
    } catch (err: any) {
      toast.error(err.message || 'That did not work');
    } finally {
      setBusy(null);
    }
  };

  const exportCsv = async () => {
    setBusy('export');
    try {
      await downloadAuthenticatedFile(`/api/placement-tests/export.csv?${criteria}`, 'placement-tests.csv');
    } catch (err: any) {
      toast.error(err.message || 'Export failed');
    } finally {
      setBusy(null);
    }
  };

  const publicLink = `${window.location.origin}/placement-test`;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicLink);
      toast.success('Placement test link copied');
    } catch {
      toast.error('Copy failed. The link is ' + publicLink);
    }
  };

  const tabs = statusTabs.map((tab) => ({
    ...tab,
    count:
      tab.value === ''
        ? (counts.NEW ?? 0) + (counts.REVIEWED ?? 0) + (counts.CONTACTED ?? 0)
        : tab.value === 'any'
          ? Object.values(counts).reduce((a, b) => a + b, 0)
          : (counts[tab.value] ?? 0),
  }));
  const hasFilters = Boolean(level || form || from || to || q || status);
  const selectClass = 'h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground';

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PlacementHeader
        title="Placement tests"
        description="Review scores and writing samples, confirm a class and send the result."
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => void copyLink()}>
              <Copy />
              Copy test link
            </Button>
            <a
              href="/placement-test"
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: 'outline' }) + ' border'}
            >
              <ExternalLink />
              Open test
            </a>
          </>
        }
      />

      <section aria-label="Placement results" className="rounded-sm border border-border bg-card">
        <div className="space-y-4 border-b border-border p-4">
          <div className="flex items-center gap-3 sm:hidden">
            <select
              className={selectClass + ' flex-1'}
              aria-label="Filter by status"
              value={status}
              onChange={(event) => change({ status: event.target.value })}
            >
              {tabs.map((tab) => (
                <option key={tab.label} value={tab.value}>
                  {tab.label} {data ? '(' + tab.count + ')' : ''}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              aria-expanded={expanded}
              aria-controls="advanced-filters"
              onClick={() => setExpanded((value) => !value)}
            >
              Filters{advancedCount ? ` (${advancedCount})` : ''}
            </Button>
          </div>
          <div role="group" aria-label="Filter by status" className="hidden gap-1 sm:flex sm:flex-wrap">
            {tabs.map((tab) => {
              return (
                <button
                  key={tab.label}
                  type="button"
                  aria-pressed={status === tab.value}
                  onClick={() => change({ status: tab.value })}
                  className={`flex min-h-10 items-center justify-between gap-2 rounded-sm px-3 text-sm font-medium ${status === tab.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                >
                  {tab.label} <span className="tabular-nums">{data ? tab.count : '–'}</span>
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 items-end gap-3 text-xs font-medium text-muted-foreground sm:grid-cols-4 xl:grid-cols-[minmax(0,1fr)_repeat(4,auto)]">
            <label className="col-span-2 grid gap-1 sm:col-span-4 xl:col-span-1">
              Search
              <span className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={q}
                  maxLength={80}
                  onChange={(event) => change({ q: event.target.value })}
                  placeholder="Name, phone, email or reference"
                  className="h-10 pl-9 text-foreground"
                  aria-label="Search placement tests"
                />
              </span>
            </label>
            <div id="advanced-filters" className={expanded ? 'contents' : 'hidden sm:contents'}>
              <label className="grid gap-1">
                Level
                <select
                  value={level}
                  onChange={(event) => change({ level: event.target.value })}
                  className={selectClass}
                >
                  <option value="">All levels</option>
                  {PLACEMENT_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {PLACEMENT_LEVEL_LABELS[l]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                Form
                <select
                  value={form}
                  onChange={(event) => change({ form: event.target.value })}
                  className={selectClass}
                >
                  <option value="">All forms</option>
                  {[...new Set([...(data?.forms ?? []), ...(form ? [form] : [])])].map((f) => (
                    <option key={f} value={f}>
                      Form {f}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1">
                From
                <Input
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(event) => change({ from: event.target.value })}
                  className="h-10 min-w-0 px-2 text-foreground"
                />
              </label>
              <label className="grid min-w-0 gap-1">
                To
                <Input
                  type="date"
                  value={to}
                  min={from || undefined}
                  aria-invalid={invalid}
                  onChange={(event) => change({ to: event.target.value })}
                  className="h-10 min-w-0 px-2 text-foreground"
                />
              </label>
            </div>
          </div>
          {invalid && (
            <p className="text-sm text-destructive" role="alert">
              The end date must be on or after the start date.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {data && (
              <span className="tabular-nums" role="status">
                {rows.length ? `${first}–${first + rows.length - 1} of ` : ''}
                {data.total} {data.total === 1 ? 'test' : 'tests'}
              </span>
            )}
            {hasFilters && (
              <Button type="button" size="sm" variant="ghost" onClick={() => change(defaults)}>
                <X />
                Clear filters
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto"
              onClick={() => void exportCsv()}
              disabled={busy !== null || !data?.total}
            >
              {busy === 'export' ? <Loader2 className="animate-spin" /> : <Download />}Export CSV
            </Button>
          </div>
        </div>

        {selectedRows.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-2 border-b border-border bg-primary/5 px-4 py-2.5"
            role="region"
            aria-label="Actions for selected tests"
          >
            <span className="mr-2 text-sm font-medium">{selectedRows.length} selected</span>
            {active.length > 0 && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirming(true)}
                  disabled={busy !== null || !canEmail.length}
                >
                  <Send />
                  Email results
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void bulk('archive')}
                  disabled={busy !== null}
                >
                  <Archive />
                  Archive {active.length}
                </Button>
              </>
            )}
            {archived.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void bulk('unarchive')}
                disabled={busy !== null}
              >
                <ArchiveRestore />
                Restore {archived.length}
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
            {active.length > 0 && !canEmail.length && (
              <span className="text-sm">Save a class before emailing results.</span>
            )}
          </div>
        )}
        <Dialog open={confirming} onOpenChange={setConfirming}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Email placement results?</DialogTitle>
              <DialogDescription>
                {canEmail.length} of {selectedRows.length} selected tests have a saved class and are open. Each
                applicant receives their class and subject scores. We skip results already queued for the same
                class.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy !== null}>
                Cancel
              </Button>
              <Button onClick={() => void bulk('email-results')} disabled={busy !== null}>
                {busy && <Loader2 className="animate-spin" />}Queue emails
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {error && (
          <div className="flex items-center gap-2 p-6 text-sm text-destructive" role="alert">
            <AlertTriangle className="h-4 w-4" />
            {error}
            <Button type="button" variant="outline" size="sm" onClick={retry}>
              Retry
            </Button>
          </div>
        )}
        {loading && (
          <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground" role="status">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading placement tests
          </div>
        )}
        {data && rows.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
            <ClipboardCheck className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">
              {data.total
                ? 'No more tests on this page'
                : hasFilters
                  ? 'No tests match these filters'
                  : 'No open placement tests'}
            </p>
            {data.total ? (
              <Button variant="outline" onClick={() => change({ page: 1 })}>
                First page
              </Button>
            ) : (
              <p className="max-w-md text-sm text-muted-foreground">
                {hasFilters
                  ? 'Try another status, level, form or date range.'
                  : 'Share the test link with newcomers. Finished tests appear here with a recommended level.'}
              </p>
            )}
          </div>
        )}
        {data && rows.length > 0 && (
          <>
            <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/40 px-4 text-sm">
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  ref={(node) => {
                    if (node) node.indeterminate = !!selectedRows.length && !allChecked;
                  }}
                  checked={allChecked}
                  onChange={toggleAll}
                  aria-label="Select all tests on this page"
                  className="size-4 accent-[var(--primary)]"
                />
                Select page
              </label>
              <span className="text-xs text-muted-foreground">Newest first · MYT</span>
            </div>
            <ul className="divide-y divide-border text-sm">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className={`flex gap-3 px-4 py-4 ${selected.has(row.id) ? 'bg-primary/5' : 'hover:bg-muted/40'}`}
                >
                  <input
                    type="checkbox"
                    checked={selected.has(row.id)}
                    onChange={() => toggle(row.id)}
                    aria-label={`Select ${row.fullName}`}
                    className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
                  />
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
                    <div className="col-span-2 lg:col-span-1">
                      <Link
                        to={`/placement-results/${row.id}`}
                        state={{ placementFilters: filters }}
                        className="font-semibold text-primary underline-offset-4 [overflow-wrap:anywhere] hover:underline"
                      >
                        {row.fullName}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {row.contactNumber} · {row.referenceNo}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {placementDate(row.submittedAt)} · Form {row.formId}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold tabular-nums">
                        {row.totalCorrect}/{row.totalQuestions} correct
                      </p>
                      {row.flags.length > 0 && (
                        <p className="mt-1 flex items-center gap-1 text-xs">
                          <AlertTriangle className="size-3.5" aria-hidden />
                          {row.flags.length} to check
                        </p>
                      )}
                    </div>
                    <div>
                      <LevelBadge level={row.finalLevel ?? row.recommendedLevel} muted={!row.finalLevel} />
                      <p className="mt-1 text-xs text-muted-foreground">
                        {row.finalLevel ? 'Confirmed' : 'Recommended'}
                      </p>
                    </div>
                    <div className="col-span-2 flex flex-wrap gap-x-2 lg:col-span-1 lg:block">
                      <p className="font-medium">{statusLabel[row.status] ?? row.status}</p>
                      {row.decisionEmailedAt && (
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MailCheck className="size-3.5" aria-hidden />
                          Email requested
                        </p>
                      )}
                      {row.admissionApplicationId && (
                        <p className="text-xs text-muted-foreground">Admission created</p>
                      )}
                    </div>
                    <details className="col-span-full">
                      <summary className="w-fit cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
                        Subject scores
                      </summary>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
                        {row.sectionScores.map((score) => (
                          <span key={score.section}>
                            {PLACEMENT_SECTIONS.find((section) => section.id === score.section)?.shortTitle}{' '}
                            {score.correct}/{score.total} · {PLACEMENT_LEVEL_LABELS[score.level]}
                          </span>
                        ))}
                      </div>
                      {row.finalLevel && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Recommended {PLACEMENT_LEVEL_LABELS[row.recommendedLevel]}
                        </p>
                      )}
                    </details>
                  </div>
                </li>
              ))}
            </ul>
            {data.total > data.pageSize && (
              <div className="flex items-center justify-between gap-2 border-t border-border p-4 text-sm">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === 1}
                  onClick={() => {
                    change({ page: page - 1 });
                    window.scrollTo(0, 0);
                  }}
                >
                  <ChevronLeft />
                  Previous
                </Button>
                <span>
                  {page} / {Math.ceil(data.total / data.pageSize)}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={first + rows.length > data.total}
                  onClick={() => {
                    change({ page: page + 1 });
                    window.scrollTo(0, 0);
                  }}
                >
                  Next
                  <ChevronRight />
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
