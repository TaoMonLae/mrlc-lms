import { type Page, expect, test } from '@playwright/test';
import { setup } from './reportFixture';

test.use({ serviceWorkers: 'block' });
const classes = [
  { id: 'new', name: 'Foundation', academicYear: '2026' },
  { id: 'old', name: 'Foundation', academicYear: '2025' },
];
const students = [
  ['Mi', 'Nandar Win', 'May', 'ACTIVE', 'FEMALE'],
  ['Nai', 'Chan', 'Chan', 'ON_LEAVE', 'MALE'],
  ['Min', 'Thu', 'Thu', 'ACTIVE', ''],
  ['Mi', 'Su', 'Su', 'INACTIVE', 'FEMALE'],
  ['Ko', 'Win', 'Win', 'GRADUATED', 'MALE'],
  ['Thiri', 'Mon', 'Thiri', 'ACTIVE', 'FEMALE'],
].map(([firstName, lastName, preferredName, status, gender], i) => ({
  id: 'student-' + i,
  studentCode: 'ST-2026-00' + (i + 1),
  preferredName,
  status,
  gender: gender || null,
  classId: i === 2 ? null : classes[i % 2].id,
  class: i === 2 ? null : classes[i % 2],
  enrollmentDate: '2026-02-03',
  boardingType: 'DAY',
  user: { firstName, lastName, email: 'student' + i + '@example.test' },
  studentCouncilRole: i === 1 ? 'SECRETARY' : null,
}));
async function roster(page: Page, role = 'ADMIN') {
  await setup(page, role);
  const writes: { method: string; data: Record<string, unknown> }[] = [];
  let rows = students.map((row) => ({ ...row }));
  await page.route('**/api/classes', (r) => r.fulfill({ json: classes }));
  await page.route('**/api/students**', (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      const data = req.postDataJSON();
      writes.push({ method: 'POST', data });
      return route.fulfill({ json: { ...rows[0], temporaryPassword: 'fixture-only' } });
    }
    return route.fulfill({ json: rows });
  });
  await page.route('**/api/students/*', (route) => {
    const req = route.request();
    const row = rows.find((s) => req.url().endsWith('/' + s.id));
    if (!row) return route.fallback();
    if (req.method() === 'PUT') {
      const data = req.postDataJSON();
      writes.push({ method: 'PUT', data });
      Object.assign(row, data);
    }
    if (req.method() === 'DELETE') {
      writes.push({ method: 'DELETE', data: req.postDataJSON() });
      rows = rows.filter((s) => s.id !== row.id);
    }
    return route.fulfill({ json: row });
  });
  await page.route('**/api/students/*/profile-data', (r) =>
    r.fulfill({ json: { exams: { average: 84, results: [], available: [] }, fees: null } }),
  );
  await page.route('**/api/reports/attendance**', (r) => r.fulfill({ json: { rows: [] } }));
  return writes;
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        document.querySelector('main')!.scrollWidth <= document.querySelector('main')!.clientWidth + 1,
    ),
  ).toBeTruthy();
}
test('directory searches full and preferred names, differentiates years and keeps filters when returning', async ({
  page,
}, info) => {
  await roster(page);
  await page.goto('/students');
  const list = page.getByRole('list', { name: 'Student directory' });
  const items = list.getByRole('listitem');
  await expect(items).toHaveCount(6);
  await fits(page);
  await page.screenshot({ path: info.outputPath('directory.png'), animations: 'disabled' });
  const search = page.getByRole('searchbox', { name: 'Search students' });
  await search.fill('  may   win ');
  await expect(items).toHaveCount(1);
  await search.fill('Mi Nandar Win');
  await list.getByRole('link', { name: 'Mi Nandar Win' }).click();
  await expect(page.getByRole('heading', { name: 'Mi Nandar Win' })).toBeVisible();
  await expect(page.getByText('84%', { exact: true })).toBeVisible();
  await expect(page.locator('dt').filter({ hasText: 'Date of birth' }).locator('..')).toContainText(
    'Not recorded',
  );
  await fits(page);
  await page.screenshot({ path: info.outputPath('profile.png'), animations: 'disabled' });
  await page.getByText('Back to Students', { exact: true }).click();
  await expect(search).toHaveValue('Mi Nandar Win');
  await search.clear();
  await page.getByLabel('Class', { exact: true }).selectOption('old');
  await expect(search).toHaveValue('');
  await expect(items).toHaveCount(3);
  await page.getByLabel('Student status').selectOption('ON_LEAVE');
  await expect(items).toHaveCount(1);
  await expect(list).toContainText('Nai Chan');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByLabel('Class', { exact: true }).selectOption('none');
  await expect(items).toHaveCount(1);
  await expect(list).not.toContainText('Male');
});
test('status update and typed deletion use distinct confirmations', async ({ page }) => {
  const writes = await roster(page);
  await page.goto('/students');
  const actions = page.getByRole('button', { name: 'Actions for Mi Nandar Win' });
  await actions.click();
  await page.getByRole('menuitem', { name: 'Mark as left' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Mark as left' }).click();
  await expect(page.getByRole('list', { name: 'Student directory' })).toContainText('Dropped');
  expect(writes).toEqual([{ method: 'PUT', data: { status: 'DROPPED' } }]);
  await actions.click();
  await page.getByRole('menuitem', { name: 'Delete permanently' }).click();
  const confirm = dialog.getByRole('button', { name: 'Delete permanently' });
  await dialog.getByRole('textbox').fill('ST-2026-002');
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill(students[0].studentCode);
  await expect(confirm).toBeEnabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(writes).toHaveLength(1);
  await actions.click();
  await page.getByRole('menuitem', { name: 'Delete permanently' }).click();
  await expect(dialog.getByRole('textbox')).toHaveValue('');
  await dialog.getByRole('textbox').fill(students[0].studentCode);
  await confirm.click();
  await expect(page.getByRole('list', { name: 'Student directory' }).getByRole('listitem')).toHaveCount(5);
  expect(writes.at(-1)).toEqual({ method: 'DELETE', data: { studentCode: students[0].studentCode } });
});
test('edit keeps multi-part names and sends only changed fields', async ({ page }, info) => {
  const writes = await roster(page);
  await page.goto('/students/student-0/edit');
  await expect(page.locator('#lastName')).toHaveValue('Nandar Win');
  await expect(page.locator('#classId')).toBeEnabled();
  await expect(page.locator('#classId')).toHaveValue('new');
  await fits(page);
  await page.screenshot({ path: info.outputPath('edit.png'), animations: 'disabled' });
  await page.locator('#guardianPhone').fill('010 234 5678');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Mi Nandar Win' })).toBeVisible();
  expect(writes).toEqual([{ method: 'PUT', data: { guardianPhone: '010 234 5678' } }]);
});
test('add a student without invented dates or gender and show credentials once', async ({ page }) => {
  const writes = await roster(page);
  await page.goto('/students/new');
  await page.locator('#firstName').fill('Mi');
  await page.locator('#lastName').fill('Win');
  await page.locator('#email').fill('new@example.test');
  await page.getByRole('button', { name: 'Create student' }).click();
  await expect(page.getByRole('dialog')).toContainText('fixture-only');
  expect(writes).toHaveLength(1);
  expect(writes[0].data).not.toHaveProperty('gender');
  expect(writes[0].data).not.toHaveProperty('dateOfBirth');
  await page.getByRole('button', { name: "I've saved it" }).click();
  await expect(page.getByRole('list', { name: 'Student directory' })).toBeVisible();
});
test('CSV flags invalid calendar dates and a replacement clears the error', async ({ page }, info) => {
  await roster(page);
  await page.goto('/students');
  await page.getByRole('button', { name: 'Import CSV' }).click();
  const upload = async (date: string) =>
    page.getByLabel('Student CSV').setInputFiles({
      name: 'students.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('studentCode,firstName,lastName,email,dateOfBirth\nS-1,Mi,Win,new@example.test,' + date),
    });
  await upload('2008-02-31');
  await expect(page.getByText(/Enter a real date of birth/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Import .*student/i })).toBeDisabled();
  await upload('2008-02-29');
  await expect(page.getByRole('button', { name: 'Import 1 student' })).toBeEnabled();
  await page.screenshot({ path: info.outputPath('csv.png'), animations: 'disabled' });
});
test('teachers can recover a failed request without seeing admin controls', async ({ page }, info) => {
  await roster(page, 'TEACHER');
  await page.route('**/api/students', (r) => r.fulfill({ status: 503, json: { error: 'Service unavailable' } }), {
    times: 1,
  });
  await page.goto('/students');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('list', { name: 'Student directory' })).toBeVisible();
  await expect(page.getByText('Add student')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Actions for/ })).toHaveCount(0);
  await fits(page);
  await page.screenshot({ path: info.outputPath('teacher-directory.png'), animations: 'disabled' });
});
