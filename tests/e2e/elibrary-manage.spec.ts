import { test, expect } from '@playwright/test';
import PDFDocument from 'pdfkit';
import { setup } from './reportFixture';

test('failed series uploads can be retried without duplicating or renumbering saved books', async ({ page }) => {
  await setup(page, 'LIBRARIAN');
  let retry = false;
  const volumes: string[] = [];
  await page.route('**/api/ebooks/title-availability?*', (r) => r.fulfill({ json: { available: true } }));
  await page.route('**/api/ebooks', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: [] });
    const volume =
      r
        .request()
        .postData()
        ?.match(/name="seriesNumber"\s+(\d+)/)?.[1] ?? '';
    volumes.push(volume);
    return volume === '2' || retry
      ? r.fulfill({ status: 201, json: { id: volume } })
      : r.fulfill({ status: 409, json: { error: 'Upload rejected' } });
  });
  await page.goto('/elibrary/upload');
  await page.locator('input[type=file]').setInputFiles(
    ['First', 'Second', 'Third'].map((label) => ({
      name: label + '.cbr',
      mimeType: 'application/vnd.rar',
      buffer: Buffer.from('fixture'),
    })),
  );
  await page.getByRole('switch', { name: 'Upload these books as a series' }).click();
  await page.getByLabel('Series name').fill('School stories');
  await page.getByRole('button', { name: 'Upload 3 books' }).click();
  await expect(page.getByText('Saved books will be skipped.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Remove First.cbr from upload queue' }).click();
  retry = true;
  await page.getByRole('button', { name: 'Upload book', exact: true }).click();
  await expect(page).toHaveURL(/\/elibrary$/);
  expect(volumes).toEqual(['1', '2', '3', '3']);
});

test('collection searches reveal matching volumes, staff readings cannot be assigned and deletion is confirmed', async ({
  page,
}) => {
  await setup(page);
  const books = [
    {
      id: 'staff',
      format: 'PDF',
      title: 'Teacher guide',
      seriesName: 'World history',
      category: 'History',
      seriesNumber: 1,
      visibility: 'TEACHERS_ONLY',
    },
  ];
  await page.route('**/api/ebooks', (r) => r.fulfill({ json: books }));
  await page.route('**/api/ebooks/my/progress', (r) =>
    r.fulfill({ json: books.length ? [{ ebook: books[0], percent: 35, location: '3' }] : [] }),
  );
  await page.route('**/api/ebooks/staff', (r) => {
    books.pop();
    return r.fulfill({ json: {} });
  });
  await page.goto('/elibrary');
  await expect(page.getByRole('button', { name: /Resume Teacher guide/ })).toBeVisible();
  await page.getByRole('button', { name: /Choose collection/ }).click();
  await page
    .locator('.library-collection-options')
    .getByRole('button', { name: /History/ })
    .click();
  await page.getByRole('textbox', { name: 'Search all books' }).fill('teacher');
  await page.getByRole('button', { name: /View information/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Assign' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(books).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await dialog.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByText(/No books available yet/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Resume Teacher guide/ })).toHaveCount(0);
});

test('direct PDF uploads extract the title and first page without opening the reader first', async ({ page }) => {
  await setup(page, 'LIBRARIAN');
  const pdf = new PDFDocument({ info: { Title: 'Plants of the delta' } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve) => {
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
  });
  pdf.text('Field notes').end();
  await page.goto('/elibrary/upload');
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'book.pdf', mimeType: 'application/pdf', buffer: await done });
  await expect(page.getByLabel('Title for book.pdf')).toHaveValue('Plants of the delta');
  await expect(page.locator('form img[src^="blob:"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload book', exact: true })).toBeEnabled();
});

test('a coverless edit retains the title and download choice after a failed save', async ({ page }) => {
  await setup(page, 'LIBRARIAN');
  const edits: object[] = [];
  await page.route('**/api/ebooks/atlas', (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { id: 'atlas', title: 'Atlas', format: 'PDF', coverUrl: null } });
    edits.push(route.request().postDataJSON());
    return edits.length === 1
      ? route.fulfill({ status: 409, json: { error: 'That title is in use' } })
      : route.fulfill({ json: {} });
  });
  await page.goto('/elibrary/atlas/edit');
  const title = page.getByRole('textbox', { name: /Title/ });
  await title.fill('New atlas');
  await page.getByRole('switch', { name: 'Allow download' }).click();
  const save = page.getByRole('button', { name: 'Save changes' });
  await save.click();
  await expect(page.getByText('That title is in use')).toBeVisible();
  await expect(title).toHaveValue('New atlas');
  await title.fill('Geography atlas');
  await save.click();
  await expect(page).toHaveURL(/\/elibrary$/);
  expect(edits.at(-1)).toMatchObject({ title: 'Geography atlas', downloadAllowed: true, coverUrl: null });
});
