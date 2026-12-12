import { expect, test } from '@playwright/test';
import { setup } from './reportFixture';

test.use({ serviceWorkers: 'block' });
const first = {
  gutenbergId: 1,
  title: 'The Time Machine',
  author: 'H. G. Wells',
  languages: ['en'],
  category: 'Science Fiction',
};
const second = { ...first, gutenbergId: 2, title: 'The War of the Worlds' };
const other = { ...first, gutenbergId: 3, title: 'Jane Eyre', author: 'Charlotte Brontë', category: 'Fiction' };

test('Gutenberg search keeps paging separate from new queries and retries failed pages', async ({
  page,
}, info) => {
  await setup(page, 'LIBRARIAN');
  const pages: string[] = [];
  let fail = true;
  await page.route('**/api/admin/gutenberg/search?**', (route) => {
    const query = new URL(route.request().url()).searchParams;
    const term = query.get('q');
    const next = query.get('page') === '2';
    pages.push(term + '-' + query.get('page'));
    if (next && fail) {
      fail = false;
      return route.fulfill({ status: 502, json: { error: 'Temporary catalog outage' } });
    }
    if (term === 'Jane') return route.fulfill({ json: { count: 1, results: [other], hasNext: false } });
    return route.fulfill({ json: { count: 2, results: next ? [first, second] : [first], hasNext: !next } });
  });
  await page.goto('/elibrary/gutenberg');
  const input = page.getByRole('searchbox', { name: 'Title or author' });
  await input.fill('Wells');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(page.getByText('Temporary catalog outage')).toBeVisible();
  await expect(page.getByRole('heading', { name: first.title })).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('heading', { name: first.title })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: second.title })).toBeVisible();
  expect(
    await page.locator('#main-content').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath('gutenberg.png') });
  await input.fill('Jane');
  await expect(page.getByRole('heading', { name: first.title })).toHaveCount(0);
  await input.press('Enter');
  await expect(page.getByRole('heading', { name: other.title })).toBeVisible();
  expect(pages).toEqual(['Wells-1', 'Wells-2', 'Wells-2', 'Jane-1']);
});

test('Gutenberg applies audience settings and distinguishes duplicate titles from existing imports', async ({
  page,
}) => {
  await setup(page, 'TEACHER');
  await page.route('**/api/admin/gutenberg/search?**', (route) =>
    route.fulfill({ json: { count: 2, results: [first, second], hasNext: true } }),
  );
  const writes: unknown[] = [];
  await page.route('**/api/admin/gutenberg/import', (route) => {
    writes.push(route.request().postDataJSON());
    if (writes.length === 1)
      return route.fulfill({
        status: 409,
        json: { code: 'DUPLICATE_TITLE', error: 'A book with this title already exists.' },
      });
    if (writes.length === 2)
      return route.fulfill({
        status: 409,
        json: { code: 'ALREADY_IMPORTED', error: 'This edition is already in the E-Library.' },
      });
    return route.fulfill({ status: 201, json: { id: 'new-book' } });
  });
  await page.goto('/elibrary/gutenberg');
  const input = page.getByRole('searchbox', { name: 'Title or author' });
  await input.fill('Time');
  await input.press('Enter');
  await expect(page.getByRole('button', { name: 'Load more' })).toBeVisible();
  await input.fill('Wells');
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  await input.press('Enter');
  const action = page.getByRole('button', { name: 'Import ' + first.title });
  await action.click();
  await expect(page.getByText('A book with this title already exists.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'In library' })).toHaveCount(0);
  await action.click();
  await expect(page.getByRole('link', { name: 'In library' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Visible to' }).selectOption('TEACHERS_ONLY');
  await page.getByLabel('Allow downloads').uncheck();
  await page.getByRole('button', { name: 'Import ' + second.title }).click();
  await expect(page.getByRole('link', { name: 'Read book' })).toHaveAttribute('href', '/elibrary/new-book/read');
  expect(writes[0]).toEqual({ gutenbergId: 1, visibility: 'ALL', downloadAllowed: true });
  expect(writes[2]).toEqual({ gutenbergId: 2, visibility: 'TEACHERS_ONLY', downloadAllowed: false });
});
