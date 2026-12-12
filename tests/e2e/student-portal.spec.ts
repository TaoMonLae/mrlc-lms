import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { download, setup } from './reportFixture';

test.use({ serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });

async function checkPage(page: Page, name: string, selector = '#main-content') {
  const main = page.locator(selector);
  expect(await main.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  if (process.env.PORTAL_SHOTS) await page.screenshot({
    path: process.env.PORTAL_SHOTS + '/' + name + page.viewportSize()!.width + '.png', scale: 'css',
  });
  const results = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations.filter(item => ['critical', 'serious'].includes(item.impact)).map(item => [
    item.id, item.nodes.map(node => node.target),
  ])).toEqual([]);
}

test('attendance period and type control the records, rate and downloadable report', async ({ page }) => {
  await setup(page, 'STUDENT');
  await page.clock.setFixedTime(new Date('2026-03-31T02:00:00Z'));
  let failed = true;
  await page.route('**/api/student/attendance*', route => {
    if (failed) return route.fulfill({ status: 503, json: { error: 'Unavailable' } });
    const params = new URL(route.request().url()).searchParams;
    const sessions = params.get('mode') === 'sessions';
    const month = params.get('month');
    const records = month === '2026-01' ? [] : [
      { id: 'a', date: month + '-01', status: 'LATE', subject: sessions ? 'Mathematics' : 'GED Foundation', time: sessions ? '09:00' : '', remarks: '=note, "late"' },
      { id: 'b', date: month + '-02', status: 'PRESENT', subject: 'GED Foundation', remarks: '' },
      { id: 'c', date: month + '-03', status: 'ABSENT', subject: 'GED Foundation', remarks: 'Medical appointment' },
    ];
    return route.fulfill({ json: { records, summary: { total: records.length, present: 1, late: 1, absent: 1, excused: 0, percentage: 66.7 } } });
  });
  await page.goto('/student/attendance');
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('Could not load attendance');
  failed = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('1 Mar 2026', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByText('1 Feb 2026', { exact: true })).toBeVisible();
  await expect(page.getByText('66.7%')).toBeVisible();
  await checkPage(page, 'attendance');
  await page.getByLabel('Attendance type').selectOption('sessions');
  await expect(page.getByText('Mathematics')).toBeVisible();
  const file = await download(page, 'Export CSV');
  expect(file.filename).toBe('attendance-sessions-2026-02.csv');
  expect(file.content.toString()).toContain('"2026-02-01","09:00","Mathematics","Late","\'=note, ""late"""');
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByText(/No class sessions/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await page.getByRole('button', { name: 'This month' }).click();
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled();
});

const fees = [
  { id: 'partial', amount: 100, paidAmount: 40.25, status: 'PARTIAL', currency: 'MYR', dueDate: '2026-02-01', receiptNumber: 'RC-200', description: 'Tuition', paymentMethod: 'BANK_TRANSFER', paidDate: '2026-01-27' },
  { id: 'assignment-us', amount: 20, paidAmount: 0, status: 'PENDING', currency: 'USD', dueDate: '2027-12-01', description: 'Materials' },
  { id: 'void', amount: 90, status: 'WAIVED', currency: 'MYR', description: 'Voided charge', dueDate: '2026-01-01' },
];

test('fee history separates currencies, prints all charges and opens genuine receipt links', async ({ page }) => {
  await setup(page, 'STUDENT');
  await page.addInitScript(() => localStorage.setItem('mrlc-lms-theme', 'dark'));
  await page.route('**/api/fees', route => route.fulfill({ json: fees }));
  let failReceipt = true;
  await page.route('**/api/fees/partial', route => failReceipt ? route.fulfill({ status: 503, json: { error: 'Unavailable' } }) : route.fulfill({ json: {
    ...fees[0], studentName: 'Test Student', collections: [
      { id: 'a', amount: 15.25, paymentDate: '2026-01-27', paymentMethod: 'BANK_TRANSFER', currency: 'MYR' },
      { id: 'b', amount: 25, paymentDate: '2026-01-20', paymentMethod: 'CASH', currency: 'MYR' },
    ],
  } }));
  await page.goto('/student/fees');
  const totals = page.getByRole('region', { name: 'Account totals' });
  await expect(totals).toContainText('MYR 59.75');
  await expect(totals).toContainText('USD 20.00');
  await expect(page.getByText('Pay Now')).toHaveCount(0);
  await checkPage(page, 'fees');
  await page.getByLabel('Filter fee history').selectOption('receipts');
  await expect(page.getByText('Voided charge')).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByText('Voided charge')).toBeVisible();
  await expect(page.getByText('Print full statement')).toBeHidden();
  if (process.env.PORTAL_SHOTS) await page.pdf({ path: process.env.PORTAL_SHOTS + '/fees' + page.viewportSize()!.width + '.pdf' });
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('link', { name: 'Receipt RC-200' }).click();
  await expect(page.getByRole('heading', { name: 'Receipt unavailable' })).toBeVisible();
  failReceipt = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('heading', { name: 'Receipt RC-200' })).toBeVisible();
  await expect(page.getByText('20 Jan 2026 · CASH')).toBeVisible();
  await expect(page.getByText('27 Jan 2026 · BANK TRANSFER')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Verify receipt' })).toHaveAttribute('href', /\/verify\/payment\/partial$/);
  await checkPage(page, 'receipt');
  await expect(page.getByRole('button', { name: 'Record Additional Payment' })).toHaveCount(0);
});

test('dashboard distinguishes load failure from zero and links directly to the released result and resource', async ({ page }) => {
  await setup(page, 'STUDENT');
  for (const path of ['daily-quest', 'games/word-trail', 'student/badges']) {
    await page.route('**/api/' + path, route => route.fulfill({ status: 404, json: {} }));
  }
  let failed = true;
  await page.route('**/api/student/dashboard', route => failed ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: {
    className: 'Arts & Sciences', academicYear: '2026', currency: 'MYR',
    stats: { feeBalance: 0, attendanceRate: 75, examAverage: 80, classSize: 28 },
    upcomingExams: [], recentResults: [{ id: 'a1', title: 'Ratios & rates', subject: 'Math', grade: 'A', date: '2026-02-01', score: '8/10' }],
  } }));
  await page.route('**/api/library', route => route.fulfill({ json: [{ id: 'book', title: 'Statistics', type: 'PDF' }] }));
  await page.goto('/student/dashboard');
  await expect(page.getByRole('alert')).toContainText('Could not load');
  failed = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('link', { name: /Fee balance.*Nothing due/i })).toHaveAttribute('href', '/student/fees');
  await expect(page.getByRole('link', { name: /Ratios & rates/ })).toHaveAttribute('href', '/exam2/attempts/a1/result');
  await expect(page.getByRole('link', { name: /Statistics/ })).toHaveAttribute('href', '/library/book');
  await checkPage(page, 'dashboard');
});

test('family fees and printed summary show a balance for each currency', async ({ page }) => {
  await setup(page, 'GUARDIAN');
  const student = { id: 's', name: 'Test Learner', studentCode: 'S1', className: 'GED', unreadReplies: 0 };
  await page.route('**/api/family/students', route => route.fulfill({ json: [student] }));
  await page.route('**/api/family/students/s/overview', route => route.fulfill({ json: {
    student, access: { scopes: ['FEES'] }, asOf: '2026-12-01', today: '2026-12-01', attendance: [], alerts: {}, unreadReplies: 0,
    fees: [{ ...fees[0], balance: 59.75 }, { ...fees[1], balance: 20 }],
  } }));
  await page.goto('/family?student=s&view=fees');
  await expect(page.getByText('Balance to pay', { exact: true })).toHaveCount(2);
  await checkPage(page, 'family', '#family-main');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.official-doc')).toContainText('59.75');
  await expect(page.locator('.official-doc')).toContainText('20.00');
});
