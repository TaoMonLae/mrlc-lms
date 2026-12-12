import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { apiGet, downloadAuthenticatedFile } from '../../lib/api';
import { useDebounce } from '../../hooks/use-debounce';
import { useSchoolDateTime } from './SettingsPanel';

type Severity = 'INFO' | 'WARNING' | 'DANGER' | 'SUCCESS';

interface AuditLogEntry {
  id: string;
  userId?: string | null;
  userName?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  description: string;
  ipAddress?: string | null;
  createdAt: string;
  severity: Severity | string;
}

interface AuditLogPage {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  facets: { actions: string[]; entityTypes: string[] };
}

const SEVERITY_LABELS: Record<string, { label: string; tone: string }> = {
  SUCCESS: { label: 'Success', tone: 'text-success' },
  INFO: { label: 'Info', tone: 'text-muted-foreground' },
  WARNING: { label: 'Warning', tone: 'text-warning' },
  DANGER: { label: 'Critical', tone: 'text-destructive' },
};

const ALL = 'all';
const readable = (value: string) => value.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase());

function Severity({ value }: { value: string }) {
  const meta = SEVERITY_LABELS[value] || { label: readable(value), tone: 'text-muted-foreground' };
  return <span className={`text-xs font-semibold ${meta.tone}`}>{meta.label}</span>;
}

export default function AuditLogPage() {
  const formatDateTime = useSchoolDateTime();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search.trim(), 350);
  const [entityType, setEntityType] = useState(ALL);
  const [action, setAction] = useState(ALL);
  const [severity, setSeverity] = useState(ALL);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [pageState, setPageState] = useState({ key: '', page: 1 });
  const [data, setData] = useState<AuditLogPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const filterParams = useCallback(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set('q', debouncedSearch);
    if (entityType !== ALL) params.set('entityType', entityType);
    if (action !== ALL) params.set('action', action);
    if (severity !== ALL) params.set('severity', severity);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params;
  }, [debouncedSearch, entityType, action, severity, from, to]);

  const filterKey = filterParams().toString();
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (update: (current: number) => number) => setPageState({ key: filterKey, page: update(page) });

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    const params = filterParams();
    params.set('page', String(page));
    params.set('pageSize', '50');
    try {
      const result = await apiGet<AuditLogPage>(`/api/audit-logs?${params}`, { signal });
      setData(result);
    } catch (error: any) {
      if (signal?.aborted || error?.name === 'AbortError') return;
      setLoadError(error.message || 'The audit log could not be loaded.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [filterParams, page]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadAuthenticatedFile(`/api/audit-logs/export?${filterParams()}`, 'audit-log.csv');
    } catch (error: any) {
      toast.error(error.message || 'The audit log could not be exported.');
    } finally {
      setExporting(false);
    }
  };

  const filtersActive = Boolean(search || entityType !== ALL || action !== ALL || severity !== ALL || from || to);
  const clearFilters = () => {
    setSearch(''); setEntityType(ALL); setAction(ALL); setSeverity(ALL); setFrom(''); setTo('');
  };

  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 50;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const firstRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastRow = Math.min(total, page * pageSize);
  const items = data?.items ?? [];

  return (
    <div className="mx-auto max-w-[1480px] space-y-6 pb-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.035em] text-foreground">Audit log</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Who did what, and when: sign-ins, record changes, downloads, exports and backups. Entries cannot be edited or deleted.</p>
        </div>
        <Button onClick={() => void exportCsv()} disabled={exporting || total === 0}>
          {exporting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
          {exporting ? 'Preparing…' : filtersActive ? 'Export filtered CSV' : 'Export CSV'}
        </Button>
      </header>

      <section aria-label="Filters" className="grid gap-4 border border-border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="audit-search">Search</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="audit-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Description, person, ID or IP" className="pl-9" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="audit-entity">Record type</Label>
          <Select value={entityType} onValueChange={(value) => setEntityType(String(value))}>
            <SelectTrigger id="audit-entity" className="w-full"><SelectValue>{entityType === ALL ? 'All record types' : readable(entityType)}</SelectValue></SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value={ALL}>All record types</SelectItem>
              {(data?.facets.entityTypes ?? []).map((value) => <SelectItem key={value} value={value}>{readable(value)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="audit-action">Action</Label>
          <Select value={action} onValueChange={(value) => setAction(String(value))}>
            <SelectTrigger id="audit-action" className="w-full"><SelectValue>{action === ALL ? 'All actions' : readable(action)}</SelectValue></SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value={ALL}>All actions</SelectItem>
              {(data?.facets.actions ?? []).map((value) => <SelectItem key={value} value={value}>{readable(value)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="audit-severity">Level</Label>
          <Select value={severity} onValueChange={(value) => setSeverity(String(value))}>
            <SelectTrigger id="audit-severity" className="w-full"><SelectValue>{severity === ALL ? 'All levels' : SEVERITY_LABELS[severity]?.label}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All levels</SelectItem>
              {Object.entries(SEVERITY_LABELS).map(([value, meta]) => <SelectItem key={value} value={value}>{meta.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <fieldset className="min-w-0 space-y-1.5 sm:col-span-2 xl:max-w-md">
          <legend className="text-sm font-medium leading-none text-foreground">Dates</legend>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
            <Input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="min-w-0" />
            <span className="text-sm text-muted-foreground" aria-hidden="true">to</span>
            <Input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="min-w-0" />
          </div>
        </fieldset>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-muted-foreground" role="status" aria-live="polite">
          {loading && !data ? 'Loading entries…' : total === 0 ? 'No entries' : `Showing ${firstRow.toLocaleString()}–${lastRow.toLocaleString()} of ${total.toLocaleString()} entries`}
        </p>
        <div className="flex gap-2">
          {filtersActive && <Button variant="ghost" size="sm" onClick={clearFilters}><X aria-hidden="true" /> Clear filters</Button>}
          <Button variant="ghost" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className={loading ? 'animate-spin' : ''} aria-hidden="true" /> Refresh</Button>
        </div>
      </div>

      {loadError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 border border-destructive/40 bg-card p-4 text-sm">
          <p className="text-destructive">{loadError}</p>
          <Button variant="outline" size="sm" onClick={() => void load()}>Try again</Button>
        </div>
      ) : (
        <div className={`border border-border bg-card transition-opacity ${loading && data ? 'opacity-60' : ''}`} aria-busy={loading}>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[880px] table-fixed text-left text-sm">
              <caption className="sr-only">Audit log entries, newest first</caption>
              <colgroup>
                <col className="w-[150px]" />
                <col className="w-[200px]" />
                <col className="w-[180px]" />
                <col />
                <col className="w-[96px]" />
              </colgroup>
              <thead className="border-b border-border bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">When</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Who</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Action</th>
                  <th scope="col" className="px-4 py-3 font-semibold">What happened</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading && !data && <tr><td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">Loading entries…</td></tr>}
                {data && items.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">{filtersActive ? 'No entries match these filters.' : 'Nothing has been recorded yet.'}</td></tr>
                )}
                {items.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="px-4 py-3 tabular-nums text-foreground">{formatDateTime(log.createdAt)}</td>
                    <td className="px-4 py-3">
                      <p className="break-words font-medium text-foreground">{log.userName || 'System'}</p>
                      {log.ipAddress && <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground" title={log.ipAddress}>{log.ipAddress}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{readable(log.action)}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{readable(log.entityType)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="break-words leading-6 text-foreground">{log.description}</p>
                      {log.entityId && <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground" title={log.entityId}>ID {log.entityId}</p>}
                    </td>
                    <td className="px-4 py-3"><Severity value={log.severity} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-border md:hidden">
            {loading && !data && <li className="p-6 text-center text-sm text-muted-foreground">Loading entries…</li>}
            {data && items.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">{filtersActive ? 'No entries match these filters.' : 'Nothing has been recorded yet.'}</li>}
            {items.map((log) => (
              <li key={log.id} className="space-y-1.5 p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 break-words text-sm font-medium text-foreground">{log.userName || 'System'}</p>
                  <Severity value={log.severity} />
                </div>
                <p className="break-words text-sm leading-6 text-foreground">{log.description}</p>
                <p className="text-xs text-muted-foreground">{readable(log.action)} · {readable(log.entityType)} · <span className="tabular-nums">{formatDateTime(log.createdAt)}</span></p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {pageCount > 1 && (
        <nav aria-label="Audit log pages" className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || loading}>
            <ChevronLeft aria-hidden="true" /> Newer
          </Button>
          <span className="px-2 text-sm tabular-nums text-muted-foreground">Page {page} of {pageCount}</span>
          <Button variant="outline" size="sm" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount || loading}>
            Older <ChevronRight aria-hidden="true" />
          </Button>
        </nav>
      )}
    </div>
  );
}
