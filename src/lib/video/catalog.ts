import { schoolDateKey, SCHOOL_TIME_ZONE } from '../../../shared/schoolTime';
import type { VideoLesson, VideoProgress } from './types';

export const emptyFilters = { query: '', subject: '', group: '', status: '' };
export type VideoFilters = typeof emptyFilters;

export function watchStatus(progress?: VideoProgress) {
  if (progress?.isCompleted) return 'Completed';
  return progress && (progress.currentPosition > 0 || progress.resumePosition > 0) ? 'In progress' : 'Not started';
}

export function filterLessons(
  videos: VideoLesson[],
  filters: VideoFilters,
  progress: Record<string, VideoProgress>,
  student: boolean,
) {
  const words = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = videos.filter((video) => {
    if (student && (video.status !== 'PUBLISHED' || video.visibility === 'TEACHERS_ONLY')) return false;
    if (filters.subject && video.subjectName !== filters.subject) return false;
    if (filters.group && video.className !== filters.group) return false;
    const status = student ? watchStatus(progress[video.id]) : video.status;
    if (filters.status === 'Required' ? !video.isRequired : filters.status && filters.status !== status) return false;
    const text = [video.title, video.description, video.uploadedByName, video.subjectName, video.className]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
  if (!student) return filtered;
  const priority = (video: VideoLesson) => {
    const status = watchStatus(progress[video.id]);
    if (status === 'Completed') return 3;
    if (status === 'In progress') return 0;
    return video.isRequired ? 1 : 2;
  };
  return filtered.sort((a, b) => {
    const rank = priority(a);
    const difference = rank - priority(b);
    if (difference) return difference;
    if (rank === 0) return progress[b.id].lastWatchedAt.localeCompare(progress[a.id].lastWatchedAt);
    if (rank === 1) return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
    return 0;
  });
}

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: SCHOOL_TIME_ZONE,
});
export const lessonDate = (date: string) => dateFormat.format(new Date(date));

export function lessonDueDate(date: string, today = schoolDateKey()) {
  const day = schoolDateKey(new Date(date));
  if (day === today) return 'Due today';
  return (day < today ? 'Past due · ' : 'Due ') + lessonDate(date);
}
