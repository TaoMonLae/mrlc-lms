import { useCommunityFilters } from '../../hooks/useCommunityFilters';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Plus, Search, Pin, MoreVertical, Edit, Archive, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { usePermissions } from '../../lib/permissions';
import { apiSend } from '../../lib/api';
import { toast } from 'sonner';
import { audienceName, displayDate, useAnnouncements, visibility } from './announcementData';

export type AnnouncementAudience = 'ALL' | 'TEACHERS' | 'STUDENTS' | 'CLASS';
export type AnnouncementStatus = 'ACTIVE' | 'ARCHIVED';

export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  classId?: string | null;
  className?: string | null;
  pinned: boolean;
  expiresAt?: string | null;
  createdById: string | null;
  createdByName: string | null;
  status: AnnouncementStatus;
  createdAt: string;
  updatedAt: string;
}

export default function AnnouncementsList() {
  const { data, update, fallback } = useAnnouncements<Announcement[]>('/api/announcements');
  const { isAdmin, isTeacher } = usePermissions();
  const canManage = isAdmin || isTeacher;
  const { params, filter, clear } = useCommunityFilters();
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const search = params.get('q') || '';
  const query = search.trim().toLowerCase();
  const audience = params.get('audience') || '';
  const status = canManage ? params.get('status') || '' : '';
  const filtered = Boolean(search || audience || status);
  const rows = (data ?? []).filter(item => {
    const state = visibility(item, now);
    return (canManage || state === 'Active') && (!status || status === state)
      && (!audience || audience === item.audience)
      && (!query || [item.title, item.body, item.createdByName, audienceName(item)].some(field => field?.toLowerCase().includes(query)));
  }).sort((a, b) => Number(visibility(b, now) === 'Active') - Number(visibility(a, now) === 'Active')
    || Number(b.pinned) - Number(a.pinned) || Date.parse(b.createdAt) - Date.parse(a.createdAt));


  async function change(item: Announcement, remove = false) {
    if (busy || (remove && !window.confirm(`Permanently delete “${item.title}”?`))) return;
    setBusy(item.id);
    try {
      const path = `/api/announcements/${item.id}`;
      if (remove) {
        await apiSend(path, 'DELETE');
        update(items => items.filter(row => row.id !== item.id));
        toast.success('Announcement deleted');
      } else {
        const status = item.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
        const saved = await apiSend<Announcement>(path, 'PUT', { status });
        update(items => items.map(row => row.id === item.id ? saved : row));
        if (visibility(saved, Date.now()) === 'Expired') toast.info('Restored to expired announcements. Edit the expiry date to make it visible.');
        else toast.success(status === 'ARCHIVED' ? 'Announcement archived' : 'Announcement restored');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update announcement');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Announcements</h1>
        {canManage && <Button render={<Link to="/announcements/new" />}><Plus/>New announcement</Button>}
      </header>
      <div className="grid grid-cols-2 gap-3 sm:flex">
        <div className="relative col-span-2 min-w-0 sm:flex-[2_1_14rem]">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/>
          <Input type="search" aria-label="Search announcements" placeholder="Search announcements" value={search} onChange={e => filter('q', e.target.value)} className="h-11 bg-card pl-10"/>
        </div>
        <select aria-label="Audience" value={audience} onChange={e => filter('audience', e.target.value)} className="h-11 min-w-0 flex-1 only-of-type:col-span-2 rounded-md border border-input bg-card px-2 text-sm">
          <option value="">All audiences</option><option value="ALL">Everyone</option>
          <option value="TEACHERS">Teachers</option><option value="STUDENTS">Students</option><option value="CLASS">Specific class</option>
        </select>
        {canManage && <select aria-label="Status" value={status} onChange={e => filter('status', e.target.value)} className="h-11 min-w-0 flex-1 only-of-type:col-span-2 rounded-md border border-input bg-card px-2 text-sm">
          <option value="">All statuses</option><option>Active</option><option>Expired</option><option>Archived</option>
        </select>}
      </div>
      {!data ? fallback : <>
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span role="status">{rows.length} {rows.length === 1 ? 'announcement' : 'announcements'}</span>
          {filtered && <button className="text-primary underline underline-offset-4" onClick={clear}>Clear filters</button>}
        </div>
        <section aria-label="School announcements" className="divide-y divide-border rounded-lg border border-border bg-card">
          {!rows.length && <p className="p-8 text-center">{filtered ? 'No matching announcements. Try another search or clear the filters.' : 'No announcements yet.'}</p>}
          {rows.map(item => {
            const state = visibility(item, now);
            const path = `/announcements/${item.id}`;
            return (
              <article key={item.id} className="flex items-start gap-2 p-4 sm:p-5">
                <div className="min-w-0 flex-1 space-y-1.5 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    {item.pinned && state === 'Active' && <span className="inline-flex items-center gap-1 font-semibold text-primary"><Pin size={14}/>Pinned</span>}
                    {state !== 'Active' && <strong>{state}</strong>}
                    <span>{audienceName(item)}</span>
                    <time dateTime={item.createdAt}>{displayDate(item.createdAt)}</time>
                  </div>
                  <h2 className="text-lg font-semibold leading-snug">
                    <Link className="hover:text-primary hover:underline" to={path} state={{ filters: params.toString() }}>{item.title}</Link>
                  </h2>
                  <p className="line-clamp-2 text-sm leading-relaxed">{item.body}</p>
                  <p className="text-sm text-muted-foreground">{item.createdByName || 'School office'}{item.expiresAt && state === 'Active' && ` · Through ${displayDate(item.expiresAt)}`}</p>
                </div>
                {canManage && <DropdownMenu>
                  <DropdownMenuTrigger aria-label={`Actions for ${item.title}`} render={<Button variant="ghost" size="icon" disabled={Boolean(busy)} className="size-10"/>} nativeButton><MoreVertical/></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem render={<Link to={path + '/edit'}/>}><Edit/>Edit</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => change(item)}><Archive/>{item.status === 'ARCHIVED' ? 'Restore' : 'Archive'}</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => change(item, true)} className="text-destructive"><Trash2/>Delete</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>}
              </article>
            );
          })}
        </section>
      </>}
    </div>
  );
}
