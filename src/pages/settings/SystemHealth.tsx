import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { authHeaders } from '../../lib/api';
import { SettingsPanelHeader, useSchoolDateTime } from './SettingsPanel';

type HealthStatus = 'ok' | 'warning' | 'error';

interface HealthCheck {
  id: string;
  label: string;
  status: HealthStatus;
  detail: string;
  required: boolean;
}

interface HealthResponse {
  status: HealthStatus;
  checkedAt: string;
  checks: HealthCheck[];
  backups: {
    total: number;
    newestDatabase: string | null;
    offsiteConfigured: boolean;
  };
}

const STATUS_TEXT: Record<HealthStatus, { label: string; tone: string }> = {
  ok: { label: 'Working', tone: 'text-success' },
  warning: { label: 'Needs attention', tone: 'text-warning' },
  error: { label: 'Not working', tone: 'text-destructive' },
};

const SUMMARY: Record<HealthStatus, string> = {
  ok: 'Everything the school needs is working.',
  warning: 'The school can work normally. Some optional tools are not available.',
  error: 'A required part of the system is not working. Contact the server operator.',
};

function StatusIcon({ status }: { status: HealthStatus }) {
  const className = `size-5 shrink-0 ${STATUS_TEXT[status].tone}`;
  if (status === 'ok') return <CheckCircle2 className={className} aria-hidden="true" />;
  if (status === 'warning') return <AlertTriangle className={className} aria-hidden="true" />;
  return <XCircle className={className} aria-hidden="true" />;
}

export default function SystemHealth() {
  const formatDateTime = useSchoolDateTime();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch('/api/system/health', { headers: authHeaders() });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && !data.checks) throw new Error(data.error || 'The health check did not respond.');
      setHealth(data);
    } catch (error: any) {
      setLoadError(error.message || 'The health check did not respond.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadHealth(); }, [loadHealth]);

  const passed = health?.checks.filter((check) => check.status === 'ok').length ?? 0;

  return (
    <div>
      <SettingsPanelHeader
        title="System health"
        description="Live checks of the database, storage folders, backup tools, media tools and email."
        actions={<Button variant="outline" onClick={() => void loadHealth()} disabled={loading}><RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> {loading ? 'Checking…' : 'Check again'}</Button>}
      />

      <div className="space-y-6 px-5 py-6 sm:px-7">
        {loadError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 border border-destructive/40 p-4 text-sm">
            <p className="text-destructive">{loadError}</p>
            <Button variant="outline" size="sm" onClick={() => void loadHealth()}>Try again</Button>
          </div>
        )}

        {health && (
          <div className="flex items-start gap-3 border border-border p-4" role="status">
            <StatusIcon status={health.status} />
            <div>
              <p className="font-semibold text-foreground">{SUMMARY[health.status]}</p>
              <p className="mt-1 text-xs text-muted-foreground">Checked {formatDateTime(health.checkedAt)}</p>
            </div>
          </div>
        )}

        {health && (
          <dl className="grid gap-px border border-border bg-border sm:grid-cols-3">
            <div className="bg-card p-4">
              <dt className="text-xs text-muted-foreground">Checks passed</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">{passed} of {health.checks.length}</dd>
            </div>
            <div className="bg-card p-4">
              <dt className="text-xs text-muted-foreground">Saved backups</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">{health.backups.total}</dd>
            </div>
            <div className="bg-card p-4">
              <dt className="text-xs text-muted-foreground">Off-site copy</dt>
              <dd className="mt-1 text-lg font-semibold text-foreground">{health.backups.offsiteConfigured ? 'Set up' : 'Not set up'}</dd>
            </div>
          </dl>
        )}

        <ul className="divide-y divide-border border border-border">
          {loading && !health && <li className="p-8 text-center text-sm text-muted-foreground" role="status">Running checks…</li>}
          {health?.checks.map((check) => (
            <li key={check.id} className="flex items-start gap-3 bg-card p-4">
              <StatusIcon status={check.status} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <p className="font-medium text-foreground">{check.label}</p>
                  <span className={`text-xs font-medium ${STATUS_TEXT[check.status].tone}`}>{STATUS_TEXT[check.status].label}</span>
                  {!check.required && <span className="text-xs text-muted-foreground">· Optional</span>}
                </div>
                <p className="mt-1 break-words font-mono text-xs text-muted-foreground">{check.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
