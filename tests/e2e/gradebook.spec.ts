import { expect, test, type Page } from '@playwright/test';
import { CURRENT_RELEASE } from '../../src/data/releases';

test.use({ serviceWorkers: 'block' });

const updatedAt = '2026-09-03T00:00:00.000Z';
const weights = { ASSIGNMENT: 25, QUIZ: 25, MIDTERM: 20, FINAL: 30, MOCK_GED: 0 };
const classes = [
  { id: 'a', name: 'GED Foundation' },
  { id: 'b', name: 'GED Advanced' },
];
const quiz = {
  id: 'quiz',
  title: 'Linear equations',
  maxMarks: 20,
  category: 'QUIZ',
  date: '2026-09-01',
  subjectId: 'math',
};
const students = [
  {
    studentId: '1',
    name: 'Ada Lee',
    code: 'S-101',
    overall: 90,
    letter: 'A',
    warning: false,
    categoryAverages: { QUIZ: 90 },
    grades: { quiz: { marks: 18, comment: 'Strong reasoning', updatedAt } },
  },
  {
    studentId: '2',
    name: 'Min Tun',
    code: 'S-102',
    overall: 0,
    letter: 'F',
    warning: true,
    categoryAverages: { QUIZ: 0 },
    grades: { quiz: { marks: 0, comment: null, updatedAt } },
  },
  {
    studentId: '3',
    name: 'Mia Chen',
    code: 'S-103',
    overall: null,
    letter: null,
    warning: false,
    categoryAverages: {},
    grades: {},
  },
];

async function setup(page: Page, role = 'TEACHER') {
  const user = {
    id: 'grades-test',
    role,
    firstName: 'Test',
    lastName: 'User',
    isActive: true,
    cursorEffect: 'NONE',
  };
  let savedWeights = { ...weights };
  const rows = structuredClone(students);
  const writes: unknown[] = [];
  const flags = { conflict: false, failProgress: false };
  const items = [{ ...quiz, id: 'hw', title: 'Homework 1', homeworkId: 'hw1' }, quiz];
  await page.addInitScript(
    ({ user, release }) => {
      sessionStorage.setItem('auth_token', 'test');
      sessionStorage.setItem('auth_user', JSON.stringify(user));
      localStorage.setItem(`mrlc:release-seen:${user.id}`, release);
    },
    { user, release: CURRENT_RELEASE.id },
  );
  await page.route('**/api/**', async (route) => {
    const { pathname: path, searchParams } = new URL(route.request().url());
    const fail = (error: string) => route.fulfill({ status: 409, json: { error } });
    if (path.endsWith('/stream'))
      return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
    if (path === '/api/auth/me') return route.fulfill({ json: { user } });
    if (path === '/api/classes') return route.fulfill({ json: classes });
    if (path.startsWith('/api/classes/'))
      return route.fulfill({ json: { subjects: [{ subject: { id: 'math', name: 'Mathematics' } }] } });
    if (path === '/api/gradebook')
      return searchParams.get('classId') === 'b'
        ? fail('Class unavailable')
        : route.fulfill({ json: { items, weights: savedWeights, categories: Object.keys(weights), rows } });
    if (path === '/api/grade-items') {
      const item = { ...route.request().postDataJSON(), id: 'new' };
      items.push(item);
      return route.fulfill({ json: item });
    }
    if (path === '/api/grades/bulk') {
      const body = route.request().postDataJSON();
      writes.push(body);
      if (flags.conflict) return fail('Changed by another teacher');
      for (const entry of body.entries) {
        const row = rows.find((student) => student.studentId === entry.studentId);
        if (row) Object.assign(row.grades, { [body.gradeItemId]: { ...entry, updatedAt } });
      }
      return route.fulfill({ json: { changed: body.entries.length } });
    }
    if (path === '/api/category-weights') {
      const body = route.request().postDataJSON();
      writes.push(body);
      savedWeights = body.weights;
      return route.fulfill({ json: savedWeights });
    }
    if (path === '/api/reports/class-performance') {
      if (searchParams.get('classId') === 'b') return fail('Report unavailable');
      return route.fulfill({
        json: {
          studentCount: 3,
          gradedCount: 2,
          classAverage: searchParams.has('subjectId') ? 30 : 45,
          warnings: 1,
          categoryAverages: { QUIZ: 45 },
          distribution: { A: 1, F: 1 },
        },
      });
    }
    if (path === '/api/student/grades')
      return flags.failProgress
        ? fail('Progress unavailable')
        : route.fulfill({
            json: {
              student: { ...students[1], className: classes[0].name },
              subjects: [{ ...students[1], subjectId: 'math', name: 'Mathematics', average: 0 }],
              termAverage: 0,
              letter: 'F',
              warnings: ['Mathematics'],
              gedReadiness: [],
              trend: [{ title: quiz.title, date: quiz.date, percent: 0, category: 'QUIZ' }],
              comments: [{ subject: 'Mathematics', item: quiz.title, comment: 'Review the worked examples.' }],
            },
          });
    if (path === '/api/ged-readiness') {
      if (route.request().method() === 'PUT') return fail('Review could not be saved');
      return route.fulfill({
        json: {
          subjects: ['MATH'],
          statuses: ['READY', 'NOT_READY'],
          rows: [{ ...students[0], readiness: { MATH: 'NOT_READY' } }],
        },
      });
    }
    return route.fulfill({ json: path.includes('settings') ? {} : [] });
  });
  return { flags, writes };
}

async function gradeEntry(page: Page) {
  await page.goto('/gradebook');
  await page.getByRole('tab', { name: 'Grade entry' }).click();
  await expect(page.getByLabel('Marks for Ada Lee')).toHaveValue('18');
}

test('summary filters by student ID and a failed class switch hides old grades', async ({ page }, info) => {
  await setup(page);
  await page.goto('/gradebook');
  await expect(page.getByRole('row').filter({ hasText: 'Min Tun' })).toContainText('0%');
  await page.screenshot({ path: info.outputPath('summary.png') });
  await page.getByLabel('Find a student').fill('102');
  await expect(page.getByText('Ada Lee')).toHaveCount(0);
  await page.getByLabel('Filter gradebook by class').click();
  await page.getByRole('option', { name: 'GED Advanced' }).click();
  await expect(page.getByRole('alert')).toContainText('Class unavailable');
  await expect(page.getByText('Min Tun')).toHaveCount(0);
});

test('grade entry validates hidden edits and sends only changed students with saved revisions', async ({
  page,
}, info) => {
  const { flags, writes } = await setup(page);
  await gradeEntry(page);
  const ada = page.getByLabel('Marks for Ada Lee');
  const save = page.getByRole('button', { name: 'Save marks' });
  await expect(save).toBeDisabled();
  await ada.fill('21');
  await expect(ada).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Find a student').fill('Mia');
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Show all invalid marks' }).click();
  await ada.fill('');
  await page.getByLabel('Marks for Mia Chen').fill('0');
  await expect(page.getByText('2 unsaved changes')).toBeVisible();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('tab', { name: 'Summary' }).click();
  await expect(ada).toHaveValue('');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('entry.png'), fullPage: true });
  flags.conflict = true;
  await save.click();
  await expect(page.getByRole('alert')).toContainText('Changed by another teacher');
  await expect(page.getByLabel('Marks for Mia Chen')).toHaveValue('0');
  expect(writes).toEqual([
    {
      gradeItemId: 'quiz',
      expectedMaxMarks: 20,
      entries: [
        { studentId: '1', marks: null, comment: 'Strong reasoning', expectedUpdatedAt: updatedAt },
        { studentId: '3', marks: 0, comment: '', expectedUpdatedAt: null },
      ],
    },
  ]);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Reload grades' }).click();
  await expect(ada).toHaveValue('18');
});

test('homework is read only and a new grade item becomes active', async ({ page }) => {
  await setup(page);
  await gradeEntry(page);
  await page.locator('#grade-item-picker').click();
  await page.getByRole('option', { name: /Homework 1/ }).click();
  await expect(page.getByRole('link', { name: 'Edit in homework' })).toHaveAttribute(
    'href',
    '/teacher/homework/hw1',
  );
  await expect(page.getByLabel('Marks for Ada Lee')).toHaveCount(0);
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Remove from gradebook' }).click();
  await expect(page.getByRole('link', { name: 'Edit in homework' })).toBeVisible();
  await page.getByRole('button', { name: 'Add item' }).click();
  await page.getByLabel('Title', { exact: true }).fill('Fractions');
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.locator('#grade-item-picker')).toContainText('Fractions');
  await expect(page.getByLabel('Marks for Ada Lee')).toHaveValue('');
});

test('failed readiness save keeps the previous rating', async ({ page }) => {
  await setup(page);
  await page.goto('/gradebook/ged-readiness');
  const rating = page.getByLabel('Ada Lee · Math readiness');
  await rating.click();
  await page.getByRole('option', { name: 'Ready', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Review could not be saved');
  await expect(rating).toContainText('Not Ready');
  await expect(page.getByText('Never reviewed')).toBeVisible();
});

test('student progress distinguishes a failed request and an actual zero', async ({ page }, info) => {
  const { flags } = await setup(page, 'STUDENT');
  flags.failProgress = true;
  await page.goto('/student/grades');
  await expect(page.getByRole('alert')).toContainText('Progress unavailable');
  flags.failProgress = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Review the worked examples.')).toBeVisible();
  await expect(page.getByLabel('Latest marks first')).toContainText('0%');
  await page.screenshot({ path: info.outputPath('progress.png') });
});

test('a completed save reloads the selected item and resets the change counter', async ({ page }, info) => {
  const { writes } = await setup(page);
  await gradeEntry(page);
  await page.getByLabel('Marks for Mia Chen').fill('12.5');
  await page.getByLabel('Comment for Mia Chen').fill('Good progress');
  const save = page.getByRole('button', { name: 'Save marks' });
  await save.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('save-marks.png') });
  await save.click();
  await expect(page.getByText('No unsaved changes')).toBeVisible();
  await expect(page.getByLabel('Marks for Mia Chen')).toHaveValue('12.5');
  await expect(save).toBeDisabled();
  expect(writes).toHaveLength(1);
});

test('blank weights remain invalid and an explicit zero is saved for the class', async ({ page }) => {
  const { writes } = await setup(page);
  await page.goto('/gradebook');
  await page.getByRole('tab', { name: 'Weights', exact: true }).click();
  const input = page.getByLabel('Quiz weight percentage');
  const save = page.getByRole('button', { name: 'Save weights' });
  await input.fill('');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
  await input.fill('0');
  await save.click();
  await expect(save).toBeDisabled();
  await expect(input).toHaveValue('0');
  expect(writes).toEqual([{ classId: 'a', weights: { ...weights, QUIZ: 0 } }]);
});

test('a report resets its subject and removes the previous class on failure', async ({ page }) => {
  await setup(page);
  await page.goto('/gradebook/reports');
  await page.getByLabel('Filter gradebook by subject').click();
  await page.getByRole('option', { name: 'Mathematics' }).click();
  await expect(page.getByText('30%', { exact: true })).toBeVisible();
  await page.getByLabel('Filter gradebook by class').click();
  await page.getByRole('option', { name: 'GED Advanced' }).click();
  await expect(page.getByRole('alert')).toContainText('Report unavailable');
  await expect(page.getByText('30%', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Filter gradebook by subject')).toContainText('All subjects');
});
