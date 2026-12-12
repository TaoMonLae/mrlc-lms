import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { apiGet } from '../../lib/api';
import { SCHOOL_TIME_ZONE } from '../../../shared/schoolTime';
import type { Announcement } from './AnnouncementsList';

const labels = { ALL: 'Everyone', TEACHERS: 'Teachers', STUDENTS: 'Students', CLASS: 'Specific class' };
const date = new Intl.DateTimeFormat('en-GB', { timeZone: SCHOOL_TIME_ZONE, dateStyle: 'medium' });

export const displayDate = (value: string) => date.format(new Date(value));
export const audienceName = (item: Announcement) =>
  item.audience === 'CLASS' && item.className ? item.className : labels[item.audience];

export function visibility(item: Announcement, now: number) {
  if (item.status === 'ARCHIVED') return 'Archived';
  if (item.expiresAt && Date.parse(item.expiresAt) <= now) return 'Expired';
  return 'Active';
}

export function useAnnouncements<T>(path: string) {
  const [response, setResponse] = useState<{ path: string; data: T }>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    apiGet<T>(path, { signal: controller.signal, timeoutMs: 15000 })
      .then(data => { if (!controller.signal.aborted) setResponse({ path, data }); })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.status === 404 ? 'Announcement unavailable.' : 'Could not load announcements. Check your connection and try again.');
      });
    return () => controller.abort();
  }, [path, revision]);

  const fallback = error ? (
    <div className="space-y-3 py-8" role="alert">
      <p>{error}</p>
      <button className="mr-5 text-primary underline" onClick={() => setRevision(n => n + 1)}>Try again</button>
      {path !== '/api/announcements' && <Link className="underline" to="/announcements">All announcements</Link>}
    </div>
  ) : <p className="py-8 text-muted-foreground" role="status">Loading announcements…</p>;
  return {
    data: response?.path === path ? response.data : undefined, fallback,
    update: (change: (data: T) => T) => setResponse(current => current?.path === path ? { path, data: change(current.data) } : current),
  };
}
