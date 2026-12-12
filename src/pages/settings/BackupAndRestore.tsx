import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Database, Download, FileJson, FileSpreadsheet, FolderArchive, Loader2, RefreshCw, ShieldCheck, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { apiGet, authHeaders, downloadAuthenticatedFile } from '../../lib/api';
import { SettingsPanelHeader, useSchoolDateTime } from './SettingsPanel';

type BackupKind = 'database' | 'files' | 'json' | 'csv';

type BackupArtifact = { name: string; size: number; createdAt: string; kind: BackupKind | string; offsite: boolean };

type BackupResponse = {
  backups: BackupArtifact[];
  retention: number;
  enabled: boolean;
  backupHour: number;
  nextRunAt?: string;
  offsiteConfigured: boolean;
};

const BACKUP_ACTIONS: Array<{ kind: BackupKind; title: string; detail: string; action: string; endpoint: string; icon: LucideIcon }> = [
  { kind: 'database', title: 'Database', detail: 'Every table, as a PostgreSQL archive. Use this to restore the school.', action: 'Back up database', endpoint: '/api/backups/run', icon: Database },
  { kind: 'files', title: 'Uploaded files', detail: 'Documents, photos and other uploads, as a ZIP file.', action: 'Archive files', endpoint: '/api/backups/files', icon: FolderArchive },
  { kind: 'json', title: 'JSON export', detail: 'Structured data for moving to another system.', action: 'Export JSON', endpoint: '/api/backups/data?format=json', icon: FileJson },
  { kind: 'csv', title: 'CSV export', detail: 'Tables that open in a spreadsheet.', action: 'Export CSV', endpoint: '/api/backups/data?format=csv', icon: FileSpreadsheet },
];

const KIND_LABELS: Record<string, string> = { database: 'Database', files: 'Uploaded files', json: 'JSON export', csv: 'CSV export' };

function humanSize(bytes: number): string {
  if (!bytes) return '0 KB';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function relativeTime(iso: string): string {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export default function BackupAndRestore() {
  const formatDateTime = useSchoolDateTime();
  const [data, setData] = useState<BackupResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [running, setRunning] = useState<BackupKind | null>(null);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setData(await apiGet<BackupResponse>('/api/backups'));
    } catch (error: any) {
      setLoadError(error.message || 'Backups could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const runBackup = async (item: typeof BACKUP_ACTIONS[number]) => {
    setRunning(item.kind);
    try {
      const res = await fetch(item.endpoint, { method: 'POST', headers: authHeaders() });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || `${item.title} backup failed.`);
      toast.success(`${item.title} saved`, { description: payload.name });
      await load();
    } catch (error: any) {
      toast.error(error.message || `${item.title} backup failed.`);
    } finally {
      setRunning(null);
    }
  };

  const verify = async (name: string) => {
    setVerifying(name);
    try {
      const res = await fetch(`/api/backups/${encodeURIComponent(name)}/verify`, { method: 'POST', headers: authHeaders() });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.valid) throw new Error(payload.detail || payload.error || 'The file did not pass the check.');
      toast.success('Backup checked and readable', { description: payload.detail });
    } catch (error: any) {
      toast.error('Backup check failed', { description: error.message });
    } finally {
      setVerifying(null);
    }
  };

  const download = async (name: string) => {
    setDownloading(name);
    try {
      await downloadAuthenticatedFile(`/api/backups/${encodeURIComponent(name)}/download`, name);
    } catch (error: any) {
      toast.error(error.message || 'Download failed.');
    } finally {
      setDownloading(null);
    }
  };

  const backups = data?.backups ?? [];
  const latestDatabase = backups.find((backup) => backup.kind === 'database');

  return (
    <div>
      <SettingsPanelHeader
        title="Backup and restore"
        description="Backups hold student and staff records. Check a file before you rely on it, keep downloaded copies encrypted, and share them only with authorised staff."
        actions={<Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh</Button>}
      />

      <section aria-labelledby="backup-schedule" className="border-b border-border px-5 py-6 sm:px-7">
        <h3 id="backup-schedule" className="text-base font-semibold text-foreground">Nightly backup</h3>
        {loadError ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <p className="text-destructive">{loadError}</p>
            <Button variant="outline" size="sm" onClick={() => void load()}>Try again</Button>
          </div>
        ) : !data ? (
          <p className="mt-3 text-sm text-muted-foreground" role="status">Checking the backup schedule…</p>
        ) : (
          <dl className="mt-4 grid gap-px border border-border bg-border sm:grid-cols-3">
            <div className="bg-card p-4">
              <dt className="text-xs text-muted-foreground">Status</dt>
              <dd className={`mt-1 text-sm font-semibold ${data.enabled ? 'text-success' : 'text-foreground'}`}>{data.enabled ? 'On, every night' : 'Off'}</dd>
            </div>
            <div className="bg-card p-4">
              <dt className="text-xs text-muted-foreground">Last database backup</dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">{latestDatabase ? `${relativeTime(latestDatabase.createdAt)} (${formatDateTime(latestDatabase.createdAt)})` : 'None yet'}</dd>
            </div>
            <div className="bg-card p-4">
              <dt className="text-xs text-muted-foreground">Next run</dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {data.enabled
                  ? (data.nextRunAt ? formatDateTime(data.nextRunAt) : `${String(data.backupHour).padStart(2, '0')}:00 server time`)
                  : <Link to="/settings/system" className="text-primary underline underline-offset-4">Turn on in System preferences</Link>}
              </dd>
            </div>
          </dl>
        )}
      </section>

      <section aria-labelledby="backup-create" className="border-b border-border px-5 py-6 sm:px-7">
        <h3 id="backup-create" className="text-base font-semibold text-foreground">Create a backup now</h3>
        <ul className="mt-4 divide-y divide-border border border-border">
          {BACKUP_ACTIONS.map((item) => {
            const Icon = item.icon;
            const busy = running === item.kind;
            return (
              <li key={item.kind} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{item.detail}</p>
                </div>
                <Button variant="outline" className="sm:w-44" disabled={running !== null} onClick={() => void runBackup(item)}>
                  {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  {busy ? 'Working…' : item.action}
                </Button>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 max-w-3xl text-xs leading-5 text-muted-foreground">
          Restoring is done by the server operator during a maintenance window: database files with <code className="font-mono">pg_restore</code>, file archives by unpacking them into the upload folder. Use <span className="font-medium text-foreground">Check</span> below first, and confirm the server is healthy on <Link to="/settings/health" className="text-primary underline underline-offset-4">System health</Link>.
        </p>
      </section>

      <section aria-labelledby="backup-history" className="px-5 py-6 sm:px-7">
        <h3 id="backup-history" className="text-base font-semibold text-foreground">Saved backups</h3>
        {data && <p className="mt-1 text-xs text-muted-foreground">The newest {data.retention} of each kind are kept{data.offsiteConfigured ? ' and copied off-site' : ''}.</p>}
        <div className="mt-4 overflow-x-auto border border-border">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">Saved backup files</caption>
            <thead className="border-b border-border bg-muted/50 text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Created</th>
                <th scope="col" className="px-4 py-3 font-semibold">Kind</th>
                <th scope="col" className="px-4 py-3 font-semibold">File</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Size</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && !data && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground" role="status">Loading saved backups…</td></tr>}
              {data && backups.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No backups yet. Create a database backup above, or turn on nightly backups.</td></tr>
              )}
              {backups.map((backup) => (
                <tr key={backup.name}>
                  <td className="whitespace-nowrap px-4 py-3 text-foreground">{formatDateTime(backup.createdAt)}</td>
                  <td className="px-4 py-3 text-foreground">
                    {KIND_LABELS[backup.kind] || backup.kind}
                    {backup.offsite && <span className="ml-2 border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">Off-site copy</span>}
                  </td>
                  <td className="max-w-[220px] truncate px-4 py-3 font-mono text-xs text-muted-foreground" title={backup.name}>{backup.name}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted-foreground">{humanSize(backup.size)}</td>
                  <td className="px-4 py-2">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" disabled={verifying === backup.name} onClick={() => void verify(backup.name)} aria-label={`Check ${backup.name}`}>
                        {verifying === backup.name ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />} Check
                      </Button>
                      <Button variant="ghost" size="sm" disabled={downloading === backup.name} onClick={() => void download(backup.name)} aria-label={`Download ${backup.name}`}>
                        {downloading === backup.name ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />} Download
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
