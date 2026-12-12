import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyFilters, filterLessons, lessonDueDate, watchStatus } from '../../src/lib/video/catalog';
import type { VideoLesson, VideoProgress } from '../../src/lib/video/types';

const lesson = (id: string, props: Partial<VideoLesson> = {}) =>
  ({
    id,
    title: id,
    status: 'PUBLISHED',
    visibility: 'ALL',
    ...props,
  }) as VideoLesson;

const progress = (videoId: string, props: Partial<VideoProgress>): VideoProgress => ({
  id: videoId,
  videoId,
  userId: 'student',
  currentPosition: 0,
  isCompleted: false,
  createdAt: '2026-12-10',
  updatedAt: '2026-12-10',
  lastWatchedAt: '2026-12-10',
  ...props,
});

test('student lessons prioritize recent resumes and outstanding deadlines, and hide unpublished items', () => {
  const lessons = [
    lesson('finished'),
    lesson('optional'),
    lesson('no date', { isRequired: true }),
    lesson('draft', { status: 'DRAFT' }),
    lesson('staff', { visibility: 'TEACHERS_ONLY' }),
    lesson('soon', { isRequired: true, dueDate: '2026-12-16' }),
    lesson('older'),
    lesson('newer'),
  ];
  const history = {
    older: progress('older', { currentPosition: 150, lastWatchedAt: '2026-12-11' }),
    newer: progress('newer', { currentPosition: 50, lastWatchedAt: '2026-12-12' }),
    finished: progress('finished', { isCompleted: true }),
  };
  const shown = filterLessons(lessons, emptyFilters, history, true);
  assert.deepEqual(
    shown.map((v) => v.id),
    ['newer', 'older', 'soon', 'no date', 'optional', 'finished'],
  );
  assert.equal(watchStatus(progress('empty', {})), 'Not started');
  assert.equal(watchStatus(progress('rewind', { currentPosition: 5, resumePosition: 0 })), 'In progress');
});

test('lessons match trimmed words across title, subject, class and uploader', () => {
  const row = lesson('Cave safety', { uploadedByName: 'Aye', subjectName: 'Science', className: 'Year 1' });
  const query = '   year  SCIENCE  aye   cave  ';
  assert.deepEqual(filterLessons([row], { ...emptyFilters, query }, {}, false), [row]);
  assert.deepEqual(filterLessons([row], { ...emptyFilters, query, group: 'Year 2' }, {}, false), []);
});

test('a lesson remains due through the last minute of the school day', () => {
  assert.equal(lessonDueDate('2026-12-11T16:00:00Z', '2026-12-12'), 'Due today');
  assert.equal(lessonDueDate('2026-12-12', '2026-12-13'), 'Past due · 12 Dec 2026');
});
