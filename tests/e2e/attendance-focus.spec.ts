import { expect, test, type Page, type Route } from '@playwright/test';
import { CURRENT_RELEASE } from '../../src/data/releases';

test.use({ serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });

const now = new Date('2026-12-10T02:00:00.000Z');
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString();

function sessions() {
  const session = {
    id: 'normal',
    studentName: 'Aye Min',
    className: 'GED Foundation',
    startedAt: at(-32),
    endsAt: at(28),
    lastHeartbeatAt: at(0),
    isFocused: true,
    isFullscreen: true,
    presentationMode: 'KIOSK',
    events: [] as { id: string; type: string; createdAt: string }[],
    releaseRequestedAt: null as string | null,
  };
  return [
    session,
    {
      ...session,
      id: 'browser',
      studentName: 'John Lee',
      presentationMode: 'BROWSER',
      isFullscreen: false,
      endsAt: at(470),
    },
    {
      ...session,
      id: 'away',
      studentName: 'Nai Lin',
      isFocused: false,
      presentationMode: 'WEB_APP',
      endsAt: at(12),
    },
    { ...session, id: 'stale', studentName: 'Soe Thet', className: 'Pre-GED', lastHeartbeatAt: at(-2) },
    {
      ...session,
      id: 'request',
      studentName: 'Mi Chan',
      releaseRequestedAt: at(-3),
      events: [{ id: 'returned', type: 'FOCUS_RETURNED', createdAt: at(-5) }],
    },
  ];
}

async function setup(page: Page, role = 'ADMIN') {
  const user = {
    id: 'test-focus',
    role,
    firstName: 'Test',
    lastName: 'Educator',
    isActive: true,
    cursorEffect: 'NONE',
  };
  await page.clock.setFixedTime(now);
  await page.addInitScript(
    ({ user, release }) => {
      sessionStorage.setItem('auth_token', 'fixture');
      sessionStorage.setItem('auth_user', JSON.stringify(user));
      localStorage.setItem('mrlc:release-seen:' + user.id, release);
      if (user.role === 'TEACHER') localStorage.setItem('mrlc-lms-theme', 'dark');
    },
    { user, release: CURRENT_RELEASE.id },
  );
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/stream'))
      return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
    if (path === '/api/auth/me') return route.fulfill({ json: { user } });
    return route.fulfill({ json: path.includes('settings') ? { name: 'Test School' } : [] });
  });
}

test('staff can prioritize focus sessions and review activity', async ({ page }, info) => {
  await setup(page);
  await page.route('**/api/focus/monitor', (route) => route.fulfill({ json: sessions() }));
  await page.goto('/focus-monitor');
  const students = page.getByRole('article');
  await expect(students.getByRole('heading')).toHaveText([
    'Mi Chan',
    'Soe Thet',
    'Nai Lin',
    'John Lee',
    'Aye Min',
  ]);
  await expect(students.first()).toContainText('Release requested at 09:57');
  await expect(students.first()).toContainText('Ends 10:28');
  await expect(students.nth(1)).toContainText('Contact lost');
  await expect(students.nth(2)).toContainText('LMS lost focus');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('focus.png'), fullPage: true });
  await page.getByRole('button', { name: 'Attention 4' }).click();
  await expect(students).toHaveCount(4);
  await page.getByRole('searchbox', { name: 'Search by student or class' }).fill('pre-GED');
  await expect(students.getByRole('heading')).toHaveText(['Soe Thet']);
  await page.getByRole('button', { name: 'Requests 1' }).click();
  await page.getByRole('button', { name: 'Show all sessions' }).click();
  await page.getByRole('button', { name: 'Requests 1' }).click();
  await expect(students).toHaveCount(1);
  await students.getByRole('button', { name: 'Details' }).press('Enter');
  await expect(students).toContainText('Returned to LMS');
  await expect(students).toContainText('Session started');
  await expect(students.getByRole('button', { name: 'End session' })).toHaveCount(0);
});

test('a teacher verifies the student before approval and cannot approve a changed request', async ({
  page,
}, info) => {
  await setup(page, 'TEACHER');
  let rows = sessions().slice(-1);
  const writes: unknown[] = [];
  await page.route('**/api/focus/monitor', (route) => route.fulfill({ json: rows }));
  await page.route('**/api/focus/sessions/request/release', (route) => {
    writes.push(route.request().postDataJSON());
    rows = [];
    return route.fulfill({ json: {} });
  });
  await page.goto('/focus-monitor');
  const approve = page.getByRole('button', { name: 'Approve', exact: true });
  const dialog = page.getByRole('dialog', { name: /Mi Chan/ });
  const confirm = dialog.getByRole('button', { name: 'Approve release' });
  await approve.press('Enter');
  await expect(confirm).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(approve).toBeFocused();
  expect(writes).toHaveLength(0);
  await approve.click();
  await confirm.click();
  await expect(page.getByText('No active focus sessions in your classes.')).toBeVisible();
  expect(writes).toEqual([{ expectedEndsAt: at(28), expectedReleaseRequestedAt: at(-3) }]);
  rows = sessions().slice(-1);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(approve).toBeVisible();
  await page.screenshot({ path: info.outputPath('teacher.png'), fullPage: true });
  await approve.click();
  rows = [{ ...rows[0], releaseRequestedAt: at(-1) }];
  await expect(confirm).toBeDisabled({ timeout: 15_000 });
  await expect(dialog.getByRole('alert')).toContainText('may have changed');
  expect(writes).toHaveLength(1);
});

test('time adjustments use exact deltas and manual release is separate', async ({ page }) => {
  await setup(page);
  const rows = sessions().slice(0, 3);
  await page.route('**/api/focus/monitor', (route) => route.fulfill({ json: rows }));
  const actions: unknown[] = [];
  await page.route('**/api/focus/sessions/normal/*', (route) => {
    const data = route.request().postDataJSON();
    actions.push([route.request().method(), data]);
    if (data.deltaMinutes)
      rows[0].endsAt = new Date(Date.parse(rows[0].endsAt) + data.deltaMinutes * 60_000).toISOString();
    else rows.shift();
    return route.fulfill({ json: {} });
  });
  await page.goto('/focus-monitor');
  const student = (name: string) => page.getByRole('article', { name });
  const show = (name: string) => student(name).getByRole('button', { name: 'Details' }).click();
  await show('Nai Lin');
  await expect(student('Nai Lin').getByRole('button', { name: '−15 min' })).toBeDisabled();
  await show('John Lee');
  await expect(student('John Lee').getByRole('button', { name: '+15 min' })).toBeDisabled();
  await show('Aye Min');
  const active = student('Aye Min');
  await active.getByRole('button', { name: '+15 min' }).click();
  await expect(active).toContainText('Ends 10:43');
  await active.getByRole('button', { name: '−15 min' }).click();
  await expect(active).toContainText('Ends 10:28');
  await active.getByRole('button', { name: 'End session' }).click();
  const dialog = page.getByRole('dialog', { name: /Aye Min/ });
  await expect(dialog).toContainText('has not requested release');
  await dialog.getByRole('button', { name: 'End session' }).click();
  await expect(active).toHaveCount(0);
  expect(actions).toEqual([
    ['PATCH', { deltaMinutes: 15, expectedEndsAt: at(28) }],
    ['PATCH', { deltaMinutes: -15, expectedEndsAt: at(43) }],
    ['POST', { expectedEndsAt: at(28), expectedReleaseRequestedAt: null }],
  ]);
});

test('failed reads keep the previous roster read-only and retries preserve write errors', async ({ page }) => {
  await setup(page);
  let failed = true;
  const rows = sessions().slice(-1);
  await page.route('**/api/focus/monitor', (route) =>
    failed ? route.fulfill({ status: 503, json: { error: 'Monitor offline.' } }) : route.fulfill({ json: rows }),
  );
  const requests: unknown[] = [];
  await page.route('**/api/focus/sessions/request/deny', (route) => {
    requests.push(route.request().postDataJSON());
    rows[0].releaseRequestedAt = null;
    return route.fulfill({ status: 409, json: { error: 'This request has changed.' } });
  });
  await page.goto('/focus-monitor');
  const retry = page.getByRole('button', { name: 'Retry', exact: true });
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByText(/No active focus/)).toHaveCount(0);
  failed = false;
  await retry.click();
  const decline = page.getByRole('button', { name: 'Decline', exact: true });
  await expect(decline).toBeEnabled();
  failed = true;
  await refresh.click();
  await expect(decline).toBeDisabled();
  failed = false;
  await retry.click();
  await decline.click();
  await expect(decline).toHaveCount(0);
  expect(requests).toEqual([{ expectedEndsAt: at(28), expectedReleaseRequestedAt: at(-3) }]);
  await refresh.click();
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: /Mi Chan.*changed/ })
      .first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss error' }).click();
  await expect(page.getByRole('button', { name: 'Dismiss error' })).toHaveCount(0);
});

test('a slow refresh cannot bring back a declined request', async ({ page }) => {
  await setup(page);
  const [initial] = sessions().slice(-1);
  let blocked: Route | undefined;
  let pending = true;
  let hold = false;
  await page.route('**/api/focus/monitor', (route) => {
    if (hold) {
      blocked = route;
      hold = false;
      return;
    }
    return route.fulfill({ json: [pending ? initial : { ...initial, releaseRequestedAt: null }] });
  });
  await page.route('**/api/focus/sessions/request/deny', (route) => {
    pending = false;
    return route.fulfill({ json: {} });
  });
  await page.goto('/focus-monitor');
  const decline = page.getByRole('button', { name: 'Decline', exact: true });
  await expect(decline).toBeVisible();
  hold = true;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(() => Boolean(blocked)).toBe(true);
  await decline.click();
  await expect(page.getByRole('button', { name: 'Requests 0' })).toBeVisible();
  await blocked!.fulfill({ json: [initial] });
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(page.getByRole('button', { name: 'End session' })).toBeVisible();
  await expect(decline).toHaveCount(0);
});
