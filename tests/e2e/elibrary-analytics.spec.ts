import { expect, test } from '@playwright/test';
import JSZip from 'jszip';
import { setup, select, download } from './reportFixture';

const book = (title: string, percent: number, seconds: number) => ({
  ebook: { id: title, title, format: 'EPUB', author: 'M. Bell' },
  percent,
  totalReadingSeconds: seconds,
  openCount: 2,
  completedAt: null,
  lastOpenedAt: '2026-02-28T16:10:00.000Z',
});
const students = [
  {
    name: 'May Thu',
    userId: '1',
    classId: 'a',
    className: 'Foundation',
    studentCode: 'S001',
    books: [book('Coastal geography', 92, 2510), book('City of stars', 43, 1280)],
  },
  {
    name: 'David Aung',
    userId: '2',
    classId: 'b',
    className: 'Grade 7',
    studentCode: 'S002',
    books: [book('World Atlas', 32, 1300)],
  },
  { name: 'Nai Win', userId: '3', classId: 'a', className: 'Foundation', studentCode: 'S003', books: [] },
];
test('reading analytics recovers after failure and exports the matching reading records', async ({
  page,
}, info) => {
  await setup(page, 'TEACHER');
  let online = false;
  await page.route('**/api/ebooks/analytics', (r) =>
    online ? r.fulfill({ json: { students } }) : r.fulfill({ status: 500, json: { error: 'Connection lost' } }),
  );
  await page.goto('/elibrary/analytics');
  await expect(page.getByText(/Could not load reading activity/)).toBeVisible();
  await expect(page.getByText('Books started')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export Excel' })).toBeDisabled();
  online = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  const values = page.locator('dl dd');
  await expect(values).toHaveText(['2', '3', '1', '1h 24m']);
  await page.getByText('May Thu').click();
  await expect(page.getByText('Coastal geography')).toBeVisible();
  await expect(page.getByText(/1 Mar 2026/).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath('analytics.png'), animations: 'disabled' });
  await select(page, 'Class', 'Foundation');
  await expect(values).toHaveText(['1', '2', '1', '1h 3m']);
  await select(page, 'Reading status', 'Completed');
  await expect(values).toHaveText(['1', '1', '1', '41m 50s']);
  const file = await download(page, 'Export Excel');
  const zip = await JSZip.loadAsync(file.content);
  const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
  expect(sheet).toContain('Coastal geography');
  expect(sheet).not.toContain('City of stars');
  await select(page, 'Reading status', 'Not started');
  await expect(page.getByText('Nai Win')).toBeVisible();
  await expect(page.getByText('May Thu')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  const input = page.getByRole('textbox', { name: 'Search reading activity' });
  await input.fill('CITY');
  await expect(values).toHaveText(['1', '1', '0', '21m 20s']);
  await input.fill('student missing');
  await expect(page.getByText(/No students match/)).toBeVisible();
  await input.fill('S002');
  await expect(page.getByText('David Aung')).toBeVisible();
});

test('librarians see catalog work first and can open resource creation', async ({ page }, info) => {
  await setup(page, 'LIBRARIAN');
  await page.route('**/api/ebooks/analytics', (r) => r.fulfill({ json: { students } }));
  await page.goto('/elibrary/analytics');
  await expect(page.getByText('Nai Win')).toBeVisible();
  if (info.project.name.includes('mobile')) await page.getByRole('button', { name: 'Toggle Sidebar' }).click();
  const link = page.locator('a[href="/elibrary/analytics"][aria-current="page"]').first();
  await expect(link).toBeInViewport();
  await expect(page.locator('a[href="/library"]').first()).toBeInViewport();
  await page.goto('/library/new');
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect(page).toHaveURL(/library\/new$/);
});
