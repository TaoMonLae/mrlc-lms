import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ApiError, apiGet, apiSend } from '../../lib/api';

export type FocusRow = {
  id: string;
  studentName: string;
  className: string;
  startedAt: string;
  endsAt: string;
  lastHeartbeatAt: string | null;
  isFocused: boolean;
  presentationMode: 'KIOSK' | 'FULLSCREEN' | 'WEB_APP' | 'BROWSER';
  releaseRequestedAt: string | null;
  events: { id: string; type: string; createdAt: string }[];
};

export type FocusAction = 'release' | 'deny' | 15 | -15;

export function useFocusMonitor() {
  const [rows, setRows] = useState<FocusRow[]>([]);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (read.current || write.current) return;
    const controller = new AbortController();
    read.current = controller;
    setLoading(true);
    try {
      const sessions = await apiGet<FocusRow[]>('/api/focus/monitor', {
        signal: controller.signal,
        timeoutMs: 9000,
      });
      if (controller.signal.aborted) return;
      setRows(sessions);
      setLastUpdated(Date.now());
      setLoadError('');
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        setRows([]);
        setLastUpdated(null);
      }
      setLoadError(error instanceof Error ? error.message : 'Could not load focus sessions.');
    } finally {
      if (read.current === controller) {
        read.current = null;
        setLoading(false);
        setNow(Date.now());
      }
    }
  }, []);

  useEffect(() => {
    const poll = () => {
      if (!document.hidden) void refresh();
    };
    poll();
    const timer = window.setInterval(poll, 10_000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
      read.current?.abort();
      write.current?.abort();
      read.current = write.current = null;
    };
  }, [refresh]);

  async function update(row: FocusRow, action: FocusAction) {
    if (saving || write.current || loadError) return;
    read.current?.abort();
    read.current = null;
    setLoading(false);
    const controller = new AbortController();
    write.current = controller;
    setSaving(row.id);
    setActionError('');
    const timer = window.setTimeout(() => controller.abort(), 15_000);
    const path = `/api/focus/sessions/${encodeURIComponent(row.id)}`;
    const options = { signal: controller.signal };
    try {
      if (typeof action === 'number') {
        await apiSend(`${path}/time`, 'PATCH', { deltaMinutes: action, expectedEndsAt: row.endsAt }, options);
        toast.success(`${row.studentName}: ${action > 0 ? 'added' : 'removed'} 15 minutes.`);
      } else {
        await apiSend(
          `${path}/${action}`,
          'POST',
          {
            expectedEndsAt: row.endsAt,
            expectedReleaseRequestedAt: row.releaseRequestedAt,
          },
          options,
        );
        toast.success(
          `${row.studentName}: ${action === 'deny' ? 'release request declined' : 'focus session ended'}.`,
        );
      }
    } catch (error) {
      if (write.current !== controller) return;
      const reason =
        error instanceof ApiError
          ? error.message
          : 'Could not confirm the change. Check the session before trying again.';
      const message = `${row.studentName}: ${reason}`;
      setActionError(message);
      toast.error(message);
    } finally {
      window.clearTimeout(timer);
      if (write.current === controller) {
        write.current = null;
        await refresh();
        setSaving(null);
      }
    }
  }

  return {
    rows,
    now,
    lastUpdated,
    loading,
    saving,
    loadError,
    actionError,
    refresh,
    update,
    dismissError: () => setActionError(''),
  };
}
