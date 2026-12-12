import { useEffect, useState } from 'react';
import { apiGet } from '../lib/api';

export function useRequest<T>(path?: string, timeoutMs = 30000) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ path: string; version: number; data?: T; error?: string }>();
  useEffect(() => {
    setResult(undefined);
    if (!path) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiGet<T>(path, { signal, timeoutMs })
      .then((data) => {
        if (!signal.aborted) setResult({ path, version, data });
      })
      .catch((error) => {
        if (!signal.aborted)
          setResult({ path, version, error: error.message || 'Check your connection and try again.' });
      });
    return () => controller.abort();
  }, [path, version, timeoutMs]);

  const current = path && result?.path === path && result.version === version ? result : undefined;
  return { data: current?.data, error: current?.error, retry: () => setVersion((v) => v + 1) };
}
