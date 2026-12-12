import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyStudyPlan, recommendIntervention } from '../../shared/languageQuestStudy';
import { sameLesson } from '../../src/lib/languageQuestSessions';
import type { LanguageQuestLessonPayload } from '../../src/types/languageQuest';

const activity = { newAnswers: 0, reviews: 1, weak: 3, due: 6, day: '2026-12-13' };
const next = { title: 'Next', path: 'lessons/next' };
const resume = { title: 'Resume', path: 'lessons/current', reason: 'Quiz' };
const now = new Date('2026-12-13T01:00:00Z');
const previous = new Date('2026-12-01T01:00:00Z');
const attempt = {
  completed: false, attempts: 2, wrongAttempts: 2, lastAttemptAt: now,
  challenge: { type: 'DICTATION', lesson: { title: 'Greetings' } },
};

test('daily plan prioritizes refills and interruptions and respects review goals', () => {
  assert.deepEqual(dailyStudyPlan(activity, 0, next, resume).map(item => item.path),
    ['heart-refill', resume.path, 'mastery?mode=weak', 'mastery?mode=chain']);
  assert.deepEqual(dailyStudyPlan({ ...activity, weak: 0, reviews: 3, newAnswers: 5 }, 3, next), []);
  assert.equal(dailyStudyPlan({ ...activity, weak: 0, due: 0 }, 4, next)[0].path, next.path);
});

test('recommendations respect joining dates and completed work', () => {
  assert.equal(recommendIntervention([], now, now), null);
  assert.match(recommendIntervention([], previous, now)!.evidence, /past week/);
  assert.equal(recommendIntervention([{ ...attempt, completed: true }], previous, now), null);
  assert.match(recommendIntervention([attempt], previous, now)!.action, /recording/);
  assert.match(recommendIntervention(Array(3).fill({ ...attempt, completed: true }), now, now)!.action, /Weak Areas/);
});

test('checkpoints survive option reshuffles but reject content revisions', () => {
  const options = [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }];
  const lesson = { id: 'one', revision: 'first', course: { id: 'course' }, challenges: [{ id: 'q', type: 'SELECT', question: 'Q', options }] } as LanguageQuestLessonPayload;
  const shuffled = { ...lesson, challenges: [{ ...lesson.challenges[0], options: [...lesson.challenges[0].options].reverse() }] };
  assert(sameLesson(lesson, shuffled));
  assert(!sameLesson(lesson, { ...shuffled, revision: 'new' }));
  assert(!sameLesson(lesson, { ...lesson, challenges: [] }));
});

test('public learners can report a question but cannot enter the review queue or teacher preview', async () => {
  const { isExternalLearnerApiRequestAllowed: allowed } = await import('../../shared/externalLearnerAccess');
  assert(allowed('POST', '/api/language-quest/challenges/q/report'));
  assert(!allowed('GET', '/api/language-quest/manage/reports'));
  assert(!allowed('POST', '/api/language-quest/manage/preview'));
});
