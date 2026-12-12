import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ShieldAlert, Trash2, Check, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { apiGet, apiSend, qs } from '../../lib/api';

interface Report {
  id: string; status: string; reason: string | null; createdAt: string;
  conversationId: string;
  message: { id: string; body: string; sender: string; createdAt: string };
}

const STATUS_STYLES: Record<string, string> = {
  OPEN: 'bg-amber-100 text-amber-700',
  ACTIONED: 'bg-rose-100 text-rose-700',
  DISMISSED: 'bg-muted text-muted-foreground',
};

export default function ChatModeration() {
  const [reports, setReports] = useState<Report[]>([]);
  const [statusFilter, setStatusFilter] = useState('OPEN');
  const [loading, setLoading] = useState(true);

  const [failure, setFailure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailure(false);
    apiGet<Report[]>(`/api/chat/reports${qs({ status: statusFilter })}`, { signal: controller.signal, timeoutMs: 15000 })
      .then(rows => { if (!controller.signal.aborted) setReports(rows); })
      .catch(() => { if (!controller.signal.aborted) setFailure(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [statusFilter, revision]);

  async function resolve(id: string, action: 'ACTIONED' | 'DISMISSED') {
    if (busy || (action === 'ACTIONED' && !window.confirm('Remove this message for everyone?'))) return;
    setBusy(true);
    try {
      await apiSend(`/api/chat/reports/${id}/resolve`, 'POST', { action });
      toast.success(action === 'ACTIONED' ? 'Message removed' : 'Report dismissed');
      reload();
    } catch (err: any) {
      toast.error(err.message || 'Could not resolve report');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link to="/chat" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to chat
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-amber-100 p-2 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"><ShieldAlert className="h-5 w-5" /></div>
          <h1 className="text-xl font-semibold text-foreground">Chat moderation</h1>
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Report status" className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="OPEN">Open</SelectItem>
            <SelectItem value="ACTIONED">Actioned</SelectItem>
            <SelectItem value="DISMISSED">Dismissed</SelectItem>
            <SelectItem value="ALL">All</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-3">
        {loading ? <p className="text-sm text-muted-foreground">Loading…</p> :
          failure ? <p role="alert">Could not load reports. <button className="text-primary underline" onClick={reload}>Try again</button></p> :
          reports.length === 0 ? <p className="rounded-lg border border-dashed border-border py-16 text-center text-sm text-muted-foreground">No reports.</p> :
          reports.map((r) => (
            <div key={r.id} className="rounded-lg border border-border p-4">
              <div className="flex flex-col items-start justify-between gap-3 lg:flex-row">
                <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{r.message.sender}</span>
                    <Badge className={STATUS_STYLES[r.status] ?? ''}>{r.status}</Badge>
                    <span className="text-xs text-muted-foreground">{format(new Date(r.message.createdAt), 'd MMM yyyy HH:mm')}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words rounded-md bg-muted/50 px-3 py-2 text-sm text-foreground">{r.message.body || 'Attachment'}</p>
                  {r.reason && <p className="mt-1 text-xs text-muted-foreground">Reason: {r.reason}</p>}
                  <Link to="/chat" state={{ conversationId: r.conversationId, messageId: r.status === 'OPEN' && r.message.body !== '(deleted)' ? r.message.id : undefined }} className="mt-2 inline-block text-sm text-primary hover:underline">Open conversation</Link>
                </div>
                {r.status === 'OPEN' && (
                  <div className="flex shrink-0 gap-2">
                    <Button disabled={busy} size="sm" variant="outline" className="text-rose-600" onClick={() => resolve(r.id, 'ACTIONED')}>
                      <Trash2 className="mr-1 h-4 w-4" /> Remove
                    </Button>
                    <Button disabled={busy} size="sm" variant="outline" onClick={() => resolve(r.id, 'DISMISSED')}>
                      <Check className="mr-1 h-4 w-4" /> Dismiss
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}
