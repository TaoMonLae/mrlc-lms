import { useEffect, useState } from 'react';
import { apiGet } from '../../lib/api';

type ExamDates<T> = (data: T) => (string | null | undefined)[];

export function useStudentExamData<T>(path: string, dates?: ExamDates<T>) {
  const [result, setResult] = useState<{ path: string; data: T } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const requestedAt = Date.now();
    let timer: number | undefined;
    setLoading(true);
    setFailed(false);
    apiGet<T>(path, { signal: controller.signal, timeoutMs: 20000 })
      .then(response => {
        if (controller.signal.aborted) return;
        if (response == null) throw new Error('Missing exam data');
        const next = dates?.(response).reduce((earliest, value) => {
          const time = value ? Date.parse(value) : NaN;
          return time >= requestedAt ? Math.min(earliest, time) : earliest;
        }, Infinity);
        if (next && Number.isFinite(next)) {
          timer = window.setTimeout(() => setRevision(n => n + 1), Math.min(Math.max(0, next - Date.now()) + 100, 2147483647));
        }
        setResult({ path, data: response });
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [path, dates, revision]);

  const data = result?.path === path ? result.data : null;
  return { data, loading: loading || (!data && !failed), failed, reload: () => setRevision(n => n + 1) };
}
