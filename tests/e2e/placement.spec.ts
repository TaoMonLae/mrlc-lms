import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { PLACEMENT_SECTIONS, scorePlacement, defaultSnapshot } from '../../shared/placementTest';
import { setup, download } from './reportFixture';

const updatedAt = '2026-12-13T10:00:00.000Z';
const settings = {
  id: 'default',
  isOpen: true,
  closedMessage: null,
  timeLimitMinutes: 90,
  retakeWaitDays: 30,
  foundationMastery: 60,
  preGedMastery: 60,
  gedMastery: 60,
  canEdit: true,
  updatedAt,
};
const rows = ['Mya Thu', 'Nai Htun', 'Min Lwin'].map((fullName, index) => ({
  id: String(index),
  fullName,
  referenceNo: 'PT-261213-ABC' + index,
  email: 'applicant' + index + '@example.test',
  contactNumber: '012 345 6789',
  formId: index === 2 ? 'B' : 'A',
  totalCorrect: 42 - index * 12,
  totalQuestions: 60,
  recommendedLevel: 'PRE_GED',
  finalLevel: index === 2 ? null : 'GED',
  status: index === 2 ? 'NEW' : 'REVIEWED',
  flags: index === 2 ? ['SCHOOLING_MISMATCH'] : [],
  sectionScores: scorePlacement({}, { snapshot: defaultSnapshot('A') }).sections,
  submittedAt: '2026-12-12T16:01:00.000Z',
  updatedAt,
  sections: PLACEMENT_SECTIONS,
  review: [],
  writingRating: 'NOT_RATED',
  writingSample: 'My family lived in a small village.',
  reviewNotes: null,
  emailConfigured: true,
  canCreateAdmission: true,
}));
const forms = ['A', 'B'].map((id) => ({
  id,
  name: 'Form ' + id,
  active: true,
  draftCount: 1,
  retiredCount: 0,
  latest: { id: 'v1', version: 1, publishedAt: updatedAt, questionCount: 1 },
  hasChanges: false,
  errorCount: 0,
}));
const bank = (id: string) => ({
  form: forms.find((form) => form.id === id),
  canEdit: true,
  canPublish: true,
  questions: [
    {
      id: 'q1',
      section: 'RLA',
      band: 'FOUNDATION',
      skill: 'Counting',
      prompt: 'How many apples are in basket ' + id + '?',
      options: ['One', 'Two', 'Three'],
      answer: 0,
      active: true,
      sortOrder: 0,
      updatedAt,
    },
  ],
  passages: [{ id: 'p1', title: 'The apples', body: ['There is one apple.'], sortOrder: 0, updatedAt }],
  versions: [],
  validation: { errors: [], warnings: [], blueprint: { RLA: { FOUNDATION: 1 } }, questionCount: 1 },
});

async function check(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
    1,
  );
}

test('search, export and bulk actions use the visible placement page', async ({ page }, info) => {
  await setup(page);
  const bulk: unknown[] = [];
  await page.route(/\/api\/placement-tests/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('export.csv')) return route.fulfill({ contentType: 'text/csv', body: url.search });
    if (url.pathname.endsWith('bulk')) {
      bulk.push(route.request().postDataJSON());
      return route.fulfill({ json: { sent: 1, skipped: [] } });
    }
    const q = url.searchParams.get('q') ?? '';
    const items = rows.filter((row) => row.fullName.includes(q));
    return route.fulfill({
      json: { items, forms: ['A', 'B'], total: items.length, pageSize: 50, counts: { NEW: 1, REVIEWED: 2 } },
    });
  });
  await page.goto('/placement-results');
  await expect(page.getByRole('link', { name: 'Mya Thu' })).toBeVisible();
  await check(page, info, 'results');
  await page.getByRole('checkbox', { name: 'Select Mya Thu' }).check();
  const search = page.getByRole('searchbox', { name: 'Search placement tests' });
  await search.fill('Nai');
  await expect(page.getByText('1 selected')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Nai Htun' })).toBeVisible();
  const csv = await download(page, 'Export CSV');
  expect(csv.content.toString()).toBe('?q=Nai');
  await page.getByRole('checkbox', { name: 'Select all tests on this page' }).check();
  await page.getByRole('button', { name: 'Email results' }).click();
  await expect(page.getByRole('dialog')).toContainText('1 of 1');
  await page.getByRole('button', { name: 'Queue emails' }).click();
  await expect.poll(() => bulk).toEqual([{ action: 'email-results', ids: ['1'] }]);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('link', { name: 'Mya Thu' })).toBeVisible();
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  if (await filters.isVisible()) await filters.click();
  await page.getByLabel('From', { exact: true }).fill('2026-12-13');
  await page.getByLabel('To', { exact: true }).fill('2026-12-12');
  await expect(page.getByText('The end date must be on or after the start date.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
});

test('review drafts stay with the selected applicant', async ({ page }, info) => {
  await setup(page);
  await page.route('**/api/placement-tests/*', (route) => {
    const index = Number(new URL(route.request().url()).pathname.split('/').at(-1));
    return route.fulfill({ json: { ...rows[index], otherAttempts: [rows[1 - index]] } });
  });
  await page.goto('/placement-results/0');
  await expect(page.getByRole('heading', { name: 'Mya Thu' })).toBeVisible();
  await check(page, info, 'detail');
  await page.getByRole('button', { name: 'Email the result' }).click();
  await page.getByLabel('Message to the applicant').fill('Only for Mya Thu');
  await page.getByRole('link', { name: rows[1].referenceNo }).click();
  await page.getByRole('button', { name: 'Leave page' }).click();
  await expect(page.getByRole('heading', { name: 'Nai Htun' })).toBeVisible();
  await expect(page.getByLabel('Message to the applicant')).toHaveCount(0);
  await page.getByRole('button', { name: 'Email the result' }).click();
  await expect(page.getByLabel('Message to the applicant')).toHaveValue('');
  await page.getByLabel('Notes', { exact: true }).fill('Unsaved change');
  await expect(page.getByRole('button', { name: 'Create admission application' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Send email' })).toHaveCount(0);
});

test('settings send only editable fields and reject fractional minutes', async ({ page }, info) => {
  await setup(page);
  let payload: unknown;
  await page.route('**/api/placement-settings', (route) => {
    if (route.request().method() === 'PUT') payload = route.request().postDataJSON();
    return route.fulfill({ json: settings });
  });
  await page.goto('/placement-results/settings');
  const minutes = page.getByLabel('Time limit', { exact: true });
  await minutes.fill('66.5');
  await expect(page.getByText('Enter a whole number from 20 to 240.')).toBeVisible();
  const save = page.getByRole('button', { name: 'Save settings' });
  await expect(save).toBeDisabled();
  await minutes.fill('65');
  await check(page, info, 'settings');
  await save.click();
  const { id, canEdit, updatedAt: expectedUpdatedAt, ...rest } = settings;
  await expect.poll(() => payload).toEqual({ ...rest, timeLimitMinutes: 65, expectedUpdatedAt });
});

test('question bank handles slow forms and unavailable marking rules', async ({ page }, info) => {
  await setup(page);
  let slow: () => void;
  const waiting = new Promise<void>((resolve) => {
    slow = resolve;
  });
  await page.route(/\/api\/placement-bank/, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/stats')) return route.fulfill({ json: {} });
    if (path.endsWith('/A')) await waiting;
    return route.fulfill({
      json: path.endsWith('placement-bank') ? { forms, canEdit: true } : bank(path.at(-1)!),
    });
  });
  let fail = true;
  await page.route('**/api/placement-settings', (route) =>
    fail
      ? route.fulfill({ status: 503, json: { error: 'Marking rules unavailable' } })
      : route.fulfill({ json: settings }),
  );
  await page.goto('/placement-results/questions?form=A');
  await page.getByRole('button', { name: /Form B/ }).click();
  await expect(page.getByRole('heading', { name: 'Form B' })).toBeVisible();
  slow!();
  await check(page, info, 'bank');
  await page.getByRole('link', { name: 'Preview as student' }).click();
  await expect(page.getByText('Marking rules unavailable')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('How many apples are in basket B?')).toBeVisible();
  await check(page, info, 'preview');
  await page.getByText('One', { exact: true }).click();
  await page.getByRole('button', { name: 'Result', exact: true }).click();
  await expect(page.getByText('Mathematics', { exact: true })).toBeVisible();
  await check(page, info, 'preview-result');
});

test('editing questions requires a new answer key after removing the correct choice', async ({ page }, info) => {
  await setup(page);
  await page.route('**/api/placement-bank/**', (route) =>
    route.fulfill({ json: route.request().url().endsWith('stats') ? {} : bank('A') }),
  );
  await page.goto('/placement-results/questions/A/questions/q1');
  await page.getByRole('button', { name: 'Remove choice A' }).click();
  await page.getByRole('button', { name: 'Save to draft' }).click();
  await expect(page.getByText('Mark the correct answer before saving.')).toBeVisible();
  await check(page, info, 'editor');
});

test('passage drafts restore for their author', async ({ page }, info) => {
  await setup(page);
  await page.route('**/api/placement-bank/**', (route) => route.fulfill({ json: bank('A') }));
  await page.goto('/placement-results/questions/A/passages/p1');
  const title = page.getByLabel('Title', { exact: true });
  await title.fill('New passage title');
  await expect(page.getByText(/Unsaved changes ·/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Restore my changes' }).click();
  await expect(title).toHaveValue('New passage title');
  await check(page, info, 'passage');
});
