import { expect, test, type Page } from '@playwright/test';
import { setup } from './reportFixture';

test.use({ serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });

const book = {
  id: 'b1',
  title: 'A Brief History of Time',
  author: 'Stephen Hawking',
  category: 'Science',
  language: 'English',
  shelfLocation: 'A-12',
  isbn: '978-0-553-10953-5',
  availableCopies: 1,
  totalCopies: 2,
  activeLoans: 1,
};
const loan = {
  id: 'loan1',
  status: 'OVERDUE',
  borrowerName: 'Mi Chan',
  borrowerType: 'STUDENT',
  dueDate: '2026-01-15T00:00:00Z',
  borrowedDate: '2026-01-01T00:00:00Z',
  notes: 'First copy',
  book,
};
const other = {
  ...book,
  id: 'b2',
  title: 'Selected poems',
  author: 'Maya Angelou',
  category: 'Poetry',
  shelfLocation: 'F-7',
  isbn: '',
  availableCopies: 0,
  totalCopies: 1,
};
const third = {
  ...book,
  id: 'b3',
  title: 'The Little Prince',
  author: 'Antoine de Saint-Exupéry',
  category: 'Fiction',
  shelfLocation: 'F-1',
  isbn: '',
  availableCopies: 2,
  activeLoans: 0,
};

async function checkLayout(page: Page) {
  expect(
    await page.locator('#main-content').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
}

test('catalog search, availability, due dates and returns work from the loan list', async ({ page }, info) => {
  await setup(page, 'LIBRARIAN');
  let returned = false;
  await page.route('**/api/books', (route) =>
    route.fulfill({ json: [{ ...book, availableCopies: returned ? 2 : 1 }, other, third] }),
  );
  await page.route('**/api/book-loans?status=ACTIVE', (route) =>
    route.fulfill({
      json: [
        ...(returned ? [] : [loan]),
        {
          ...loan,
          id: 'loan2',
          status: 'BORROWED',
          borrowerName: 'Ada Lin',
          book: other,
          dueDate: '2030-05-18T00:00:00Z',
        },
      ],
    }),
  );
  await page.route('**/api/book-loans/loan1/return', (route) => {
    returned = true;
    return route.fulfill({ json: { ...loan, status: 'RETURNED' } });
  });
  await page.goto('/books');
  const main = page.locator('#main-content');
  await expect(main.getByRole('button', { name: 'Overdue 1' })).toBeVisible();
  const search = main.getByRole('searchbox');
  await expect(main.getByText('All on loan (1)')).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath('catalog.png') });
  await search.fill('9780553109535');
  await expect(main.getByText(book.title)).toBeVisible();
  await expect(main.getByText(other.title)).toHaveCount(0);
  await search.fill('f-7');
  await main.getByLabel('Available only').check();
  await expect(main.getByText('No matching records')).toBeVisible();
  await main.getByRole('button', { name: 'Clear filters' }).click();
  await main.getByRole('button', { name: 'On loan 2' }).click();
  await expect(main.getByText('Overdue · 15 Jan 2026')).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath('loans.png') });
  await main.getByRole('button', { name: 'Overdue 1' }).click();
  await expect(main.getByText('Ada Lin')).toHaveCount(0);
  await search.fill('chan');
  await main.getByRole('button', { name: 'Return copy from Mi Chan' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(returned).toBe(false);
  await main.getByRole('button', { name: 'Return copy from Mi Chan' }).click();
  await page.getByRole('button', { name: 'Confirm return' }).click();
  await expect(main.getByRole('button', { name: 'Overdue 0' })).toBeVisible();
  expect(returned).toBe(true);
});

test('book details support retry, checkout, editing and deletion safeguards', async ({ page }, info) => {
  await setup(page);
  let unavailable = true;
  let checkedOut = false;
  let title = book.title;
  await page.route('**/api/books/b1', (route) => {
    if (unavailable) return route.fulfill({ status: 503, json: { error: 'Temporary outage' } });
    if (route.request().method() === 'PUT') title = route.request().postDataJSON().title;
    return route.fulfill({
      json: {
        ...book,
        title,
        availableCopies: checkedOut ? 0 : 1,
        activeLoans: checkedOut ? 2 : 1,
        loans: [
          loan,
          ...(checkedOut ? [{ ...loan, id: 'loan2', borrowerName: 'Ada Lin', status: 'BORROWED' }] : []),
        ],
      },
    });
  });
  await page.route('**/api/books/b1/loans', (route) => {
    checkedOut = route.request().postDataJSON().borrowerName === 'Ada Lin';
    return route.fulfill({ status: 201, json: loan });
  });
  await page.goto('/books/b1');
  await expect(page.getByText('Temporary outage')).toBeVisible();
  unavailable = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: 'Delete book' })).toBeDisabled();
  await expect(page.getByText('First copy')).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath('detail.png') });
  await page.getByRole('button', { name: 'Check out' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Borrower name').fill('Ada Lin');
  await modal.getByRole('button', { name: 'Check out' }).click();
  await expect(page.getByText('Ada Lin')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check out' })).toBeDisabled();
  await page.getByRole('link', { name: 'Edit book' }).click();
  await expect(page.getByLabel('Total copies')).toHaveAttribute('min', '2');
  await checkLayout(page);
  await page.getByLabel('Title', { exact: false }).first().fill('Updated title');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Updated title' })).toBeVisible();
});

test('add a book with a custom category and preserve form values on failure', async ({ page }, info) => {
  await setup(page, 'LIBRARIAN');
  let attempts = 0;
  let category = '';
  await page.route('**/api/books', (route) => {
    category = route.request().postDataJSON().category;
    return ++attempts === 1
      ? route.fulfill({ status: 400, json: { error: 'Check the title' } })
      : route.fulfill({ status: 201, json: book });
  });
  await page.route('**/api/books/b1', (route) =>
    route.fulfill({ json: { ...book, category, activeLoans: 0, availableCopies: 2, loans: [] } }),
  );
  await page.goto('/books/new');
  await page.getByLabel('Title', { exact: false }).first().fill(book.title);
  await page.getByLabel('Category', { exact: true }).fill('Local Science');
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath('form.png') });
  await page.getByRole('button', { name: 'Save book' }).click();
  await expect(page.getByText('Check the title')).toBeVisible();
  await expect(page.getByLabel('Category', { exact: true })).toHaveValue('Local Science');
  await page.getByRole('button', { name: 'Save book' }).click();
  await expect(page.getByText('Local Science')).toBeVisible();
  await page.getByRole('button', { name: 'Delete book' }).click();
  await expect(page.getByText(/permanently removes/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
