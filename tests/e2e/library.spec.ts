import { expect, test, type Page } from '@playwright/test';
import { setup } from './reportFixture';

const example = {
  id: 'study',
  title: 'Biology revision guide',
  description: 'Illustrations and practice questions for the end of term.',
  externalUrl: '/uploads/library/guide.pdf',
  fileSize: 1327104,
  visibility: 'ALL',
  type: 'PDF',
  createdAt: '2026-03-14T06:01:00.000Z',
  uploadedById: 'report-test',
  classId: 'c1',
  className: 'GED Foundation',
  subjectId: 'bio',
  subjectName: 'Biology',
  downloadCount: 12,
};
const link = {
  ...example,
  id: 'lesson',
  title: 'Introduction to genetics',
  description: 'Follow the animation to compare DNA and RNA.',
  type: 'LINK',
  classId: null,
  className: null,
  uploadedById: 'second',
  fileSize: null,
  externalUrl: 'https://example.test/resource',
  downloadCount: 2,
};

async function fixture(page: Page, role = 'ADMIN') {
  await setup(page, role);
  const writes: string[] = [];
  let rows = [example, link];
  await page.route(/\/api\/library(?:[/?]|$)/, async (route) => {
    const request = route.request();
    const { pathname, searchParams: params } = new URL(request.url());
    const json = (data: unknown) => route.fulfill({ json: data });
    if (pathname === '/api/library/options')
      return json({ classes: [{ id: 'c1', name: 'GED Foundation' }], subjects: [{ id: 'bio', name: 'Biology' }] });
    if (pathname.endsWith('/media-session')) return json({ success: true });
    if (pathname.endsWith('/download')) return json({ downloadCount: 13 });
    if (request.method() === 'DELETE') {
      rows = rows.filter((r) => !pathname.endsWith('/' + r.id));
      return json({ message: 'Removed' });
    }
    if (request.method() !== 'GET') {
      writes.push(request.postData() || '');
      return json(example);
    }
    if (pathname !== '/api/library') return json(rows.find((r) => pathname.endsWith('/' + r.id)));
    if (params.has('q') || params.has('type') || params.has('visibility') || params.has('mine')) {
      const filtered = rows.filter(
        (r) =>
          (!params.has('q') || r.title.toLowerCase().includes(params.get('q')!)) &&
          (!params.has('type') || r.type === params.get('type')) &&
          (!params.has('visibility') || r.visibility === params.get('visibility')) &&
          (!params.has('mine') || r.uploadedById === 'report-test'),
      );
      return json({ items: filtered, nextCursor: null });
    }
    return json({ items: rows, nextCursor: null });
  });
  await page.route('**/uploads/library/guide.pdf', (route) =>
    route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4' }),
  );
  return writes;
}
async function checkLayout(page: Page) {
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
}
test('library filters, clear, delete confirmation and retry', async ({ page }, info) => {
  await fixture(page);
  await page.route('**/api/library?*', (route) => route.fulfill({ status: 503, json: { error: 'Unavailable' } }), {
    times: 1,
  });
  await page.goto('/library');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('link', { name: example.title, exact: true })).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath('resources.png'), animations: 'disabled' });
  await page.getByRole('searchbox', { name: 'Search resources' }).fill('genetics');
  await expect(page.getByText('1 result', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Format' }).selectOption('PDF');
  await expect(page.getByText('No matching resources')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('button', { name: 'Actions for ' + link.title }).click();
  await page.getByRole('menuitem', { name: 'Delete resource' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(link.title);
  await dialog.getByRole('button', { name: 'Delete resource' }).click();
  await expect(page.getByText(link.title)).toHaveCount(0);
});
test('teacher ownership and staged replacement on save', async ({ page }, info) => {
  const writes = await fixture(page, 'TEACHER');
  await page.goto('/teacher/library');
  await page.getByRole('button', { name: 'Actions for ' + link.title }).click();
  await expect(page.getByRole('menuitem', { name: 'Copy resource link' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Edit resource' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox', { name: 'My uploads' }).check();
  await expect(page.getByText('1 result', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actions for ' + example.title }).click();
  await page.getByRole('menuitem', { name: 'Edit resource' }).click();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(example.title);
  await page
    .getByLabel('Replace file')
    .setInputFiles({ name: 'new.txt', mimeType: 'text/plain', buffer: Buffer.from('New lesson') });
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath('library-edit.png'), fullPage: true, animations: 'disabled' });
  expect(writes).toHaveLength(0);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: example.title })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toContain('filename="new.txt"');
  expect(writes[0]).toContain('New lesson');
  await expect(page.getByRole('link', { name: 'Back to library' })).toHaveAttribute('href', '/teacher/library');
});
test('student downloads and opens details without edit access', async ({ page }, info) => {
  await fixture(page, 'STUDENT');
  await page.goto('/student/library');
  await expect(page.getByText(example.title, { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add resource' })).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download ' + example.title }).click();
  expect((await download).suggestedFilename()).toBe(example.title + '.pdf');
  await page.getByRole('link', { name: link.title, exact: true }).click();
  await expect(page.getByText(/Opens in a new tab/)).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath('library-student.png'), animations: 'disabled' });
  await expect(page.getByRole('link', { name: 'Back to library' })).toHaveAttribute('href', '/student/library');
});
test('librarian can add a web resource and correct invalid links', async ({ page }) => {
  const writes = await fixture(page, 'LIBRARIAN');
  await page.goto('/library/new');
  await page.getByRole('button', { name: 'Web link' }).click();
  await page.getByLabel('Title', { exact: true }).fill('Lesson');
  await page.getByLabel('Web address').fill('data:text/html,example');
  await page.getByRole('button', { name: 'Add resource' }).click();
  await expect(page.getByText(/Enter a valid link/)).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByLabel('Web address').fill('https://example.test/lesson');
  await page.getByRole('button', { name: 'Add resource' }).click();
  await expect(page.getByRole('heading', { name: example.title })).toBeVisible();
  expect(writes[0]).toContain('https://example.test/lesson');
});
