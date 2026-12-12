import { useState } from 'react';
import { Link } from 'react-router';
import { Play, CheckCircle2, CheckSquare, Square } from 'lucide-react';
import { videoWatchPercent } from '../../../shared/videoProgress';
import { formatDuration, autoGenerateThumbnail } from '../../lib/video';
import { lessonDate, lessonDueDate } from '../../lib/video/catalog';
import type { VideoLesson, VideoProgress } from '../../lib/video/types';
import { VideoLessonMenu } from './VideoLessonMenu';

interface VideoCardProps {
  video: VideoLesson;
  progress?: VideoProgress;
  selected?: boolean;
  busy?: boolean;
  onSelect?: () => void;
  onDelete?: () => void;
}

export function VideoCard({ video, progress, selected, busy, onSelect, onDelete }: VideoCardProps) {
  const thumbnail = autoGenerateThumbnail(video.videoUrl, video.thumbnailUrl || undefined);
  const [failedThumbnail, setFailedThumbnail] = useState<string | null>(null);
  const hasThumbnail = thumbnail && failedThumbnail !== thumbnail;
  const completed = progress?.isCompleted;
  const percent = videoWatchPercent(progress?.currentPosition ?? 0, video.duration, completed);
  const resume = progress?.resumePosition ?? progress?.currentPosition ?? 0;
  const link = '/videos/' + video.id;
  const audience = [video.subjectName, video.className, video.visibility === 'TEACHERS_ONLY' && 'Teachers only'].filter(
    Boolean,
  );
  const status = video.status === 'PUBLISHED' ? '' : video.status === 'DRAFT' ? 'Draft' : 'Archived';
  return (
    <article
      className={`group flex min-w-0 flex-col overflow-hidden rounded-sm border bg-card text-card-foreground ${selected ? 'border-primary ring-1 ring-primary' : 'border-border'}`}
    >
      <div className={`relative overflow-hidden bg-slate-900 ${hasThumbnail ? 'aspect-video' : 'h-24'}`}>
        <Link
          to={link}
          aria-label={`Watch ${video.title}`}
          className="block h-full w-full focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-white"
        >
          {hasThumbnail && (
            <img
              src={thumbnail}
              alt=""
              width={480}
              height={270}
              loading="lazy"
              className="h-full w-full object-cover"
              onError={() => setFailedThumbnail(thumbnail)}
            />
          )}
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-11 items-center justify-center rounded-full border border-white/30 bg-black/70 text-white transition-colors group-hover:bg-black/90">
              <Play className="ml-0.5 size-5 fill-current" />
            </span>
          </span>
          {!!video.duration && (
            <span className="absolute bottom-3 right-3 rounded-sm bg-black/85 px-2 py-1 text-xs font-medium tabular-nums text-white">
              {formatDuration(video.duration)}
            </span>
          )}
          {status && (
            <span className="absolute right-3 top-3 rounded-sm bg-card px-2 py-1 text-xs font-semibold text-card-foreground">
              {status}
            </span>
          )}
        </Link>
        {onSelect && (
          <button
            type="button"
            disabled={busy}
            aria-label={`Select ${video.title}`}
            aria-pressed={selected}
            onClick={onSelect}
            className="absolute left-3 top-3 flex size-9 items-center justify-center rounded-sm border border-white/40 bg-black/75 text-white focus-visible:outline-2 focus-visible:outline-white aria-pressed:bg-action-solid"
          >
            {selected ? <CheckSquare className="size-4" /> : <Square className="size-4" />}
          </button>
        )}
        {percent > 0 && (
          <div
            className="absolute inset-x-0 bottom-0 h-1 bg-muted"
            role="progressbar"
            aria-label={`Watch progress for ${video.title}`}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full bg-action-solid" style={{ width: `${percent}%` }} />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4 [overflow-wrap:anywhere]">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 font-semibold leading-snug">
            <Link to={link} className="line-clamp-2 hover:underline">
              {video.title}
            </Link>
          </h2>
          {onDelete && <VideoLessonMenu video={video} disabled={busy} onDelete={onDelete} />}
        </div>
        {audience.length > 0 && <p className="text-sm font-medium text-muted-foreground">{audience.join(' · ')}</p>}
        {video.description && (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{video.description}</p>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-sm font-medium empty:hidden">
          {completed ? (
            <span className="inline-flex items-center gap-1 text-academic-teal">
              <CheckCircle2 className="size-4" />
              {video.isRequired ? 'Required · Completed' : 'Completed'}
            </span>
          ) : (
            <>
              {video.isRequired && (
                <span className="text-amber-800 dark:text-amber-300">
                  Required{video.dueDate && ' · ' + lessonDueDate(video.dueDate)}
                </span>
              )}
              {resume > 0 && (
                <Link className="text-academic-teal hover:underline" to={link}>
                  Continue watching · {formatDuration(resume)}
                </Link>
              )}
              {percent > 0 && <span className="text-muted-foreground tabular-nums">{percent}% watched</span>}
            </>
          )}
        </div>
      </div>
      <footer className="flex flex-wrap justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">{video.uploadedByName}</span>
        <time dateTime={video.createdAt}>{lessonDate(video.createdAt)}</time>
      </footer>
    </article>
  );
}
