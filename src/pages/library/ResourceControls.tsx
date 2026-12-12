import { useState } from 'react';
import { useRequest } from '@/src/hooks/useRequest';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Copy, Download, Ellipsis, ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { apiSend, downloadAuthenticatedFile } from '@/src/lib/api';
import { usePermissions } from '@/src/lib/permissions';
import {
  isLibraryLink,
  isLibraryUpload,
  libraryAudiences,
  libraryFormats,
  type LibraryAudience,
  type LibraryFormat,
} from '@/shared/libraryResources';
import { SCHOOL_TIME_ZONE } from '@/shared/schoolTime';

export interface Resource {
  id: string;
  title: string;
  description?: string | null;
  type: LibraryFormat;
  visibility: LibraryAudience;
  classId?: string | null;
  subjectId?: string | null;
  className?: string | null;
  subjectName?: string | null;
  externalUrl?: string | null;
  uploadedById?: string | null;
  uploadedByName?: string | null;
  fileSize?: number | null;
  downloadCount: number;
  createdAt: string;
}

export const selectClass =
  'h-10 min-w-0 rounded-sm border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring';
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: SCHOOL_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function fileSize(bytes?: number | null) {
  if (!bytes) return '';
  return bytes < 1048576 ? Math.ceil(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
}

export function resourceMeta(r: Resource) {
  const date = new Date(r.createdAt);
  return [
    libraryFormats[r.type] || 'Other',
    fileSize(r.fileSize),
    r.subjectName,
    r.className || (r.classId ? 'Selected class' : 'All classes'),
    libraryAudiences[r.visibility],
    Number.isFinite(date.getTime()) && dateFormat.format(date).replaceAll(' ', '\u00a0'),
  ]
    .filter(Boolean)
    .join(' ·\u00a0');
}

export function useLibraryAccess() {
  const { isTeacher, isStudent, hasPermission, user } = usePermissions();
  const manageAll = hasPermission('manage_library');
  const own = hasPermission('manage_own_library');
  return {
    libraryPath: isTeacher ? '/teacher/library' : isStudent ? '/student/library' : '/library',
    canAdd: manageAll || own,
    canEdit: (r: Resource) => manageAll || (own && !!user && r.uploadedById === user.id),
    isStudent,
  };
}

export function BackToLibrary() {
  const { libraryPath } = useLibraryAccess();
  return (
    <Link
      className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline"
      to={libraryPath}
    >
      <ArrowLeft className="size-4" />
      Back to library
    </Link>
  );
}

export function LoadingError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
      <span>{message}</span>
      <Button variant="outline" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

export function useResource(id?: string) {
  const { data, error, retry } = useRequest<Resource>(id ? '/api/library/' + encodeURIComponent(id) : undefined, 15000);
  const invalid = data !== undefined && (!data || data.id !== id);
  return {
    resource: invalid ? null : data ?? null,
    error: invalid ? 'Could not load the selected resource.' : error ?? '',
    retry,
  };
}

export function ResourceControls({
  resource: r,
  onDeleted,
  detail = false,
}: {
  resource: Resource;
  onDeleted: () => void;
  detail?: boolean;
}) {
  const { canEdit } = useLibraryAccess();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [count, setCount] = useState(r.downloadCount || 0);
  const detailUrl = '/library/' + encodeURIComponent(r.id);
  const api = '/api' + detailUrl;
  const url = r.externalUrl || '';
  const uploaded = isLibraryUpload(url);
  const link = isLibraryLink(url);

  async function copy() {
    try {
      await navigator.clipboard.writeText(location.origin + detailUrl);
      toast.success('Resource link copied.');
    } catch {
      toast.error('Open the resource and copy its address from your browser.');
    }
  }
  async function remove() {
    if (deleting) return;
    setDeleting(true);
    try {
      await apiSend(api, 'DELETE');
      setConfirming(false);
      toast.success('Resource deleted.');
      onDeleted();
    } catch {
      toast.error('Could not delete the resource. Try again.');
    } finally {
      setDeleting(false);
    }
  }
  function track() {
    void apiSend<{ downloadCount: number }>(api + '/download', 'POST', {}, { keepalive: true })
      .then((result) => setCount(result.downloadCount))
      .catch(() => {});
  }
  async function download() {
    setDownloading(true);
    try {
      await apiSend('/api/library/media-session', 'POST', {});
      await downloadAuthenticatedFile(url, r.title + '.' + url.split('.').pop());
      track();
    } catch {
      toast.error('Could not download this file. Refresh the page and try again.');
    } finally {
      setDownloading(false);
    }
  }
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1">
      {(detail || canEdit(r)) && (uploaded || link) && (
        <span className={cn('mr-2 text-sm text-muted-foreground', !detail && 'hidden lg:inline')}>
          {count} {uploaded ? (count === 1 ? 'download' : 'downloads') : count === 1 ? 'open' : 'opens'}
        </span>
      )}
      {uploaded && (
        <Button
          className="max-sm:px-3"
          variant={detail ? 'default' : 'outline'}
          disabled={downloading}
          aria-label={'Download ' + r.title}
          onClick={download}
        >
          <Download />
          <span className={detail ? '' : 'max-sm:sr-only'}>{downloading ? 'Saving…' : 'Download'}</span>
        </Button>
      )}
      {link && (
        <a
          href={url}
          onClick={track}
          aria-label={'Open link for ' + r.title}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: detail ? 'default' : 'outline' }), 'max-sm:px-3')}
        >
          <ExternalLink />
          <span className={detail ? '' : 'max-sm:sr-only'}>Open link</span>
        </a>
      )}
      {!link && !uploaded && <span className="text-sm text-muted-foreground">Unavailable</span>}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={'Actions for ' + r.title} />}>
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {!detail && (
            <DropdownMenuItem className="min-h-10" onClick={() => navigate(detailUrl)}>
              View details
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className="min-h-10" onClick={copy}>
            <Copy />
            Copy resource link
          </DropdownMenuItem>
          {canEdit(r) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="min-h-10" onClick={() => navigate(detailUrl + '/edit')}>
                <Pencil />
                Edit resource
              </DropdownMenuItem>
              <DropdownMenuItem className="min-h-10" variant="destructive" onClick={() => setConfirming(true)}>
                <Trash2 />
                Delete resource
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!deleting) setConfirming(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete resource?</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              “{r.title}” will be removed from the library{uploaded ? ' along with its file' : ''}. This cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={remove}>
              {deleting ? 'Deleting…' : 'Delete resource'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
