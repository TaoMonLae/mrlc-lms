import { Link, useLocation, useParams } from 'react-router';
import { ArrowLeft, Copy, Edit, Pin, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePermissions } from '../../lib/permissions';
import { toast } from 'sonner';
import { audienceName, displayDate, useAnnouncements, visibility } from './announcementData';
import type { Announcement } from './AnnouncementsList';

export default function AnnouncementDetail() {
  const { id } = useParams();
  const { state } = useLocation();
  const { isAdmin, isTeacher } = usePermissions();
  const { data: item, fallback } = useAnnouncements<Announcement>(`/api/announcements/${id}`);
  if (!item) return fallback;
  const status = visibility(item, Date.now());

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link. Copy it from the address bar.');
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={{ pathname: '/announcements', search: state?.filters || '' }} className="inline-flex items-center gap-2 text-sm text-primary hover:underline"><ArrowLeft size={16}/>Announcements</Link>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={copyLink}><Copy/>Copy link</Button>
          <Button variant="outline" onClick={() => window.print()}><Printer/>Print</Button>
          {(isAdmin || isTeacher) && <Button render={<Link to={`/announcements/${id}/edit`}/>}><Edit/>Edit</Button>}
        </div>
      </div>
      <article className="rounded-lg border border-border bg-card p-5 [overflow-wrap:anywhere] sm:p-9">
        <header className="space-y-3 border-b border-border pb-5">
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            {status !== 'Active' ? <strong>{status}</strong> : item.pinned && <span className="inline-flex items-center gap-1 font-semibold text-primary"><Pin size={14}/>Pinned</span>}
            <span>{item.audience === 'CLASS' ? `For ${audienceName(item)}` : audienceName(item)}</span>
            {item.expiresAt && <span>{status === 'Expired' ? 'Expired' : 'Through'} {displayDate(item.expiresAt)}</span>}
          </div>
          <h1 className="text-2xl font-semibold leading-snug sm:text-3xl">{item.title}</h1>
          <p className="text-sm text-muted-foreground">{item.createdByName || 'School office'} · <time dateTime={item.createdAt}>{displayDate(item.createdAt)}</time></p>
        </header>
        <p className="mt-6 whitespace-pre-wrap leading-relaxed">{item.body}</p>
      </article>
    </div>
  );
}
