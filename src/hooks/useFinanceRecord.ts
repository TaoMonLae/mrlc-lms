import { useEffect, useState } from 'react';
import { apiGet } from '../lib/api';

export function useFinanceRecord<T>(path: string) {
  const [record, setRecord] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiGet<T>(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setRecord(result); })
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, revision]);
  return { record, setRecord, loading, error, reload: () => setRevision(value => value + 1) };
}
