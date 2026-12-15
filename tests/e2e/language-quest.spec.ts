import { expect, test, type Locator, type Page } from '@playwright/test';
import { CURRENT_RELEASE } from '../../src/data/releases';
import { languageQuestRewardProgress } from '../../shared/languageQuestRewards';

const user = { id: 'learner', firstName: 'Sample', lastName: 'Student', role: 'STUDENT', isActive: true, email: 'student@example.test', mfaEnabled: true, cursorEffect: 'NONE' };
const course = { id: 'malay', title: 'Malay', language: 'Malay', accentColor: '#2457bd' };
const profile = { hearts: 5, maxHearts: 5, points: 0, currentStreak: 0, bestStreak: 0, activeCourseId: course.id, rewards: languageQuestRewardProgress(0) };
const options = ['pagi', 'malam'].map(text => ({ id: text, text, emoji: null, audioText: text }));
const challenge = { id: 'q', type: 'SELECT', question: 'Which word means morning?', explanation: 'Pagi means morning and malam means night.', completed: false, options };
const lesson = { id: 'one', title: 'Greetings', course, profile, cards: [], challenges: [challenge] };
const deck = {
  reviewsToday: 0, chainTarget: 3, dueCount: 3, weakAreaCount: 0, mode: 'due',
  cards: [1, 2, 3].map(n => ({ ...challenge, course, stage: 1, challengeId: String(n), question: 'Choose pagi for review ' + n })),
};
const result = { correct: true, correctOptionId: 'pagi', correctAnswer: 'pagi', pointsAwarded: 10, profile, unlockedRewardIds: [], intervalDays: 3 };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ user, release }) => {
    sessionStorage.setItem('auth_token', 'quest-fixture');
    sessionStorage.setItem('auth_user', JSON.stringify(user));
    localStorage.setItem(`mrlc:release-seen:${user.id}`, release);
    localStorage.setItem('lq-reduced-motion', 'true');
    localStorage.setItem('theme', 'light');
  }, { user, release: CURRENT_RELEASE.id });
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/stream')) return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
    if (path === '/api/auth/me') return route.fulfill({ json: { user } });
    if (path === '/api/settings' || path === '/api/public/branding') return route.fulfill({ json: { name: 'Mon Refugee Learning Centre', cursorEffect: 'NONE' } });
    if (path.endsWith('/mastery')) return route.fulfill({ json: deck });
    if (path.endsWith('/lessons/one')) return route.fulfill({ json: lesson });
    if (path.endsWith('/answer')) return route.fulfill({ json: result });
    return route.fulfill({ json: [] });
  });
});

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const lessonUrl = '/games/language-quest/lessons/one';
const masteryUrl = '/games/language-quest/mastery';

test('Daily Chain keeps all three reviews and shows feedback before finishing', async ({ page }, testInfo) => {
  await page.goto(masteryUrl + '?mode=chain');
  for (const n of [1, 2, 3]) {
    await expect(page.getByText('Choose pagi for review ' + n)).toBeVisible();
    if (n === 1) await page.screenshot({ path: testInfo.outputPath('chain.png'), fullPage: true, scale: 'css' });
    await button(page, 'pagi').click();
    await button(page, 'Check memory').click();
    await expect(page.getByText(/Memory win/)).toBeVisible();
    await button(page, 'Next review').click();
  }
  await expect(page.getByText('Chain complete for today!')).toBeVisible();
  await expect(page.getByText(/3\/3 done today/)).toBeVisible();
});

test('a short deck reports actual daily progress', async ({ page }) => {
  await page.route('**/api/language-quest/mastery*', route => route.fulfill({ json: { ...deck, cards: deck.cards.slice(0, 1) } }));
  await page.goto(masteryUrl + '?mode=chain');
  await button(page, 'pagi').click();
  await button(page, 'Check memory').click();
  await button(page, 'Next review').click();
  await expect(page.getByText('No more reviews due')).toBeVisible();
  await expect(page.getByText(/1\/3 done today/)).toBeVisible();
});

test('the last heart still shows the correction before refill', async ({ page }) => {
  await page.route('**/q/answer', route => route.fulfill({ json: { ...result, correct: false, pointsAwarded: 0, profile: { ...profile, hearts: 0 } } }));
  await page.goto(lessonUrl);
  await button(page, /^B\s*malam/).click();
  await button(page, 'Check answer').click();
  await expect(page.getByText(challenge.explanation)).toBeVisible();
  await button(page, 'Continue').click();
  await expect(page.getByRole('heading', { name: 'Out of hearts for now' })).toBeVisible();
});

test('keyboard activation respects focused controls and locks submitted answers', async ({ page }) => {
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/q/answer', async route => {
    await hold;
    await route.fulfill({ json: result });
  });
  await page.goto(lessonUrl);
  await button(page, 'Mute lesson sounds').press('Enter');
  await expect(button(page, 'Unmute lesson sounds')).toBeVisible();
  const correct = button(page, /^A\s*pagi/);
  await correct.press('Enter');
  await expect(correct).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Check answer').click();
  try {
    await expect(button(page, /^B\s*malam/)).toBeDisabled();
    await page.keyboard.press('b');
  } finally {
    release();
  }
  await expect(button(page, 'Continue')).toBeVisible();
  await expect(correct).toHaveAttribute('aria-pressed', 'true');
});

test('mastery load failure offers a working retry', async ({ page }) => {
  const path = '**/api/language-quest/mastery*';
  await page.route(path, route => route.fulfill({ status: 503, json: { error: 'Temporarily unavailable' } }));
  await page.goto(masteryUrl);
  await expect(page.getByRole('alert')).toHaveText('Temporarily unavailable');
  await page.unroute(path);
  await button(page, 'Try again').click();
  await expect(page.getByText('Choose pagi for review 1')).toBeVisible();
});

test('missed items appear once in the recap and a failed replay keeps it open', async ({ page }, testInfo) => {
  let submissions = 0;
  await page.route('**/q/answer', route => {
    const correct = ++submissions === 3;
    return route.fulfill({ json: { ...result, correct, pointsAwarded: correct ? 10 : 0 } });
  });
  await page.goto(lessonUrl);
  for (let i = 0; i < 2; i++) {
    await button(page, /^B\s*malam/).click();
    await button(page, 'Check answer').click();
    await expect(page.getByText(challenge.explanation)).toBeVisible();
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', await page.evaluate(() => document.documentElement.clientWidth));
    await page.screenshot({ path: testInfo.outputPath('correction.png'), scale: 'css', fullPage: true });
    await button(page, 'Try again').click();
  }
  await button(page, /^A\s*pagi/).click();
  await button(page, 'Check answer').click();
  await button(page, 'Continue').click();
  await page.getByText('Review missed questions (1)').click();
  await expect(page.getByText(challenge.explanation)).toBeVisible();
  await page.route('**/api/language-quest/lessons/one', route => route.fulfill({ status: 503, json: { error: 'Retry later' } }), { times: 1 });
  await button(page, 'Practise again').click();
  await expect(page.getByText('Retry later')).toBeVisible();
  await expect(page.getByText(challenge.explanation)).toBeVisible();
  await button(page, 'Practise again').click();
  await expect(button(page, 'Check answer')).toBeVisible();
});

test('listening plays the target in lessons and mastery', async ({ page }) => {
  const listening = { ...challenge, type: 'MINIMAL_PAIR_LISTENING', question: 'Which did you hear?', listeningText: 'pagi' };
  await page.route('**/api/language-quest/lessons/one', route => route.fulfill({ json: { ...lesson, challenges: [listening] } }));
  await page.route('**/api/language-quest/mastery', route => route.fulfill({ json: { ...deck, cards: [{ ...deck.cards[0], ...listening }] } }));
  await page.route('**/api/language-quest/voice', route => route.fulfill({ status: 503 }));
  for (const url of [lessonUrl, masteryUrl]) {
    await page.goto(url);
    const speech = page.waitForRequest('**/api/language-quest/voice');
    await button(page, 'Play audio').click();
    expect((await speech).postDataJSON()).toEqual({ text: 'pagi', language: 'Malay' });
  }
});

test('a slow Lightning answer cannot time out and advance to another card', async ({ page }) => {
  await page.clock.install();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/mastery/1/answer', async route => {
    await hold;
    await route.fulfill({ json: result });
  });
  await page.goto(masteryUrl + '?mode=lightning');
  await button(page, 'pagi').click();
  await button(page, 'Check memory').click();
  try {
    await expect(button(page, 'Checking…')).toBeVisible();
    await page.clock.fastForward(13000);
    await page.clock.fastForward(1800);
    await expect(page.getByText('Choose pagi for review 1')).toBeVisible();
    await expect(button(page, 'malam')).toBeDisabled();
  } finally {
    release();
  }
  await button(page, 'Next review').click();
  await expect(page.getByText('Choose pagi for review 2')).toBeVisible();
});

test('heart refill retries submit exactly one answer per question', async ({ page }) => {
  const submissions: string[][] = [];
  await page.route('**/heart-refill/start', route => route.fulfill({ json: { attemptId: 'refill', requiredCorrect: 3, cards: deck.cards.map(card => ({ ...card, language: course.language })), profile } }));
  await page.route('**/heart-refill/finish', route => {
    const { answers } = route.request().postDataJSON();
    submissions.push(answers.map((entry: { challengeId: string }) => entry.challengeId));
    if (submissions.length === 1) return route.fulfill({ status: 503, json: { error: 'Please retry' } });
    return route.fulfill({ json: { results: [], passed: true, correctCount: 3, total: 3, requiredCorrect: 3, heartAdded: true, profile } });
  });
  await page.goto('/games/language-quest/heart-refill');
  await button(page, 'Start refill quiz').click();
  for (const n of [1, 2, 3]) {
    await page.getByRole('radio', { name: 'pagi' }).click();
    await button(page, n === 3 ? 'Finish quiz' : 'Lock answer').click();
  }
  await expect(page.getByText('Please retry')).toBeVisible();
  await button(page, 'Finish quiz').click();
  await expect(page.getByText('Heart restored!')).toBeVisible();
  expect(submissions).toEqual([['1', '2', '3'], ['1', '2', '3']]);
});

test('Course Studio recovers from a failed load and preserves new IDs on the next save', async ({ page }, testInfo) => {
  const teacher = { ...user, role: 'TEACHER' };
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: teacher } }));
  const path = '**/api/language-quest/manage/courses/malay';
  const draft = { ...course, units: [], reviewRequired: true, reviewStatus: 'DRAFT', published: false, updatedAt: '2026-10-01T00:00:00Z' };
  let failed = true;
  const ids: string[][] = [];
  await page.route(path, route => {
    if (failed) return route.fulfill({ status: 503, json: { error: 'Course unavailable' } });
    if (route.request().method() === 'GET') return route.fulfill({ json: draft });
    const unit = route.request().postDataJSON().units[0];
    const lesson = unit.lessons[0];
    const q = lesson.challenges[0];
    const rows = [unit, lesson, q, ...q.options];
    ids.push(rows.map(row => row.id));
    const createdIds = Object.fromEntries(rows.map((row, i) => [row._key, 'saved-' + i]));
    return route.fulfill({ json: { ...draft, createdIds } });
  });
  await page.addInitScript(teacher => sessionStorage.setItem('auth_user', JSON.stringify(teacher)), teacher);
  await page.goto('/games/language-quest/manage/malay');
  await expect(page.getByText('Course unavailable')).toBeVisible();
  await expect(button(page, 'Save course')).toHaveCount(0);
  failed = false;
  await button(page, 'Try again').click();
  await button(page, 'Add unit').click();
  await page.getByPlaceholder('e.g. Everyday Basics').fill('Greetings');
  await page.getByPlaceholder('e.g. Friendly greetings').fill('Good morning');
  await page.getByPlaceholder('What should the learner choose?').fill('Which word means morning?');
  const answers = page.getByPlaceholder(/Answer option/);
  for (let i = 0; i < await answers.count(); i++) await answers.nth(i).fill('Answer ' + i);
  const saveDraft = button(page, 'Save draft');
  await expect(saveDraft).toBeVisible();
  expect(await saveDraft.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(rect.right - 8, rect.top + rect.height / 2));
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('editor.png'), fullPage: true, scale: 'css' });
  await saveDraft.click();
  await expect(page.getByText('Draft saved')).toBeVisible();
  await page.getByLabel('Course title').fill('Updated Malay');
  await button(page, 'Save course').click();
  await expect.poll(() => ids.length).toBe(2);
  expect(ids[1]).toEqual(ids[0].map((_, i) => 'saved-' + i));
});

test('home points to cards at full hearts and refill when low', async ({ page }) => {
  let hearts = 5;
  await page.route('**/api/language-quest/overview', route => route.fulfill({ json: {
    courses: [{ ...course, code: 'MY', category: 'Malay Courses', progressPercent: 20, completed: false, lessonCount: 5, nextLessonId: 'one' }],
    profile: { ...profile, hearts }, surpriseCards: { unlockedCount: 1, totalCount: 10 },
  } }));
  await page.goto('/games/language-quest');
  await expect(page.getByRole('link', { name: 'View cards' })).toHaveAttribute('href', '/games/language-quest/profile#quest-cards');
  await expect(page.getByRole('link', { name: 'Continue Malay' })).toHaveAttribute('href', lessonUrl);
  await page.getByRole('searchbox', { name: 'Search courses' }).fill('unmatched');
  await expect(page.getByText(/No courses match/)).toBeVisible();
  await button(page, 'Show all courses').click();
  hearts = 2;
  await page.reload();
  await expect(page.getByRole('link', { name: 'Refill a heart' })).toHaveAttribute('href', '/games/language-quest/heart-refill');
});

test('Course Studio distinguishes a failed request from an empty review queue', async ({ page }) => {
  const admin = { ...user, role: 'ADMIN' };
  await page.addInitScript(admin => sessionStorage.setItem('auth_user', JSON.stringify(admin)), admin);
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: admin } }));
  const path = '**/api/language-quest/manage/courses';
  await page.route(path, route => route.fulfill({ status: 503, json: { error: 'Studio unavailable' } }));
  await page.goto('/games/language-quest/manage');
  await expect(page.getByText('Studio unavailable')).toBeVisible();
  await expect(page.getByText('Create your first course')).toHaveCount(0);
  await expect(page.getByText('No teacher courses are waiting for review.')).toHaveCount(0);
  await page.unroute(path);
  await button(page, 'Try again').click();
  await expect(page.getByText('Create your first course')).toBeVisible();
});

test('dark mode keeps long corrections inside the lesson on small screens', async ({ page, hasTouch }, testInfo) => {
  const explanation = 'Explanation ' + 'a'.repeat(120);
  await page.route('**/api/language-quest/lessons/one', route => route.fulfill({ json: { ...lesson, challenges: [{ ...challenge, explanation }] } }));
  await page.route('**/q/answer', route => route.fulfill({ json: { ...result, correct: false, pointsAwarded: 0 } }));
  await page.goto(lessonUrl);
  await button(page, 'Switch to dark mode').click();
  const option = button(page, /^B\s*malam/);
  if (hasTouch) await option.tap();
  else await option.click();
  await button(page, 'Check answer').click();
  await expect(page.getByText(explanation)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('dark.png'), fullPage: true, scale: 'css' });
});

test('resume restores the feedback and retry queue without resubmitting', async ({ page }) => {
  let checks = 0;
  await page.route('**/q/answer', route => {
    checks++;
    return route.fulfill({ json: { ...result, correct: false, pointsAwarded: 0 } });
  });
  await page.goto(lessonUrl);
  await button(page, /^B\s*malam/).click();
  await button(page, 'Check answer').click();
  await expect(page.getByText(challenge.explanation)).toBeVisible();
  await page.reload();
  await expect(page.getByText('Resumed on this device')).toBeVisible();
  await expect(page.getByText(challenge.explanation)).toBeVisible();
  await button(page, 'Try again').click();
  await page.reload();
  await expect(page.getByText('Greetings · 2 of 2')).toBeVisible();
  expect(checks).toBe(1);
});

test('offline answers survive reopening and sync in order on reconnect', async ({ page, context }) => {
  const requests: string[] = [];
  await page.route('**/api/language-quest/lessons/one', route => route.fulfill({ json: { ...lesson, revision: 'first', challenges: [challenge, { ...challenge, id: 'q2', question: 'Second question' }] } }));
  await page.route('**/challenges/*/answer', route => {
    const body = route.request().postDataJSON();
    expect(body.revision).toBe('first');
    requests.push(body.requestId);
    return route.fulfill({ json: { ...result, correct: requests.length > 1, pointsAwarded: requests.length > 1 ? 10 : 0 } });
  });
  await page.route('**/api/language-quest/overview', route => route.fulfill({ json: {
    courses: [{ ...course, code: 'MY', category: 'Malay Courses', progressPercent: 20, completed: false, lessonCount: 5, nextLessonId: 'one' }],
    profile, surpriseCards: { unlockedCount: 1, totalCount: 10 },
  } }));
  await page.goto('/games/language-quest');
  await page.getByRole('link', { name: 'Continue Malay' }).click();
  await expect(page.getByText('Saved on this device')).toBeVisible();
  await context.setOffline(true);
  for (const name of [/^B\s*malam/, /^A\s*pagi/]) {
    await button(page, name).click();
    await button(page, 'Save answer offline').click();
  }
  await expect(page.getByText(/2 waiting to sync/)).toBeVisible();
  expect(requests).toHaveLength(0);
  await page.getByRole('link', { name: 'Back to Learning Quest' }).click();
  await expect(page.getByText('Study on this device')).toBeVisible();
  await page.getByRole('link', { name: /Malay · Greetings/ }).click();
  await expect(page.getByText(/2 waiting to sync/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('Greetings · 3 of 3')).toBeVisible();
  expect(new Set(requests).size).toBe(2);
  await button(page, /^A\s*pagi/).click();
  await button(page, 'Check answer').click();
  await button(page, 'Continue').click();
  await expect(page.getByText('Lesson complete!')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Greetings · 1 of 2')).toBeVisible();
});

test('a learner can report an ambiguous question without losing their choice', async ({ page }, testInfo) => {
  let report: unknown;
  await page.route('**/q/report', route => {
    report = route.request().postDataJSON();
    return route.fulfill({ json: { submitted: true } });
  });
  await page.goto(lessonUrl);
  await button(page, /^A\s*pagi/).click();
  await button(page, 'Report question').click();
  await page.getByLabel('Unclear question').check();
  await page.getByLabel(/Details/).fill('Two answers fit');
  await page.screenshot({ path: testInfo.outputPath('report.png'), scale: 'css' });
  await button(page, 'Send report').click();
  await expect(button(page, 'Question reported')).toBeVisible();
  expect(report).toEqual({ reason: 'Unclear question', details: 'Two answers fit' });
  await expect(button(page, 'Check answer')).toBeEnabled();
});

test('daily plan links to unfinished work and weak reviews', async ({ page }, testInfo) => {
  await page.route('**/api/language-quest/overview', route => route.fulfill({ json: {
    courses: [{ ...course, code: 'MY', category: 'Malay Courses', progressPercent: 20, completed: false, lessonCount: 5, nextLessonId: 'one' }],
    studyActivity: { newAnswers: 1, reviews: 2, weak: 1, due: 4 }, profile, surpriseCards: { unlockedCount: 1, totalCount: 10 },
  } }));
  await page.goto(lessonUrl);
  await button(page, /^A\s*pagi/).click();
  await page.goto('/games/language-quest');
  const resume = page.getByRole('link', { name: /Resume Greetings/ });
  await expect(resume).toHaveAttribute('href', lessonUrl);
  await expect(page.getByRole('link', { name: /Practise weak areas/ })).toHaveAttribute('href', masteryUrl + '?mode=weak');
  await resume.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('plan.png'), scale: 'css' });
  await resume.click();
  await expect(button(page, 'Check answer')).toBeEnabled();
});

test('teacher preview plays an unsaved draft and returns without grading the teacher', async ({ page }, testInfo) => {
  const teacher = { ...user, role: 'TEACHER' };
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: teacher } }));
  const draft = { ...course, units: [{ id: 'unit', title: 'Unit', lessons: [{ ...lesson, id: undefined }] }], reviewRequired: true, reviewStatus: 'DRAFT', published: false };
  await page.route('**/manage/courses/malay', route => route.fulfill({ json: draft }));
  let graded = false;
  page.on('request', request => { if (request.url().endsWith('/answer')) graded = true; });
  await page.route('**/manage/preview', route => {
    const body = route.request().postDataJSON();
    return route.fulfill({ json: body.answer ? { ...result, pointsAwarded: 0 } : { ...lesson, title: body.lesson.title } });
  });
  await page.goto('/games/language-quest/manage/malay');
  await page.getByPlaceholder('e.g. Friendly greetings').fill('Unsaved lesson');
  await button(page, 'Preview lesson 1').click();
  await button(page, 'Start learner preview').click();
  await expect(page.getByText('Learner preview')).toBeVisible();
  await expect(page.getByText('Unsaved lesson · 1 of 1')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('preview.png'), scale: 'css' });
  await button(page, /^A\s*pagi/).click();
  await button(page, 'Check answer').click();
  await button(page, 'Continue').click();
  await expect(page.getByText('Preview complete')).toBeVisible();
  await button(page, 'Finish preview').click();
  await expect(button(page, 'Preview lesson 1')).toBeVisible();
  await expect(page.getByPlaceholder('e.g. Friendly greetings')).toHaveValue('Unsaved lesson');
  expect(graded).toBe(false);
});

test('teacher sees and resolves a report with a link to the question', async ({ page }) => {
  const teacher = { ...user, role: 'TEACHER' };
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: teacher } }));
  const report = { id: 'r', updatedAt: '2026-11-01T00:00:00Z', reason: 'Incorrect answer', details: 'Check the spelling', challenge: {
    ...challenge, lesson: { title: lesson.title, unit: { title: 'Start', course } },
  } };
  await page.route('**/manage/reports', route => route.fulfill({ json: [report] }));
  await page.route('**/manage/reports/r', route => {
    expect(route.request().postDataJSON().updatedAt).toBe(report.updatedAt);
    return route.fulfill({ json: { resolved: true } });
  });
  await page.goto('/games/language-quest/manage');
  await page.getByText(/Question reports · 1 open/).click();
  await expect(page.getByRole('link', { name: 'Open question' })).toHaveAttribute('href', '/games/language-quest/manage/malay?question=q');
  await button(page, 'Mark resolved').click();
  await expect(page.getByText(/No questions are waiting/)).toBeVisible();
});

test('the classroom prioritizes evidence-based check-ins', async ({ page }, testInfo) => {
  const teacher = { ...user, role: 'TEACHER' };
  const classroom = { id: 'room', name: 'Practice', active: true, canEdit: true, joinCode: 'ABCD', teacherName: 'Tutor', memberCount: 1, focusCourse: { ...course, challengeCount: 20 } };
  const member = { userId: 'learner', name: 'Sample Student', active: true, focusCompleted: 2, focusProgressPercent: 10, completedChallenges: 2, points: 20, currentStreak: 1,
    intervention: { evidence: 'Two misses in Greetings.', action: 'Read the sentence together.' } };
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: teacher } }));
  await page.route('**/api/language-quest/classrooms', route => route.fulfill({ json: { classrooms: [classroom], courses: [course] } }));
  await page.route('**/api/language-quest/classrooms/room', route => route.fulfill({ json: { ...classroom, members: [member], challenges: [] } }));
  await page.goto('/games/language-quest/classrooms');
  await expect(page.getByText(member.intervention.evidence)).toBeVisible();
  await page.getByText(member.intervention.action).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('check-in.png'), scale: 'css' });
});

test('interruption while grading retries the same receipt on reopen', async ({ page }) => {
  const receipts: string[] = [];
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/q/answer', async route => {
    receipts.push(route.request().postDataJSON().requestId);
    if (receipts.length === 1) await blocked;
    await route.fulfill({ json: result }).catch(() => {});
  });
  try {
    await page.goto(lessonUrl);
    await button(page, /^A\s*pagi/).click();
    await button(page, 'Check answer').click();
    await expect.poll(() => receipts.length).toBe(1);
    await page.reload();
    await expect(page.getByText('Lesson complete!')).toBeVisible();
    expect(receipts).toEqual([receipts[0], receipts[0]]);
  } finally {
    release();
  }
});

const coursesForLayout = [
  ['GED Reasoning Through Language Arts Preparation & Practice', 'GED RLA', 'A comprehensive, source-based GED RLA course with 32 guided lessons and 96 original questions covering reading, argument analysis, extended response and editing.'],
  ['GED Mathematical Reasoning Preparation & Practice', 'GED Mathematical Reasoning', 'Mathematical reasoning practice with guided examples.'],
  ['Science', 'GED Science', 'Learn to read charts and compare experiments.'],
].map(([title, language, description], i) => ({
  ...course, id: 'c' + i, code: 'GED-' + i, category: 'GED Preparation', title, language, description,
  completed: false, progressPercent: i === 2 ? 20 : 0, nextLessonId: 'lesson-' + i,
  unitCount: 5, lessonCount: i ? 44 : 36, challengeCount: 120, finalExam: { available: false },
}));

async function expectAlignedActions(actions: Locator, count: number, height: number) {
  await expect(actions).toHaveCount(count);
  await actions.first().page().evaluate(() => document.fonts.ready.then(() => true));
  const bounds = () => actions.evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect();
    const card = node.closest('article')!.getBoundingClientRect();
    return {
      width: box.width, height: box.height, row: card.top, top: box.top, gap: card.bottom - box.bottom,
      overflow: node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight,
    };
  }));
  const positions = await bounds();
  for (const box of positions) {
    expect(box.overflow).toBe(false);
    expect(box.height).toBeCloseTo(height, 2);
    expect(Math.abs(box.width - positions[0].width)).toBeLessThan(1);
    expect(Math.abs(box.gap - positions[0].gap)).toBeLessThan(1);
    for (const other of positions) {
      if (Math.abs(box.row - other.row) < 1) expect(Math.abs(box.top - other.top)).toBeLessThan(1);
    }
  }
  await actions.nth(1).hover();
  await actions.nth(1).evaluate(async node => {
    const animations = node.closest('article')!.getAnimations({ subtree: true });
    await Promise.allSettled(animations.filter(animation => animation instanceof CSSTransition).map(animation => animation.finished));
  });
  const hovered = await bounds();
  for (const [index, box] of hovered.entries()) {
    expect(box.gap).toBeCloseTo(positions[index].gap, 1);
    expect(box.width).toBeCloseTo(positions[index].width, 1);
    expect(box.height).toBeCloseTo(height, 2);
    expect(box.row - hovered[0].row).toBeCloseTo(positions[index].row - positions[0].row, 1);
  }
}

test('course actions align across wrapped titles, descriptions and progress states', async ({ page }, testInfo) => {
  await page.route('**/api/language-quest/overview', route => route.fulfill({ json: {
    courses: coursesForLayout, profile, surpriseCards: { unlockedCount: 0, totalCount: 10 },
  } }));
  await page.goto('/games/language-quest');
  const library = page.locator('#learner-course-folder-panel');
  await expectAlignedActions(library.getByRole('link', { name: /Start course|Resume lesson/ }), 3, 44);
  await expect(library.getByLabel('View course path')).toHaveAttribute('href', '/games/language-quest/courses/c2');
  await library.screenshot({ path: testInfo.outputPath('courses.png'), scale: 'css' });
});

test('public course links align across different amounts of copy', async ({ page }) => {
  await page.route('**/api/language-quest/public/catalog', route => route.fulfill({ json: { courses: coursesForLayout } }));
  await page.goto('/language-quest');
  await expectAlignedActions(page.locator('#public-course-folder-panel article a'), 3, 44);
});

test('course studio aligns editing actions with mixed review states', async ({ page }) => {
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: { ...user, role: 'TEACHER' } } }));
  await page.route('**/manage/courses', route => route.fulfill({ json: coursesForLayout.map((item, i) => ({
    ...item, reviewRequired: true, reviewStatus: i ? 'DRAFT' : 'CHANGES_REQUESTED', reviewNote: 'Please update the explanations.',
  })) }));
  await page.goto('/games/language-quest/manage');
  await expectAlignedActions(page.locator('article a[href*="/language-quest/manage/"]'), 3, 44);
});

test('study buttons stay aligned while revealing words of different lengths', async ({ page }) => {
  await page.route('**/api/language-quest/learned-words*', route => route.fulfill({ json: {
    viewerMode: 'SELF', selection: {}, summary: { totalWords: 3 }, courses: [course], pagination: { totalPages: 1 },
    words: coursesForLayout.map(item => ({
      id: item.id, course, unit: { title: 'Unit' }, lesson, term: item.title, clue: item.description,
      accuracyPercent: 80, status: 'SECURE', encounters: 1, lastPractisedAt: '2026-12-15T00:00:00Z',
    })),
  } }));
  await page.goto('/games/language-quest/words');
  await button(page, 'Study with hidden words').click();
  const actions = button(page, /Reveal word|Hide word/);
  await actions.first().click();
  await expectAlignedActions(actions, 3, 44);
});

test('claim buttons align with unequal mission descriptions', async ({ page }) => {
  await page.route('**/api/language-quest/overview', route => route.fulfill({ json: {
    courses: [], profile, surpriseCards: { unlockedCount: 0, totalCount: 10 },
  } }));
  await page.route('**/api/language-quest/engagement', route => route.fulfill({ json: {
    classroomChallenges: [], missions: coursesForLayout.slice(0, 2).map(item => ({
      key: item.id, title: item.language, description: item.description, rewardXp: 5, target: 1, progress: 1,
      progressPercent: 100, claimable: true,
    })),
  } }));
  await page.goto('/games/language-quest');
  await page.getByRole('tab', { name: 'Missions' }).click();
  await expectAlignedActions(button(page, /^Claim$/), 2, 32);
});

test('certificate actions align in equal columns', async ({ page }) => {
  await page.route('**/api/language-quest/overview', route => route.fulfill({ json: {
    courses: coursesForLayout.map(item => ({
      ...item, completed: true, certificateEligible: true, progressPercent: 100, finalExam: { bestScorePercent: 90 },
    })), profile, surpriseCards: { unlockedCount: 0, totalCount: 10 },
  } }));
  await page.goto('/games/language-quest');
  await page.getByRole('tab', { name: 'Awards' }).click();
  await expectAlignedActions(page.locator('article').getByRole('button', { name: /^(View|Save PNG|Share)$/ }), 9, 44);
});

test('lesson answers align without clipping wrapped text', async ({ page }) => {
  const answers = [options[0], { ...options[1], text: 'A long answer with several lines of text and a word that needs room to wrap'.repeat(2) }];
  await page.route('**/api/language-quest/lessons/one', route => route.fulfill({ json: {
    ...lesson, challenges: [{ ...challenge, options: answers }],
  } }));
  await page.goto(lessonUrl);
  const choices = page.locator('button[aria-pressed]').filter({ hasText: /pagi|A long answer/ });
  await expect(choices).toHaveCount(2);
  const [short, long] = await choices.evaluateAll(nodes => nodes.map(node => ({
    top: node.getBoundingClientRect().top, width: node.clientWidth, height: node.clientHeight,
    overflow: node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight,
  })));
  expect(long.overflow).toBe(false);
  expect(short.width).toBe(long.width);
  if (Math.abs(short.top - long.top) < 1) expect(short.height).toBe(long.height);
});

test('matching tiles keep their alignment when selected and linked', async ({ page }) => {
  await page.route('**/api/language-quest/lessons/one', route => route.fulfill({ json: {
    ...lesson, challenges: [{ ...challenge, type: 'MATCHING', options: [options[0], { ...options[1], text: 'A long translation with many words' }] }],
  } }));
  await page.goto(lessonUrl);
  const tile = button(page, /^A long translation/);
  await expect(tile).toBeVisible();
  const height = () => tile.evaluate(node => node.clientHeight);
  const initial = await height();
  await tile.click();
  expect(await height()).toBe(initial);
  await button(page, /^pagi/).click();
  await expect(tile).toHaveAccessibleName(/linked with/);
  expect(await height()).toBe(initial);
});

test('story result actions align on wide screens and retain their height when stacked', async ({ page }) => {
  await page.route('**/api/language-quest/courses/malay', route => route.fulfill({ json: course }));
  await page.goto('/games/language-quest/courses/malay/story/cafe-order-zh');
  await button(page, /I would like a cup of tea/).click();
  const retry = button(page, 'Try a different path');
  await expect(retry).toBeVisible();
  const back = button(page, /^Back to course$/);
  await expect(back).toHaveAttribute('href', '/games/language-quest/courses/malay');
  const first = await retry.boundingBox();
  const second = await back.boundingBox();
  expect(first?.height).toBeCloseTo(44, 2);
  expect(second?.height).toBeCloseTo(44, 2);
  expect(first?.width).toBeCloseTo(second!.width, 1);
});
