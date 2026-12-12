import { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { Plus, Search, Video, Trash2, CheckSquare, Square, Archive, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { VideoCard } from '../../components/video/VideoCard';
import { VideoPlaylists } from '../../components/video/VideoPlaylists';
import { EmptyState } from '../../components/ui/empty-state';
import { LoadError } from '../../components/ui/load-error';
import { usePermissions } from '../../lib/permissions';
import { apiGet, apiSend } from '../../lib/api';
import { useAllVideoProgress } from '../../hooks/useVideoProgress';
import { emptyFilters, filterLessons, type VideoFilters } from '../../lib/video/catalog';
import type { VideoLesson } from '../../lib/video/types';

function LessonFilter({
  label,
  values,
  value,
  onChange,
  disabled,
}: {
  label: string;
  values: string[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label={label} className="h-10 w-full min-w-0 flex-1 sm:w-40 sm:flex-none">
        <SelectValue className="truncate" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="">{label}</SelectItem>
        {values.map((option) => (
          <SelectItem key={option} value={option}>
            {label === 'All statuses' ? option[0] + option.slice(1).toLowerCase() : option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const lessonCount = (count: number) => count + (count === 1 ? ' lesson' : ' lessons');
const options = (names: string[]) => [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b));

export default function VideoList() {
  const { user, isAdmin, isTeacher, isStudent } = usePermissions();
  const [filters, setFilters] = useState(emptyFilters);
  const [videos, setVideos] = useState<VideoLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<VideoLesson[]>([]);
  const [busy, setBusy] = useState(false);
  const progress = useAllVideoProgress(isStudent);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    setLoading(true);
    const load = async () => {
      try {
        const rows = await apiGet<VideoLesson[]>('/api/videos', { signal, timeoutMs: 20000 });
        if (!Array.isArray(rows)) throw new Error('Invalid video list');
        if (rows.some((row) => row.thumbnailUrl?.startsWith('/uploads/videos/'))) {
          await apiSend(
            '/api/videos/media-session',
            'POST',
            {},
            { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) },
          ).catch(() => undefined);
        }
        if (!signal.aborted) setVideos(rows);
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    };
    load();
    return () => controller.abort();
  }, [revision]);

  const updateFilters = (changes: Partial<VideoFilters>) => {
    setFilters((previous) => ({ ...previous, ...changes }));
    setSelectedIds([]);
  };
  const filtered = filterLessons(videos, filters, progress.progressMap, isStudent);
  const canManage = (video: VideoLesson) => isAdmin || (isTeacher && video.uploadedById === user?.id);
  const editable = filtered.filter(canManage);
  const selected = editable.filter((v) => selectedIds.includes(v.id));
  const allSelected = editable.length > 0 && selected.length === editable.length;
  const subjects = options(videos.map((v) => v.subjectName));
  const classes = options(videos.map((v) => v.className));
  const active = Object.values(filters).some(Boolean);

  const apply = async (action: 'ARCHIVED' | 'PUBLISHED' | 'DELETE', rows: VideoLesson[]) => {
    if (busy || !rows.length) return;
    setBusy(true);
    const results = await Promise.allSettled(
      rows.map((video) => {
        const path = '/api/videos/' + video.id;
        return action === 'DELETE' ? apiSend(path, 'DELETE') : apiSend(path, 'PUT', { status: action });
      }),
    );
    const succeeded = new Set(rows.filter((_, i) => results[i].status === 'fulfilled').map((v) => v.id));
    const failedIds = rows.filter((v) => !succeeded.has(v.id)).map((v) => v.id);
    setVideos((previous) =>
      action === 'DELETE'
        ? previous.filter((v) => !succeeded.has(v.id))
        : previous.map((v) => (succeeded.has(v.id) ? { ...v, status: action } : v)),
    );
    setSelectedIds(failedIds);
    setDeleting([]);
    setBusy(false);
    const verb = action === 'ARCHIVED' ? 'archived' : action === 'PUBLISHED' ? 'published' : 'deleted';
    if (failedIds.length)
      toast.error(lessonCount(failedIds.length) + ' could not be ' + verb + '. Review the selection and try again.');
    else toast.success(lessonCount(succeeded.size) + ' ' + verb);
  };

  return (
    <div className="min-w-0 space-y-5 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Video Lessons</h1>
        {(isAdmin || isTeacher) && (
          <Button render={<Link to="/videos/new" />} nativeButton={false}>
            <Plus />
            Add Video
          </Button>
        )}
      </header>

      {loading ? (
        <p role="status" className="py-8 text-sm text-muted-foreground">
          Loading video lessons…
        </p>
      ) : failed ? (
        <LoadError
          message="Video lessons couldn’t load. Check your connection and retry."
          onRetry={() => setRevision((r) => r + 1)}
        />
      ) : videos.length === 0 ? (
        <EmptyState
          icon={Video}
          title="No lessons yet"
          description={
            isStudent
              ? 'Lessons will appear here when your teachers publish them.'
              : 'Add a video to start your collection.'
          }
        />
      ) : (
        <>
          <VideoPlaylists videos={videos} />
          {progress.error && (
            <LoadError message="Watch history couldn’t load. You can still open lessons." onRetry={progress.retry} />
          )}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full min-w-0 sm:w-auto sm:flex-[1_1_15rem]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  aria-label="Search video lessons"
                  placeholder="Search lessons or teachers"
                  className="px-9"
                  disabled={busy}
                  value={filters.query}
                  onChange={(e) => updateFilters({ query: e.target.value })}
                />
                {filters.query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    className="absolute inset-y-0 right-0 grid w-9 place-items-center"
                    disabled={busy}
                    onClick={() => updateFilters({ query: '' })}
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              {classes.length > 0 && !isStudent && (
                <LessonFilter
                  label="All classes"
                  values={classes}
                  value={filters.group}
                  disabled={busy}
                  onChange={(group) => updateFilters({ group })}
                />
              )}
              {subjects.length > 0 && (
                <LessonFilter
                  label="All subjects"
                  values={subjects}
                  value={filters.subject}
                  disabled={busy}
                  onChange={(subject) => updateFilters({ subject })}
                />
              )}
              <LessonFilter
                label={isStudent ? 'All lessons' : 'All statuses'}
                values={
                  isStudent
                    ? ['Required', 'In progress', 'Not started', 'Completed']
                    : ['PUBLISHED', 'DRAFT', 'ARCHIVED']
                }
                value={filters.status}
                disabled={busy || progress.loading || progress.error}
                onChange={(status) => updateFilters({ status })}
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <p role="status" className="py-2 tabular-nums text-muted-foreground">
                {lessonCount(filtered.length)}
                {progress.loading && ' · Loading progress…'}
              </p>
              {active && (
                <Button
                  variant="link"
                  size="sm"
                  className="px-0"
                  disabled={busy}
                  onClick={() => updateFilters(emptyFilters)}
                >
                  Clear filters
                </Button>
              )}
              {editable.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={allSelected}
                  className="ml-auto flex min-h-10 items-center gap-2 font-medium"
                  onClick={() => setSelectedIds(allSelected ? [] : editable.map((v) => v.id))}
                >
                  {allSelected ? <CheckSquare className="size-4" /> : <Square className="size-4" />}
                  {allSelected ? 'Deselect all' : isTeacher ? 'Select my lessons' : 'Select all'}
                </button>
              )}
            </div>
            {selected.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-sm border border-border bg-muted p-3">
                <span role="status" className="mr-auto text-sm font-medium">
                  {selected.length} selected{busy && ' · Saving…'}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || selected.every((v) => v.status === 'PUBLISHED')}
                  onClick={() => apply('PUBLISHED', selected)}
                >
                  Publish
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || selected.every((v) => v.status === 'ARCHIVED')}
                  onClick={() => apply('ARCHIVED', selected)}
                >
                  <Archive />
                  Archive
                </Button>
                <Button size="sm" variant="destructive" disabled={busy} onClick={() => setDeleting(selected)}>
                  <Trash2 />
                  Delete
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelectedIds([])}>
                  Cancel
                </Button>
              </div>
            )}
          </div>
          {filtered.length === 0 ? (
            <EmptyState title="No matching lessons" description="Try another title or change your filters." />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-5">
              {filtered.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  progress={progress.progressMap[video.id]}
                  busy={busy}
                  selected={selectedIds.includes(video.id)}
                  onSelect={
                    canManage(video)
                      ? () =>
                          setSelectedIds((ids) =>
                            ids.includes(video.id) ? ids.filter((id) => id !== video.id) : [...ids, video.id],
                          )
                      : undefined
                  }
                  onDelete={canManage(video) ? () => setDeleting([video]) : undefined}
                />
              ))}
            </div>
          )}
        </>
      )}
      <Dialog
        open={deleting.length > 0}
        onOpenChange={(open) => {
          if (!busy && !open) setDeleting([]);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="[overflow-wrap:anywhere]">
              Delete {deleting.length === 1 ? '“' + deleting[0].title + '”' : lessonCount(deleting.length)}?
            </DialogTitle>
            <DialogDescription>
              Students will lose access to the lessons, notes and watch history. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setDeleting([])}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => apply('DELETE', deleting)}>
              {busy ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
