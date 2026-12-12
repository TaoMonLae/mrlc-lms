import { useEffect, useMemo, useState } from 'react';
import { apiGet } from '../../lib/api';

type Option = { id: string; name: string };
type ClassSubjects = { subjects?: { subject?: Option }[]; exams?: { subject?: Option }[] };

export function useGradeQuery<T>(url: string | null) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ url: string; revision: number; data: T | null; error: string }>();
  const current = result && result.url === url && result.revision === revision ? result : null;

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiGet<T>(url, { signal, timeoutMs: 20000 })
      .then((data) => {
        if (!signal.aborted) setResult({ url, revision, data, error: '' });
      })
      .catch((error) => {
        if (!signal.aborted)
          setResult({ url, revision, data: null, error: error.message || 'Could not load data.' });
      });
    return () => controller.abort();
  }, [url, revision]);

  return {
    data: current?.data ?? null,
    loading: Boolean(url && !current),
    error: current?.error || '',
    reload: () => setRevision((n) => n + 1),
    update: (change: (data: T) => T) =>
      setResult((prev) =>
        prev?.url === url && prev.revision === revision && prev.data != null
          ? { ...prev, data: change(prev.data) }
          : prev,
      ),
  };
}

export function useGradeClasses() {
  const classes = useGradeQuery<Option[]>('/api/classes');
  const [selection, setClassId] = useState('');
  const classId = selection || classes.data?.[0]?.id || '';
  return { classes: classes.data ?? [], classId, setClassId, classQuery: classes };
}

export function useGradebookScope() {
  const scope = useGradeClasses();
  const { classId } = scope;
  const [subjectId, setSubjectId] = useState('all');
  const details = useGradeQuery<ClassSubjects>(classId ? `/api/classes/${classId}` : null);
  const subjects = useMemo(() => {
    const options = new Map<string, Option>();
    for (const { subject } of [...(details.data?.subjects || []), ...(details.data?.exams || [])]) {
      if (subject?.id) options.set(subject.id, subject);
    }
    return Array.from(options.values());
  }, [details.data]);
  const params = new URLSearchParams({ classId, ...(subjectId === 'all' ? {} : { subjectId }) });
  return {
    ...scope,
    subjects,
    subjectId,
    setSubjectId,
    details,
    params,
    setClassId: (id: string) => {
      scope.setClassId(id);
      setSubjectId('all');
    },
  };
}
