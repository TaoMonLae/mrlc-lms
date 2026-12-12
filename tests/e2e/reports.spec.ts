import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { CURRENT_RELEASE } from '../../src/data/releases';

test.use({ serviceWorkers: 'block' });

const className = 'GED Foundation';
const student = { studentCode: 'S-001', studentName: 'Ada Lin', className };
const record = {
  ...student,
  subjectName: 'Biology',
  total: 4,
  present: 2,
  absent: 0,
  late: 1,
  excused: 1,
  rate: 75,
};

async function setup(page: Page, role = 'ADMIN') {
  const user = {
    id: 'report-test',
    role,
    firstName: 'Test',
    lastName: 'Educator',
    isActive: true,
    cursorEffect: 'NONE',
  };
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
    if (path === '/api/reports/class-options') return route.fulfill({ json: [{ id: 'c1', name: className }] });
    if (path === '/api/subjects') return route.fulfill({ json: [{ id: 'bio', name: 'Biology' }] });
    return route.fulfill({ json: path.includes('settings') ? { name: 'Test School' } : [] });
  });
}

async function select(page: Page, label: string, name: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

async function download(page: Page, name: string) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name }).click();
  const file = await pending;
  return { filename: file.suggestedFilename(), content: await readFile(await file.path()) };
}

async function checkWidth(page: Page) {
  const report = page.locator('.report-print');
  await expect(report).toBeVisible();
  const bounds = await report.boundingBox();
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(await report.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
}

test('attendance uses school month, preserves applied filters and prints the complete roster', async ({
  page,
}, info) => {
  await setup(page);
  await page.clock.setFixedTime(new Date('2026-11-30T16:15:00Z'));
  const rows = Array.from({ length: 95 }, (_, i) => ({
    ...record,
    name: 'Learner ' + (i + 1),
    code: 'Student-' + (i + 1),
  }));
  let lastUrl = new URL('http://localhost');
  await page.route('**/api/reports/attendance**', (route) => {
    lastUrl = new URL(route.request().url());
    return route.fulfill({ json: { rows, classAverage: 75, perfectCount: 0, atRiskCount: rows.length } });
  });
  await page.goto('/reports/attendance');
  await expect(page.getByRole('columnheader', { name: 'Excused' })).toHaveCount(1);
  expect(lastUrl.searchParams.get('month')).toBe('2026-12');
  await select(page, 'Class', className);
  await expect(page.getByRole('button', { name: 'Print / PDF' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download Excel' })).toBeDisabled();
  await expect(page.locator('.report-params')).toContainText('All Classes');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.locator('.report-params')).toContainText(className);
  expect(lastUrl.searchParams.get('classId')).toBe('c1');
  await checkWidth(page);
  const firstCell = page.getByRole('rowheader', { name: 'Learner 1', exact: true });
  const bounds = await firstCell.boundingBox();
  expect(bounds!.width).toBeGreaterThanOrEqual(110);
  if (info.project.use.isMobile) {
    const region = page.getByRole('region', { name: 'Daily attendance' });
    await region.evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
    });
    expect(await region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    expect((await firstCell.boundingBox())!.x).toBeCloseTo(bounds!.x);
    await region.evaluate((el) => {
      el.scrollLeft = 0;
    });
  }
  if (!info.project.use.isMobile) {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdf = await page.pdf({ preferCSSPageSize: true });
    const document = await getDocument({ data: new Uint8Array(pdf), useSystemFonts: true }).promise;
    try {
      expect(document.numPages).toBeGreaterThan(1);
      const pages: string[] = [];
      for (let index = 1; index <= document.numPages; index++) {
        const sheet = await document.getPage(index);
        const content = await sheet.getTextContent();
        pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
      }
      const text = pages.join(' ').replace(/\s+/g, ' ');
      expect(text).toContain('Test School');
      expect(text).toContain('Learner 95');
      expect(text).toContain('Test Educator');
      expect(text).not.toContain('Download Excel');
      expect(pages[1]).toContain('Excused');
    } finally {
      await document.destroy();
    }
  }
});

test('session attendance keeps CSV text safe and Excel includes both tables', async ({ page }) => {
  await setup(page);
  const name = 'မန်, "A"';
  const result = {
    rows: [{ ...record, studentName: name, studentCode: '=2+2' }],
    overall: { totalRecords: 4, overallRate: 75, perfectCount: 0, atRiskCount: 1 },
    subjectStats: [{ subjectName: 'Biology', totalStudents: 1, totalSessions: 4, totalRecords: 4, avgRate: 75 }],
  };
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/reports/session-attendance**', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.has('classId') && !params.has('subjectId')) {
      await hold;
      return route.fulfill({ json: { ...result, rows: [{ ...record, studentName: 'Earlier selection' }] } });
    }
    return route.fulfill({ json: result });
  });
  await page.goto('/attendance/session-reports');
  await expect(page.getByRole('rowheader', { name })).toBeVisible();
  await page.getByLabel('Month', { exact: true }).fill('');
  await expect(page.getByRole('alert')).toContainText('Choose a month');
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await page.getByLabel('Month', { exact: true }).fill('2026-03');
  const pending = page.waitForRequest(
    (req) => req.url().includes('/api/reports/session-attendance?') && req.url().includes('classId=c1'),
  );
  await select(page, 'Class', className);
  await pending;
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await expect(page.locator('.report-print')).toHaveCount(0);
  await select(page, 'Subject', 'Biology');
  await expect(page.locator('.report-params')).toContainText('Biology');
  release();
  const csv = await download(page, 'Export CSV');
  expect(csv.filename).toBe('session-attendance-2026-03.csv');
  expect(csv.content.toString()).toContain('"မန်, ""A""","\'=2+2"');
  const excel = await download(page, 'Download Excel');
  expect(excel.filename).toBe('session-attendance-2026-03.xlsx');
  const zip = await JSZip.loadAsync(excel.content);
  expect(await zip.file('xl/worksheets/sheet1.xml')!.async('string')).toContain('March 2026');
  expect(await zip.file('xl/worksheets/sheet2.xml')!.async('string')).toContain('Subject summary');
  await expect(page.getByText('Earlier selection')).toHaveCount(0);
  await checkWidth(page);
});

test('student profiles distinguish unavailable filters, request errors and empty rosters', async ({ page }) => {
  await setup(page, 'TEACHER');
  let fail = true;
  await page.route('**/api/reports/class-options', (route) =>
    fail ? route.fulfill({ status: 503, json: { error: 'Class issue' } }) : route.fallback(),
  );
  await page.route('**/api/reports/students**', (route) => {
    if (fail) return route.fulfill({ status: 503, json: { error: 'Roster unavailable' } });
    const rows = new URL(route.request().url()).searchParams.has('classId')
      ? [
          {
            name: 'Ada Lin',
            code: 'S-001',
            className,
            gender: 'Female',
            dob: '2012-05-08',
            guardianName: 'Ai Lin',
            guardianPhone: '+60 123456789',
          },
        ]
      : [];
    return route.fulfill({ json: { rows } });
  });
  await page.goto('/reports/students');
  await expect(page.getByRole('alert')).toContainText('Roster unavailable');
  await expect(page.getByRole('link', { name: 'Back to Reports' })).toHaveAttribute('href', '/teacher/reports');
  fail = false;
  await page.getByRole('button', { name: 'Retry loading class list' }).click();
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByText(/No students found/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download Excel' })).toBeDisabled();
  await select(page, 'Class', className);
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByRole('cell', { name: '+60 123456789' })).toBeVisible();
  await checkWidth(page);
});

test('accountants can filter fees and download numeric amounts', async ({ page }) => {
  await setup(page, 'ACCOUNTANT');
  const result = {
    currency: 'MYR',
    totalExpected: 100.5,
    totalCollected: 30,
    outstanding: 70.5,
    rows: [{ ...student, expected: 100.5, paid: 30, balance: 70.5, status: 'PARTIAL' }],
  };
  let status: string | null = null;
  await page.route('**/api/reports/fees**', (route) => {
    status = new URL(route.request().url()).searchParams.get('status');
    return route.fulfill({ json: result });
  });
  await page.goto('/reports/fees');
  await expect(page.getByRole('link', { name: 'Back to Fees' })).toHaveAttribute('href', '/fees');
  await select(page, 'Payment status', 'Partial payment');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.locator('.report-params')).toContainText('Partial payment');
  expect(status).toBe('PARTIAL');
  const { content } = await download(page, 'Download Excel');
  const zip = await JSZip.loadAsync(content);
  expect(await zip.file('xl/worksheets/sheet1.xml')!.async('string')).toContain('<v>70.5</v>');
  await checkWidth(page);
});

test('exam and class tables distinguish missing results from zero grades', async ({ page }) => {
  await setup(page, 'TEACHER');
  const subjects = ['Biology', 'Maths'];
  await page.route('**/api/reports/exams**', (route) =>
    route.fulfill({
      json: {
        subjects,
        rows: [{ ...student, scores: { Biology: 0 }, average: 0, grade: 'F' }],
      },
    }),
  );
  await page.route('**/api/reports/classes', (route) =>
    route.fulfill({
      json: {
        subjects,
        rows: [{ className, totalStudents: 12, subjectAverages: { Biology: 0 }, overall: 0 }],
        schoolAverages: { Biology: 0 },
        schoolOverall: 0,
      },
    }),
  );
  for (const route of ['exams', 'classes']) {
    await page.goto('/reports/' + route);
    const body = page.locator('.report-table tbody');
    await expect(body.getByText('0', { exact: true })).toHaveCount(2);
    await expect(body.getByText('—', { exact: true })).toHaveCount(1);
    await checkWidth(page);
  }
  await expect(page.locator('.report-table tfoot')).toContainText('—');
});

test('monthly report does not treat missing attendance as zero or round away cents', async ({ page }) => {
  await setup(page);
  await page.route('**/api/reports/monthly-summary**', (route) =>
    route.fulfill({
      json: {
        activeStudents: 24,
        activeTeachers: 5,
        avgAttendance: null,
        openCases: 0,
        feeCollection: 132.45,
        currency: 'MYR',
        casesByCategory: [],
      },
    }),
  );
  await page.goto('/reports/monthly-summary');
  await expect(page.getByText('No records', { exact: true })).toBeVisible();
  await expect(page.locator('.report-print')).toContainText('132.45');
  await expect(page.getByText('No cases opened this month.')).toBeVisible();
  await checkWidth(page);
});
