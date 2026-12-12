import { expect, test, type Page, type Route } from '@playwright/test';
import { CURRENT_RELEASE } from '../../src/data/releases';

test.use({ serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });

const today = '2026-12-10';
const sessions = ['Science', 'Math'].map((subjectName, index) => ({
  id: 'session' + index,
  subjectName,
  classId: 'class' + index,
  className: 'Class ' + index,
  subjectId: 'subject' + index,
  teacherId: 'teacher',
  status: 'ACTIVE',
  scheduleType: 'CLASS',
  startTime: '09:00',
  endTime: '10:00',
}));
const students = [
  { id: 'ada', name: 'Ada Lin', studentId: 'S01' },
  { id: 'ben', name: 'Ben Lee', studentId: 'S02' },
];

async function setup(page: Page) {
  const user = {
    id: 'teacher',
    role: 'TEACHER',
    firstName: 'Test',
    lastName: 'Teacher',
    isActive: true,
    cursorEffect: 'NONE',
  };
  await page.clock.setFixedTime(new Date('2026-12-09T17:00:00Z'));
  await page.addInitScript(
    ({ user, release }) => {
      sessionStorage.setItem('auth_token', 'fixture');
      sessionStorage.setItem('auth_user', JSON.stringify(user));
      localStorage.setItem('mrlc:release-seen:' + user.id, release);
    },
    { user, release: CURRENT_RELEASE.id },
  );
  const saved: unknown[] = [];
  const rosters: string[] = [];
  await page.route('**/api/**', (route) => {
    const { pathname, search } = new URL(route.request().url());
    if (pathname.endsWith('/stream'))
      return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
    if (pathname === '/api/auth/me') return route.fulfill({ json: { user } });
    if (pathname === '/api/timetable') return route.fulfill({ json: sessions });
    if (pathname === '/api/teacher/classes') return route.fulfill({ json: [{ id: 'class0', name: 'Class 0' }] });
    if (pathname === '/api/teacher/roster') {
      rosters.push(search);
      return route.fulfill({ json: students });
    }
    if (pathname === '/api/attendance/bulk' || pathname === '/api/attendance') {
      saved.push(route.request().postDataJSON());
      return route.fulfill({ json: { success: true, sessionsSuccessful: 1 } });
    }
    return route.fulfill({ json: pathname.includes('settings') ? {} : [] });
  });
  return { saved, rosters };
}

test('bulk attendance edits and saves only matching sessions by ID', async ({ page }) => {
  const { saved, rosters } = await setup(page);
  await page.goto('/teacher/bulk-attendance');
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue(today);
  const search = page.getByLabel('Find session', { exact: true });
  await search.fill('Math');
  const select = page.getByRole('button', { name: 'Select Math Class 1' });
  await expect(select).toBeVisible();
  expect(rosters).toContain('?classId=class1&timetableEntryId=session1&date=' + today);
  await select.click();
  await expect(select).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Select Shown Sessions' }).click();
  await page.getByRole('button', { name: 'Ada Lin absent' }).click();
  const save = page.getByRole('button', { name: /^Save/ });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Mark All Present' }).click();
  await page.getByRole('button', { name: 'Ben Lee late' }).click();
  await save.click();
  await expect
    .poll(() => saved)
    .toEqual([
      {
        date: today,
        sessionRecords: [
          {
            timetableEntryId: 'session1',
            records: [
              { studentId: 'ada', status: 'PRESENT', remarks: null },
              { studentId: 'ben', status: 'LATE', remarks: null },
            ],
          },
        ],
      },
    ]);
  await expect(select).toHaveAttribute('aria-pressed', 'false');
  await search.fill('Science');
  await expect(select).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Select Science Class 0' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Ada Lin absent' })).toHaveAttribute('aria-pressed', 'false');
  await expect(save).toBeDisabled();
});

test('bulk attendance clears marks and ignores stale dates and failed reads', async ({ page }) => {
  await setup(page);
  let pending: Route | undefined;
  await page.route('**/api/timetable?**', (route) => {
    const date = new URL(route.request().url()).searchParams.get('date');
    if (date === '2026-12-08') {
      pending = route;
      return;
    }
    if (date === '2026-12-07') return route.fulfill({ status: 503, json: { error: 'Timetable unavailable' } });
    return route.fulfill({ json: [date === today ? sessions[0] : sessions[1]] });
  });
  await page.goto('/teacher/bulk-attendance');
  const date = page.getByLabel('Date', { exact: true });
  const save = page.getByRole('button', { name: /^Save/ });
  await page.getByRole('button', { name: 'Mark All Present' }).click();
  await expect(save).toBeEnabled();
  await date.fill('2026-12-08');
  await expect.poll(() => Boolean(pending)).toBe(true);
  await expect(save).toBeDisabled();
  await date.fill('2026-12-09');
  const math = page.getByRole('button', { name: 'Select Math Class 1' });
  await expect(math).toBeVisible();
  await pending!.fulfill({ json: [sessions[0]] });
  await expect(math).toBeVisible();
  await expect(save).toBeDisabled();
  await date.fill('2026-12-07');
  await expect(page.getByRole('alert')).toContainText('Timetable unavailable');
  await expect(math).toHaveCount(0);
  await expect(save).toBeDisabled();
});

test('teacher attendance validates the roster and saves daily marks for the school date', async ({ page }) => {
  const { saved, rosters } = await setup(page);
  await page.route('**/api/family/absences/for-class?**', (route) =>
    route.fulfill({ json: [{ studentId: 'departed', type: 'ILLNESS', startDate: today, endDate: today }] }),
  );
  await page.goto('/teacher/attendance?sessionId=session1');
  const date = page.getByLabel('Date', { exact: true });
  await expect(date).toHaveValue(today);
  await date.fill('2026-12-08');
  await expect(page.getByRole('button', { name: 'Ada Lin late' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Mode' }).click();
  await page.getByRole('option', { name: 'Daily Attendance' }).click();
  await page.getByRole('button', { name: 'Ada Lin late' }).click();
  expect(rosters).toContain('?classId=class0');
  const save = page.getByRole('button', { name: 'Save Attendance', exact: true });
  await save.click();
  await expect(page.getByText('1 student not yet marked.')).toBeVisible();
  expect(saved).toHaveLength(0);
  await page.getByLabel('Find student').fill('Ben');
  await page.getByRole('button', { name: 'Mark Shown Present' }).click();
  await save.click();
  await expect(page.getByText('2 students recorded for December 10, 2026.')).toBeVisible();
  expect(saved).toEqual([
    {
      classId: 'class0',
      date: today,
      records: [
        { studentId: 'ada', status: 'LATE', remarks: null },
        { studentId: 'ben', status: 'PRESENT', remarks: null },
      ],
    },
  ]);
});

test('teacher attendance ignores a late roster from the previous session', async ({ page }) => {
  const { saved } = await setup(page);
  let previous: Route | undefined;
  await page.route('**/api/teacher/roster?**', (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.get('timetableEntryId') === 'session0') {
      previous = route;
      return;
    }
    return route.fulfill({ json: [students[1]] });
  });
  await page.goto('/teacher/attendance?sessionId=session0');
  await expect.poll(() => Boolean(previous)).toBe(true);
  await page.getByRole('combobox', { name: 'Session', exact: true }).click();
  await page.getByRole('option', { name: /Math/ }).click();
  await page.getByRole('button', { name: 'Ben Lee absent' }).click();
  await previous!.fulfill({ json: [students[0]] });
  await page.getByRole('button', { name: 'Save Attendance', exact: true }).click();
  await expect
    .poll(() => saved)
    .toEqual([
      {
        classId: 'class1',
        timetableEntryId: 'session1',
        subjectId: 'subject1',
        date: today,
        records: [{ studentId: 'ben', status: 'ABSENT', remarks: null }],
      },
    ]);
});
