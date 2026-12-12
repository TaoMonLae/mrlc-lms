import { expect, test, type Page } from '@playwright/test';
import { CURRENT_RELEASE } from '../../src/data/releases';

test.use({ serviceWorkers: 'block', timezoneId: 'America/New_York' });

const exam = { id: 'exam-a', title: 'Science checkpoint', subject: 'Science', duration: '30 mins', questions: 2, type: 'QUIZ', attemptLimit: 2, attemptsUsed: 0 };
const player = '/exam2/attempts/attempt-a/play';
const attempt = '**/api/attempts/attempt-a';

test.beforeEach(async ({ page }) => {
  const user = { id: 'exam-student', role: 'STUDENT', firstName: 'Student', lastName: 'Tester', isActive: true, cursorEffect: 'NONE' };
  await page.addInitScript(({ user, releaseId }) => {
    sessionStorage.setItem('auth_token', 'exam-test');
    sessionStorage.setItem('auth_user', JSON.stringify(user));
    sessionStorage.setItem('exam_attempt_session_attempt-a', 'session-a');
    localStorage.setItem(`mrlc:release-seen:${user.id}`, releaseId);
  }, { user, releaseId: CURRENT_RELEASE.id });
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/stream')) return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
    if (path === '/api/auth/me') return route.fulfill({ json: { user } });
    if (path.endsWith('/state')) return route.fulfill({ json: {
      attempt: { state: 'IN_PROGRESS', sessionToken: 'session-a', remainingSeconds: 0, canPause: true },
      exam: { title: exam.title, settings: {} },
      questions: [{ id: 'q1', type: 'ESSAY', text: 'Explain evaporation.', points: 5 }, { id: 'q2', type: 'ESSAY', text: 'Explain condensation.', points: 5 }],
      answers: [],
    } });
    if (path.endsWith('/save')) return route.fulfill({ json: { ok: true, remainingSeconds: 0 } });
    if (path.endsWith('/result')) return route.fulfill({ json: { released: false, state: 'PENDING_GRADING' } });
    return route.fulfill({ json: path.includes('settings') ? { lockdownBrowserEnabled: false } : [] });
  });
});

async function submitExam(page: Page) {
  await page.getByRole('button', { name: 'Review answers', exact: true }).click();
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, submit exam', exact: true }).click();
}

test('failed submission survives successful autosaves and retry sends the final answers', async ({ page }) => {
  await page.clock.install();
  const submissions: string[] = [];
  await page.route(attempt + '/submit', route => {
    submissions.push(route.request().postDataJSON().answers[0].answerText);
    if (submissions.length === 1) return route.fulfill({ contentType: 'text/html', body: '<html>Proxy failure</html>' });
    return route.fulfill({ json: { ok: true, state: 'PENDING_GRADING' } });
  });
  await page.goto(player);
  await page.getByRole('textbox').fill('My final response');
  await submitExam(page);
  const retry = page.getByRole('button', { name: 'Retry submission' });
  await expect(retry).toBeVisible();
  const saved = page.waitForResponse(response => response.url().endsWith('/save'));
  await page.clock.fastForward(9000);
  await saved;
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page).toHaveURL(/attempt-a\/result/);
  expect(submissions).toEqual(['My final response', 'My final response']);
});

test('a failed save keeps edits pending and pausing locks edits until acknowledged', async ({ page }) => {
  let saves = 0;
  let resumePause: () => void;
  const pause = new Promise<void>(resolve => { resumePause = resolve; });
  await page.route(attempt + '/save', route => {
    saves++;
    expect(route.request().postDataJSON().answers[0].answerText).toBe('Final sentence');
    return route.fulfill({ json: saves === 1 ? {} : { ok: true, remainingSeconds: 0 } });
  });
  await page.route(attempt + '/pause', async route => {
    await pause;
    await route.fulfill({ json: { ok: true, state: 'PAUSED' } });
  });
  await page.goto(player);
  await page.getByRole('textbox').fill('Final sentence');
  await page.getByRole('button', { name: 'Save answers' }).click();
  await expect(page.getByRole('alert')).toContainText('could not be saved');
  const requested = page.waitForRequest(request => request.url().endsWith('/pause'));
  await page.getByRole('button', { name: 'Pause exam' }).click();
  await requested;
  await expect(page.getByRole('textbox')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Next question' })).toBeDisabled();
  resumePause();
  await expect(page).toHaveURL(/exam2\/resume/);
  expect(saves).toBe(2);
});

test('the student list refreshes at opening and readiness refreshes at closing in school time', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-03-05T15:59:45Z') });
  const opensAt = '2026-03-05T16:00:00Z';
  const deadline = '2026-03-05T16:05:00Z';
  let open = false;
  await page.route('**/api/student/exams', route => route.fulfill({ json: {
    available: [{ ...exam, opensAt: open ? null : opensAt, deadline }], submitted: [],
  } }));
  await page.route('**/api/exam2/available', route => route.fulfill({ json: [
    { ...exam, durationMinutes: 0, availableFrom: opensAt, availableUntil: deadline, openNow: open },
  ] }));
  await page.goto('/student/exams');
  await expect(page.getByText(/Opens 6 Mar 2026/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review & start' })).toHaveCount(0);
  open = true;
  await page.clock.fastForward(16000);
  await page.getByRole('button', { name: 'Review & start' }).click();
  await expect(page.getByText('This exam is untimed.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start exam', exact: true })).toBeEnabled();
  open = false;
  await page.clock.fastForward(300000);
  await expect(page.getByRole('button', { name: 'Not open' })).toBeDisabled();
});

test('released marks distinguish zero, retakes, and hidden scores without inventing awards', async ({ page }, info) => {
  let failed = true;
  const results = [
    { ...exam, id: 'attempt-a', attemptNumber: 2, score: 0, total: 10, grade: 'F', date: '2026-03-05T16:10:00Z' },
    { ...exam, id: 'attempt-b', attemptNumber: 1, score: 5, total: 10, grade: 'D', date: '2026-03-05T15:10:00Z' },
    { ...exam, id: 'attempt-c', title: 'Poetry', subject: 'English', score: 10, total: 10, grade: 'A', date: '2026-03-01T10:10:00Z' },
  ];
  await page.route('**/api/student/results', route => route.fulfill(failed ? { status: 500, json: {} } : { json: { average: 50, results } }));
  await page.route(attempt + '/result', route => route.fulfill({ json: {
    title: exam.title, released: true, questions: [{ id: 'q1', type: 'SHORT_ANSWER', text: 'Choose a value.', yourAnswer: 0, feedback: 'Use the equation.' }],
  } }));
  await page.goto('/student/results');
  await expect(page.getByRole('alert')).toContainText('Could not load');
  await expect(page.getByText('No scores released yet')).toHaveCount(0);
  failed = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await page.getByRole('combobox', { name: 'Subject' }).selectOption('Science');
  await expect(page.getByText('25%')).toBeVisible();
  await expect(page.getByText(/Top 10%|Pass|GPA|Credits/)).toHaveCount(0);
  const rows = page.getByRole('link', { name: /Science checkpoint/ });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Attempt 2');
  await expect(rows.first()).toContainText('6 Mar 2026');
  await expect(rows.first()).toContainText('0 / 10');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath('student-results.png') });
  await rows.first().click();
  await expect(page).toHaveURL(/attempt-a\/result/);
  await expect(page.getByText('The score is not shown for this exam.')).toBeVisible();
  await expect(page.getByText('Use the equation.')).toBeVisible();
  await expect(page.getByText('0', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to my results' }).click();
  await expect(page.getByRole('combobox', { name: 'Subject' })).toHaveValue('Science');
});

test('a malformed state can be retried and an expired essay start submits unsaved work directly', async ({ page }) => {
  let initial = true;
  let stateReads = 0;
  let submitted = '';
  await page.route(attempt + '/state', route => {
    stateReads++;
    return route.fulfill({ json: initial ? {} : {
      attempt: { state: 'IN_PROGRESS', sessionToken: 'session-a', remainingSeconds: 90 },
      exam: { title: exam.title, settings: { essayMinutes: 1 } },
      questions: [
        { id: 'q1', type: 'SHORT_ANSWER', text: 'Give a reason.', points: 5 },
        { id: 'q2', type: 'ESSAY', text: 'Explain condensation.', points: 5 },
      ],
      answers: [],
    } });
  });
  await page.route(attempt + '/save', route => route.abort('failed'));
  await page.route(attempt + '/essay/start', route => route.fulfill({ status: 409, json: { error: 'TIME_EXPIRED' } }));
  await page.route(attempt + '/submit', route => {
    const data = route.request().postDataJSON();
    if (data.autoSubmit) submitted = data.answers[0].answerText;
    return route.fulfill({ json: { ok: true, state: 'AUTO_SUBMITTED' } });
  });
  await page.goto(player);
  await expect(page.getByRole('alert')).toContainText('Could not load your exam');
  initial = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await page.getByRole('textbox').fill('My last edit');
  const readsBeforeExpiry = stateReads;
  await page.getByRole('button', { name: 'Next question' }).click();
  await expect(page).toHaveURL(/attempt-a\/result/);
  expect(submitted).toBe('My last edit');
  expect(stateReads).toBe(readsBeforeExpiry);
});
