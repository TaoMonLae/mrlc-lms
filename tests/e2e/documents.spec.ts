import { expect, test, type Page } from '@playwright/test';
import { CURRENT_RELEASE } from '../../src/data/releases';

test.use({ serviceWorkers: 'block' });
const school = { name: 'Mon Refugee Learning Centre', contactPhone: '+60 12 345 6789' };
const student = {
  id: 's1',
  name: 'Aye Mon',
  code: 'ST-2026-001',
  className: 'GED Foundation',
  academicYear: '2026–2027',
  status: 'ACTIVE',
};
const report = {
  id: 'doc1',
  type: 'REPORT_CARD',
  status: 'ACTIVE',
  studentName: student.name,
  studentCode: student.code,
  className: student.className,
  documentNumber: 'MRLC-RC-20261213010600123-1A2B3C',
  verifyToken: 'verify-sample-123456',
  term: 'Term 1',
  issueDate: '2026-10-01T16:10:00Z',
  downloadCount: 1,
  issuedById: 'user',
  issuedByName: 'Mia Lee',
};
const card = {
  ...report,
  id: 'doc2',
  type: 'STUDENT_ID_CARD',
  documentNumber: 'MRLC-ID-2026-0001',
  term: '2026–2027',
  expiryDate: '2035-07-31T15:59:59.999Z',
};
const previous = {
  ...card,
  id: 'doc3',
  term: '2022–2023',
  issueDate: '2022-08-12',
  expiryDate: '2023-07-31T15:59:59.999Z',
  documentNumber: 'MRLC-ID-2022-0002',
};
const docs = [
  report,
  card,
  {
    ...report,
    id: 'doc4',
    studentName: 'Hnin Wai',
    studentCode: 'ST-2026-002',
    type: 'TRANSCRIPT',
    documentNumber: 'MRLC-TR-2026-0036',
    status: 'CANCELLED',
  },
  {
    ...report,
    id: 'doc5',
    term: 'Term 2',
    type: 'PROGRESS_REPORT',
    studentName: 'Min Soe',
    studentCode: 'ST-2026-003',
    documentNumber: 'MRLC-PR-2026-0031',
    status: 'REISSUED',
  },
  previous,
];
const payload = {
  school,
  student,
  subjects: [
    { subjectId: 'science', name: 'GED_Science', average: 85, letter: 'A' },
    { subjectId: 'math', name: 'GED_MATH', average: 0, letter: 'F' },
  ],
  termAverage: 42.5,
  letter: 'F',
  attendance: { total: 3, present: 2, absent: 0, late: 0, excused: 1, rate: 66.7 },
  participation: {
    from: '2026-02',
    to: '2026-04',
    months: [{ month: '2026-04' }],
    averages: { cooking: 5, respect: 5 },
    total: { rated: 2, total: 10, max: 10, complete: false },
  },
};
const unavailable = { status: 503, json: { error: 'Service unavailable' } };
async function setup(page: Page, role = 'ADMIN') {
  const user = {
    id: 'user',
    role,
    firstName: 'Mia',
    lastName: 'Lee',
    isActive: true,
    studentId: role === 'STUDENT' ? student.id : undefined,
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
    if (path === '/api/auth/me') return route.fulfill({ json: { user } });
    if (path.endsWith('/stream'))
      return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
    if (path === '/api/documents') return route.fulfill({ json: docs });
    if (path === '/api/documents/eligible-classes')
      return route.fulfill({ json: [{ id: 'c1', name: student.className, studentCount: 32 }] });
    if (path === '/api/documents/eligible-students') return route.fulfill({ json: [student] });
    if (path === '/api/documents/doc1') return route.fulfill({ json: { ...report, payload } });
    if (path === '/api/documents/doc2') return route.fulfill({ json: { ...card, payload: { student, school } } });
    if (path === '/api/reports/summary')
      return route.fulfill({
        json: { students: 42, exams: 5, classes: 3, attendanceRate: 0, feeCollectionRate: 75 },
      });
    return route.fulfill({ json: path.includes('settings') ? school : [] });
  });
}

async function fit(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(1);
}

test('register filters by current validity, identifies copies and handles failed refreshes', async ({
  page,
}, info) => {
  await setup(page);
  let fail = false;
  await page.route('**/api/documents', (route) => route.fulfill(fail ? unavailable : { json: docs }));
  await page.goto('/documents');
  const list = page.getByRole('region', { name: 'Issued documents' });
  await expect(list.getByRole('button', { name: 'Active 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open chat' })).toHaveCount(0);
  await fit(page);
  await page.screenshot({ path: info.outputPath('register.png'), fullPage: true });
  await list.getByRole('button', { name: 'Expired 1' }).click();
  await expect(list.getByText(previous.documentNumber, { exact: true }).filter({ visible: true })).toBeVisible();
  await list.getByRole('searchbox').fill('ST-2026-002');
  await list.getByRole('button', { name: 'Clear filters' }).click();
  await list.getByRole('combobox', { name: 'Document type' }).click();
  await page.getByRole('option', { name: 'Report Card', exact: true }).click();
  await list.getByRole('button', { name: 'More actions for ' + report.documentNumber }).click();
  await page.getByRole('menuitem', { name: 'Cancel document' }).click();
  fail = true;
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel document' }).click();
  await expect(list.getByRole('alert')).toContainText('could not be loaded');
  fail = false;
  await list.getByRole('button', { name: 'Try again' }).click();
  await expect(list.getByRole('button', { name: 'Active 1' })).toBeVisible();
});

test('issue form retries recipient lookup, validates dates and links to duplicate', async ({ page }, info) => {
  await setup(page, 'TEACHER');
  let failed = true;
  await page.route('**/api/documents/eligible-students', (route) =>
    route.fulfill(failed ? unavailable : { json: [student] }),
  );
  let saved: Record<string, string> | undefined;
  await page.route('**/api/documents', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    saved = route.request().postDataJSON();
    return route.fulfill({ status: 409, json: { error: 'Duplicate', existingDocument: report } });
  });
  await page.goto('/documents');
  await page.getByRole('button', { name: 'Issue document', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Issue a document' });
  await expect(panel.getByRole('alert')).toContainText('Could not load students');
  failed = false;
  await panel.getByRole('button', { name: 'Retry' }).click();
  await panel.getByText('Search by name or student ID').click();
  const search = page.getByRole('combobox', { name: 'Search students' });
  await search.fill(student.code);
  await search.press('Enter');
  await panel.getByLabel('From', { exact: true }).fill('2000-01');
  await expect(panel.getByRole('button', { name: 'Issue report card' })).toBeDisabled();
  await panel.getByLabel('To', { exact: true }).fill('2025-04');
  await panel.getByLabel('From', { exact: true }).fill('2025-01');
  await panel.getByLabel(/Term or period/).fill(' Term 1 ');
  await fit(page);
  await page.screenshot({ path: info.outputPath('issue.png'), fullPage: true });
  await panel.getByRole('button', { name: 'Issue report card' }).click();
  await expect(panel.getByRole('link', { name: 'Open ' + report.documentNumber })).toHaveAttribute(
    'href',
    '/documents/doc1/print',
  );
  expect(saved).toEqual({
    studentId: 's1',
    term: 'Term 1',
    type: 'REPORT_CARD',
    participationFrom: '2025-01',
    participationTo: '2025-04',
  });
});

test('class confirmation resets when the term changes and partial failures remain visible', async ({ page }) => {
  await setup(page);
  let requests = 0;
  await page.route('**/api/documents/bulk', (route) => {
    requests++;
    return route.fulfill({ json: { className: student.className, generated: 29, skipped: 2, failed: 1 } });
  });
  await page.goto('/documents');
  await page.getByRole('button', { name: 'Issue document', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Issue a document' });
  await panel.getByRole('button', { name: 'Whole class' }).click();
  await panel.getByText('Choose a class', { exact: true }).click();
  await page.getByRole('option', { name: /GED Foundation/ }).click();
  await panel.getByRole('button', { name: 'Issue to class' }).click();
  await expect(panel.getByRole('button', { name: /Confirm 32/ })).toBeVisible();
  await panel.getByLabel(/Term or period/).fill('Final');
  await panel.getByRole('button', { name: 'Issue to class' }).click();
  expect(requests).toBe(0);
  await panel.getByRole('button', { name: /Confirm 32/ }).click();
  await expect(panel.getByRole('alert')).toContainText('29 issued · 2 already issued · 1 failed');
  expect(requests).toBe(1);
});

test('students can retry, view a QR-linked report, return from a card and see expired copies separately', async ({
  page,
}, info) => {
  await setup(page, 'STUDENT');
  let failed = true;
  await page.route('**/api/student/documents', (route) =>
    route.fulfill(failed ? unavailable : { json: [report, card, previous] }),
  );
  await page.goto('/student/documents');
  await expect(page.getByRole('alert')).toContainText('Could not load');
  failed = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('region', { name: 'Previous documents' })).toContainText('Expired');
  await expect(page.getByText(/Issued 2 Oct 2026/).first()).toBeVisible();
  await fit(page);
  await page.screenshot({ path: info.outputPath('student.png'), fullPage: true });
  await page.locator('[href="/documents/doc2/id-card"]').click();
  await expect(page.locator('.id-card-face')).toHaveCount(2);
  if (!info.project.use.isMobile) {
    const pdf = await page.pdf({ path: info.outputPath('student-card.pdf'), preferCSSPageSize: true });
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const cardFile = await getDocument({ data: new Uint8Array(pdf), useSystemFonts: true }).promise;
    expect(cardFile.numPages).toBe(2);
    await cardFile.destroy();
  }
  await page.getByText('Back to My Documents').click();
  await page.locator('[href="/documents/doc1/print"]').click();
  await expect(page.getByAltText('Verification QR code')).toBeVisible();
  await expect(page.locator('#doc-sheet a')).toHaveAttribute(
    'href',
    new RegExp('/verify/' + report.verifyToken + '$'),
  );
  await expect(page.locator('#doc-sheet')).toContainText('0.0%');
  await fit(page);
  await page.screenshot({ path: info.outputPath('print-sheet.png'), fullPage: true });
  if (!info.project.use.isMobile) {
    const pdf = await page.pdf({ path: info.outputPath('report-card.pdf'), preferCSSPageSize: true });
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const file = await getDocument({ data: new Uint8Array(pdf), useSystemFonts: true }).promise;
    expect(file.numPages).toBe(1);
    await file.destroy();
  }
});

test('public verification distinguishes a service failure, missing record and cancellation', async ({
  page,
}, info) => {
  await setup(page);
  let status = 503;
  await page.route('**/api/verify/*', (route) =>
    route.fulfill({
      status,
      json:
        status === 200
          ? {
              ...report,
              documentType: 'Term Report Card',
              studentName: 'A long student name for mobile verification',
              school,
              valid: false,
              status: 'CANCELLED',
              cancelledReason: 'Internal note',
            }
          : { error: 'Failed' },
    }),
  );
  await page.goto('/verify/sample');
  await expect(page.getByText('Verification unavailable')).toBeVisible();
  status = 404;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Document not found')).toBeVisible();
  status = 200;
  await page.goto('/verify/other');
  await expect(page.getByText('Cancelled document')).toBeVisible();
  await expect(page.getByText('Internal note')).toHaveCount(0);
  await fit(page);
  await page.screenshot({ path: info.outputPath('verification.png') });
});

test('the report directory stays usable during summary errors and shows zero attendance', async ({
  page,
}, info) => {
  await setup(page);
  let failed = true;
  await page.route('**/api/reports/summary', (route) => (failed ? route.fulfill(unavailable) : route.fallback()));
  await page.goto('/reports');
  const main = page.locator('#main-content');
  await expect(main.getByRole('link', { name: /Fee payments/ })).toHaveAttribute('href', '/reports/fees');
  await expect(main.getByRole('alert')).toContainText('Summary figures are unavailable');
  failed = false;
  await main.getByRole('button', { name: 'Retry summary' }).click();
  await expect(main.getByText('0% today')).toBeVisible();
  await fit(page);
  await page.screenshot({ path: info.outputPath('directory.png'), fullPage: true });
});

test('teachers see only academic reports and can retry history separately', async ({ page }, info) => {
  await setup(page, 'TEACHER');
  let failed = true;
  await page.route('**/api/reports/generations', (route) =>
    route.fulfill(
      failed
        ? unavailable
        : {
            json: [
              {
                id: 'r1',
                reportName: 'Class attendance',
                createdAt: '2026-10-02',
                status: 'COMPLETED',
                fileUrl: null,
              },
            ],
          },
    ),
  );
  await page.goto('/teacher/reports');
  const main = page.locator('#main-content');
  await expect(main.getByRole('link', { name: /Session attendance/ })).toHaveAttribute(
    'href',
    '/attendance/session-reports',
  );
  await expect(main.getByText('Fee payments')).toHaveCount(0);
  await main.getByRole('button', { name: 'Saved report history' }).click();
  await expect(main.getByRole('alert')).toContainText('Could not load');
  failed = false;
  await main.getByRole('button', { name: 'Retry history' }).click();
  await expect(main.getByText('Class attendance')).toBeVisible();
  await fit(page);
  await page.screenshot({ path: info.outputPath('teacher-reports.png'), fullPage: true });
});

test('daily attendance keeps student links on the attendance navigation route', async ({ page }) => {
  await setup(page);
  await page.route('**/api/reports/attendance**', (route) =>
    route.fulfill({
      json: {
        rows: [
          {
            studentId: student.id,
            name: student.name,
            code: student.code,
            className: student.className,
            ...payload.attendance,
          },
        ],
        classAverage: 66.7,
        perfectCount: 0,
        atRiskCount: 1,
      },
    }),
  );
  await page.goto('/attendance/reports');
  await expect(page.getByRole('link', { name: student.name })).toHaveAttribute('href', '/students/s1');
  await expect(page.getByRole('button', { name: 'Download Excel' })).toBeEnabled();
});
