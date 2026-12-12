import { test, expect, type Page } from '@playwright/test';
import { setup } from './reportFixture';

const applicant = {
  id: 'a1',
  applicantName: 'မိသီရိ',
  status: 'INTERVIEW_SCHEDULED',
  applicationNo: 'APP-2026-0001',
  guardianName: 'Rina Lee',
  targetLevel: 'GED',
  guardianPhone: '010 000 0000',
  email: 'test@example.test',
  boardingType: 'DAY',
  submittedAt: '2026-05-10T10:00:00Z',
  interviewAt: '2026-05-20T02:30:00Z',
  documents: [
    { id: 'doc1', title: 'Previous school report', documentType: 'SCHOOL_RECORD', checklistStatus: 'PENDING' },
    { id: 'doc2', title: 'Guardian document', documentType: 'GUARDIAN_DOC', checklistStatus: 'VERIFIED' },
    { id: 'doc3', title: 'ID card', documentType: 'IDENTITY', checklistStatus: 'NOT_REQUIRED' },
  ],
  timeline: [{ id: 't1', title: 'Application submitted', createdAt: '2026-05-10T10:00:00Z' }],
};

const second = {
  ...applicant,
  id: 'a2',
  applicantName: 'Rose Chan',
  applicationNo: 'APP-2026-0002',
  status: 'APPROVED',
  targetLevel: 'Pre-GED',
};

test.use({ timezoneId: 'America/Los_Angeles' });

const fits = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
};

test('review applications', async ({ page }, info) => {
  await setup(page);
  await page.route(
    (url) => url.pathname.startsWith('/api/admissions'),
    (route) => {
      const url = new URL(route.request().url());
      return route.fulfill({
        json: url.pathname.endsWith('/a1')
          ? applicant
          : url.searchParams.has('q')
            ? [second]
            : [applicant, second],
      });
    },
  );
  await page.goto('/admissions');
  await expect(page.getByText('2 applications', { exact: true })).toBeVisible();
  await expect(page.getByText('1 of 2 verified')).toHaveCount(2);
  await page.screenshot({ scale: 'css', path: info.outputPath('queue.png') });
  await fits(page);
  await page.getByRole('searchbox', { name: 'Search applications' }).fill('Rose');
  await expect(page.getByText('1 application', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('UNDER_REVIEW');
  await expect(page.getByText(/No matches/)).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByLabel('Target level').selectOption('GED');
  await page.getByText(applicant.applicantName, { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Application review' })).toBeVisible();
  await expect(page.getByText(/Interview · 20 May 2026 · 10:30 MYT/)).toBeVisible();
  await page.screenshot({ scale: 'css', path: info.outputPath('detail.png') });
  await fits(page);
  await page.getByLabel('Next action').selectOption('interview');
  await expect(page.getByLabel('Interview date and time (MYT)')).toHaveValue('2026-05-20T10:30');
  await page.getByRole('link', { name: 'Back to admissions' }).click();
  await expect(page.getByLabel('Target level')).toHaveValue('GED');
  await expect(page.getByText('1 application', { exact: true })).toBeVisible();
});

test('recover from errors and create an application', async ({ page }, info) => {
  await setup(page);
  let fail = true;
  await page.route(
    (url) => url.pathname.startsWith('/api/admissions'),
    (route) => {
      if (fail) {
        return route.fulfill({ status: 500, json: { error: 'Admissions offline' } });
      }
      if (route.request().method() === 'POST') {
        expect(route.request().postDataJSON()).toMatchObject({
          applicantName: applicant.applicantName,
          guardianName: 'Rina Lee',
        });
        return route.fulfill({ json: applicant });
      }
      return route.fulfill({ json: route.request().url().endsWith('a1') ? applicant : [] });
    },
  );
  await page.goto('/admissions');
  await expect(page.getByText('Admissions offline')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(/No applications yet/)).toBeVisible();
  await page.getByRole('button', { name: 'New application' }).click();
  await page.getByLabel('Full name *').fill(applicant.applicantName);
  await page.screenshot({ scale: 'css', path: info.outputPath('new.png') });
  await page.getByLabel('Guardian name').fill('Rina Lee');
  await fits(page);
  await page.getByRole('button', { name: 'Submit application' }).click();
  await expect(page.getByRole('heading', { name: 'Application review' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit application' }).click();
  await expect(page.getByLabel('Guardian name')).toHaveValue('Rina Lee');
});

test('review, attach a file and enroll in an active class', async ({ page }, info) => {
  await setup(page, 'STAFF');
  await page.addInitScript(() => localStorage.setItem('mrlc-lms-theme', 'dark'));
  let app = { ...applicant };
  const posted: unknown[] = [];
  await page.route(
    (url) => url.pathname.startsWith('/api/admissions'),
    (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path.endsWith('/class-options'))
        return route.fulfill({ json: [{ id: 'c1', name: 'Foundation', academicYear: '2026' }] });
      if (path.endsWith('/documents')) {
        expect(req.postDataBuffer()?.toString()).toContain('doc1');
        app = {
          ...app,
          documents: app.documents.map((doc) =>
            doc.id === 'doc1'
              ? { ...doc, fileUrl: '/test', fileName: 'school.pdf', checklistStatus: 'RECEIVED' }
              : doc,
          ),
        };
        return route.fulfill({ json: app.documents[0] });
      }
      if (path.endsWith('/decision')) {
        posted.push(req.postDataJSON());
        app = { ...app, status: 'APPROVED' };
      }
      if (path.endsWith('/convert')) {
        posted.push(req.postDataJSON());
        return route.fulfill({
          json: {
            student: {
              studentCode: 'ST-2026-001',
              user: { email: app.email, firstName: app.applicantName, lastName: '' },
            },
            application: { ...app, status: 'ENROLLED', convertedStudentId: 's1' },
            temporaryPassword: 'fixture-password',
          },
        });
      }
      return route.fulfill({ json: app });
    },
  );
  await page.goto('/admissions/a1');
  await page.getByRole('button', { name: /Attach file to Previous/ }).click();
  await page
    .getByLabel('File *', { exact: true })
    .setInputFiles({ name: 'school.pdf', mimeType: 'application/pdf', buffer: Buffer.from('fixture') });
  await page.getByRole('button', { name: 'Save document' }).click();
  await expect(page.getByRole('button', { name: 'school.pdf' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Decision', exact: true }).selectOption('APPROVED');
  await page.getByLabel('Decision notes').fill('Ready');
  await page.getByRole('button', { name: 'Record decision' }).click();
  await page.getByRole('combobox', { name: 'Class', exact: true }).selectOption('c1');
  await page.screenshot({ scale: 'css', path: info.outputPath('enroll.png') });
  await fits(page);
  await page.getByRole('button', { name: 'Enroll student' }).click();
  await expect(page.getByText('fixture-password')).toBeVisible();
  await page.getByRole('button', { name: "I've saved it" }).click();
  await expect(page.getByText(/Enrollment complete/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open student profile' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit application' })).toHaveCount(0);
  await expect(page.getByLabel('Next action')).toHaveCount(0);
  expect(posted).toEqual([
    { status: 'APPROVED', decisionNotes: 'Ready' },
    expect.objectContaining({ classId: 'c1' }),
  ]);
});
