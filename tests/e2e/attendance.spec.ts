import { expect, test, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { className, download, select, setup } from './reportFixture';

test.use({ serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });

const marks = [20, 18, 16, 20, 17, 19, 18, 20, 19, 15, 18, 20, 17, 19, 20];
const trend = marks.map((present, i) => ({
  date: '2026-11-' + String(i + 1 + Math.floor(i / 5) * 2).padStart(2, '0'),
  total: 20,
  uniqueStudents: 20,
  present: present - 1,
  late: 1,
  excused: 0,
  absent: 20 - present,
  rate: present * 5,
}));
const total = marks.length * 20;
const attended = marks.reduce((sum, n) => sum + n, 0);
const stats = {
  total,
  uniqueStudents: 20,
  present: attended - marks.length,
  late: marks.length,
  absent: total - attended,
  excused: 0,
  rate: Math.round((attended / total) * 1000) / 10,
};
function analytics(mode: string) {
  return {
    mode,
    overall: { ...stats, totalRecords: total },
    trend,
    byClass: [{ classId: 'c1', className, ...stats }],
    bySubject: mode === 'session' ? [{ subjectName: 'Biology', subjectId: 'bio', ...stats }] : undefined,
    byTeacher: mode === 'session' ? [{ teacherName: 'Min Htet', teacherId: 't1', ...stats }] : undefined,
  };
}
const students = [
  {
    studentId: 'a',
    name: 'Ada Lin',
    code: 'MR-01',
    className,
    total: 5,
    present: 3,
    late: 0,
    absent: 1,
    excused: 1,
    rate: 60,
  },
  {
    studentId: 'b',
    name: 'Nai Win',
    code: 'MR-02',
    className,
    total: 5,
    present: 3,
    late: 1,
    absent: 1,
    excused: 0,
    rate: 80,
  },
  {
    studentId: 'c',
    name: 'Mi Chan',
    code: 'MR-03',
    className,
    total: 2,
    present: 1,
    late: 1,
    absent: 0,
    excused: 0,
    rate: 100,
  },
];

async function start(page: Page, role = 'ADMIN') {
  await setup(page, role);
  await page.clock.setFixedTime(new Date('2026-11-30T16:15:00Z'));
  if (page.viewportSize()!.width > 800) await page.setViewportSize({ width: 1440, height: 1050 });
}

async function fits(page: Page) {
  const overflow = await page.locator('#main-content').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test('daily report narrows its totals and downloads to the visible rows', async ({ page }, info) => {
  await start(page);
  await page.route('**/api/reports/attendance?**', (route) => route.fulfill({ json: { rows: students } }));
  await page.goto('/attendance/reports');
  const report = page.locator('.report-print');
  await expect(report).toContainText('75%');
  await fits(page);
  await page.screenshot({ path: info.outputPath('daily.png') });
  await page.getByRole('button', { name: 'Below 80%' }).click();
  await expect(page.getByRole('rowheader')).toHaveCount(1);
  await expect(report).toContainText('60%');
  const csv = await download(page, 'Export CSV');
  expect(csv.content.toString()).toContain('Ada Lin');
  expect(csv.content.toString()).not.toContain('Nai Win');
  const find = page.getByRole('searchbox', { name: /Find student/ });
  await find.fill('mr-02');
  await expect(page.getByText(/No students match/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print / PDF' })).toBeDisabled();
  await page.getByRole('button', { name: 'Below 80%' }).click();
  await expect(report).toContainText('80%');
  await find.fill('mi chan');
  await expect(report).toContainText('100%');
  const excel = await download(page, 'Download Excel');
  const sheet = await (await JSZip.loadAsync(excel.content)).file('xl/worksheets/sheet1.xml')!.async('string');
  expect(sheet).toContain('Mi Chan');
  expect(sheet).not.toContain('Ada Lin');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByRole('rowheader')).toHaveCount(3);
  await page.getByLabel('Month', { exact: true }).fill('2024-02');
  await expect(page.getByRole('button', { name: 'Download Excel' })).toBeDisabled();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(report).toContainText('February 2024');
});

test('analytics uses school dates, validates drafts and exports role-appropriate breakdowns', async ({
  page,
}, info) => {
  await start(page);
  const requests: URLSearchParams[] = [];
  await page.route('**/api/analytics/attendance?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(params);
    return route.fulfill({ json: analytics(params.get('mode')!) });
  });
  await page.goto('/analytics/attendance');
  await expect(page.getByRole('table', { name: 'By class' })).toBeVisible();
  expect(requests[0].get('startDate')).toBe('2026-12-01');
  expect(requests[0].get('endDate')).toBe('2026-12-01');
  expect(requests[0].get('mode')).toBe('daily');
  await expect(page.getByRole('button', { name: 'By teacher' })).toHaveCount(0);
  if (info.project.use.isMobile) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByLabel('Start date').fill('2026-12-02');
  await expect(page.getByRole('alert')).toContainText('end date');
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download Excel' })).toBeDisabled();
  await page.getByRole('button', { name: 'Last month' }).click();
  await expect(page.getByRole('region', { name: 'Attendance overview' })).toContainText('30 Nov 2026');
  expect(requests.at(-1)!.get('endDate')).toBe('2026-11-30');
  await page.getByRole('button', { name: 'Class sessions' }).click();
  await expect(page.getByRole('button', { name: 'By teacher' })).toBeVisible();
  await expect(page.locator('.recharts-bar-rectangle').first()).toBeVisible();
  await fits(page);
  await page.screenshot({ path: info.outputPath('analytics.png') });
  await page.getByRole('button', { name: 'By date' }).click();
  await expect(page.getByRole('rowheader')).toHaveCount(trend.length);
  await page.getByRole('button', { name: 'By teacher' }).click();
  await expect(page.getByRole('rowheader', { name: 'Min Htet' })).toBeVisible();
  const excel = await download(page, 'Download Excel');
  expect(excel.filename).toBe('attendance-session-2026-11-01-2026-11-30.xlsx');
  const workbook = await JSZip.loadAsync(excel.content);
  expect(await workbook.file('xl/worksheets/sheet3.xml')!.async('string')).toContain('Min Htet');
  expect(await workbook.file('xl/worksheets/sheet4.xml')!.async('string')).toContain('19 Nov 2026');
  await fits(page);
});

test('teachers can move between session records and analytics without losing their class, subject or month', async ({
  page,
}, info) => {
  await start(page, 'TEACHER');
  await page.addInitScript(() => sessionStorage.setItem('user_role', 'ADMIN'));
  const rows = students.map(({ name, code, ...row }) => ({
    ...row,
    canViewStudent: row.studentId !== 'c',
    studentName: name,
    studentCode: code,
    subjectName: 'Biology',
  }));
  await page.route('**/api/reports/session-attendance?**', (route) =>
    route.fulfill({
      json: {
        rows,
        subjectStats: [
          { subjectName: 'Biology', totalStudents: 3, totalSessions: 5, totalRecords: 12, avgRate: 75 },
        ],
      },
    }),
  );
  let params = new URLSearchParams();
  await page.route('**/api/analytics/attendance?**', (route) => {
    params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: analytics('session') });
  });
  await page.goto('/attendance/session-reports');
  await page.getByLabel('Month', { exact: true }).fill('2026-11');
  await select(page, 'Class', className);
  await select(page, 'Subject', 'Biology');
  await expect(page.getByRole('link', { name: 'Ada Lin' })).toHaveAttribute('href', '/students/a');
  await expect(page.getByRole('link', { name: 'Mi Chan' })).toHaveCount(0);
  await expect(page.getByRole('rowheader', { name: 'Mi Chan' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('sessions.png') });
  await page.getByRole('button', { name: 'Below 80%' }).click();
  await expect(page.getByRole('table', { name: 'Subject summary' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByRole('link', { name: 'View analytics' }).click();
  await expect(page.getByRole('button', { name: 'By subject' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'By teacher' })).toHaveCount(0);
  expect(Object.fromEntries(params)).toMatchObject({
    mode: 'session',
    classId: 'c1',
    subjectId: 'bio',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
  });
  const excel = await download(page, 'Download Excel');
  const zip = await JSZip.loadAsync(excel.content);
  expect(await zip.file('xl/workbook.xml')!.async('string')).not.toContain('By teacher');
  await page.getByRole('link', { name: 'November 2026 report' }).click();
  await expect(page.locator('.report-params')).toContainText('Biology');
  await expect(page.locator('.report-params')).toContainText(className);
  await expect(page.locator('.report-params')).toContainText('November 2026');
  await fits(page);
});

test('a late response cannot replace new analytics, and errors, empty data and zero rates stay distinct', async ({
  page,
}) => {
  await start(page);
  let resume!: () => void;
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let attempts = 0;
  await page.route('**/api/analytics/attendance?**', async (route) => {
    const mode = new URL(route.request().url()).searchParams.get('mode');
    if (mode === 'daily') {
      await wait;
      return route.fulfill({ json: analytics('daily') });
    }
    if (++attempts === 1) return route.fulfill({ status: 503, json: { error: 'Service unavailable' } });
    const row = { total: 1, present: 0, late: 0, absent: 1, excused: 0, uniqueStudents: 1, rate: 0 };
    return route.fulfill({
      json:
        attempts === 2
          ? { mode, overall: { ...row, totalRecords: 0 }, trend: [], byClass: [] }
          : {
              mode,
              overall: { ...row, totalRecords: 1 },
              trend: [{ date: '2026-11-01', ...row }],
              byClass: [{ className, ...row }],
            },
    });
  });
  const pending = page.waitForRequest((req) => req.url().includes('/api/analytics/attendance?mode=daily'));
  await page.goto('/analytics/attendance');
  await pending;
  await page.getByRole('button', { name: 'Class sessions' }).click();
  await expect(page.getByRole('alert')).toContainText('Service unavailable');
  resume();
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByText('No session attendance recorded', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download Excel' })).toBeDisabled();
  if (test.info().project.use.isMobile) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Last month' }).click();
  await expect(page.locator('dd').filter({ hasText: '0%' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download Excel' })).toBeEnabled();
});
