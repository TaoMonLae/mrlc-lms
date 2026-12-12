import { expect, test, type Page } from '@playwright/test';
import { setup } from './reportFixture';
import { DEFAULT_RUBRIC } from '../../shared/participation';

test.use({ serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });

const student = { id: 's1', studentCode: 'GED-041', user: { firstName: 'Mi', lastName: 'Chan' } };
const timestamp = '2026-05-10T00:00:00.000Z';
const record = {
  id: 'a1234567-abcd',
  student,
  studentId: student.id,
  category: 'PROTECTION',
  priority: 'CRITICAL',
  status: 'IN_PROGRESS',
  title: 'Support meeting',
  description: 'Arrange follow-up meeting',
  updatedAt: timestamp,
  createdAt: timestamp,
  notes: [],
};

async function checkLayout(page: Page, name: string) {
  const main = page.locator('#main-content');
  expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  if (process.env.LIFE_SHOTS)
    await page.screenshot({
      scale: 'css',
      path: process.env.LIFE_SHOTS + '/' + name + page.viewportSize()!.width + '.png',
    });
}

test('case filters, consistent reference and verified saves', async ({ page }) => {
  await setup(page, 'CASE_WORKER');
  let item = record;
  let failed = true;
  await page.route('**/api/cases', (route) => route.fulfill({ json: [item] }));
  await page.route('**/api/cases/' + record.id, (route) => {
    if (route.request().method() === 'PATCH') {
      if (failed) return route.fulfill({ status: 409, json: { error: 'Copy changes and reopen.' } });
      item = { ...item, ...route.request().postDataJSON() };
    }
    return route.fulfill({ json: item });
  });
  await page.goto('/cases');
  await page.getByRole('combobox', { name: 'Case type' }).selectOption('PROTECTION');
  await page.getByRole('button', { name: /In progress 1/i }).click();
  await expect(page.getByText(/CAS-A1234567/)).toBeVisible();
  await checkLayout(page, 'cases');
  await page.getByRole('link', { name: record.title }).click();
  await expect(page.getByText('CAS-A1234567')).toBeVisible();
  await page.getByRole('link', { name: 'Edit Details' }).click();
  await page.getByRole('combobox', { name: /Case status/ }).selectOption('RESOLVED');
  await page.getByLabel(/Case title/).fill('Updated meeting');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByRole('alert')).toContainText('Copy changes');
  failed = false;
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByRole('heading', { name: 'Updated meeting' })).toBeVisible();
  await expect(page.getByText('Resolved', { exact: true })).toBeVisible();
  await checkLayout(page, 'detail');
});

test('case workers can choose a student and see the actual notification behavior', async ({ page }) => {
  await setup(page, 'CASE_WORKER');
  await page.route('**/api/student-life/students', (route) => route.fulfill({ json: [student] }));
  await page.goto('/cases/new');
  await page.getByRole('combobox', { name: /Student/ }).selectOption(student.id);
  await page.getByRole('combobox', { name: 'Case type' }).selectOption('PROTECTION');
  await expect(page.getByRole('combobox', { name: 'Priority' })).toHaveValue('URGENT');
  await expect(page.getByText(/does not alert/)).toBeVisible();
  await checkLayout(page, 'new');
});

test('duty schedule uses the school date and hides drafts, with a reachable leaderboard', async ({ page }) => {
  await setup(page);
  await page.clock.setFixedTime(new Date('2026-05-09T17:30:00Z'));
  const roster = {
    id: 'r1',
    name: 'Weekend rotation',
    status: 'PUBLISHED',
    startDate: timestamp,
    endDate: timestamp,
  };
  const assignment = { id: 'a1', roster, student, dutyDefinition: { name: 'Lunch prep' }, status: 'ASSIGNED' };
  await page.route('**/api/duty-rosters', (route) => route.fulfill({ json: [roster] }));
  await page.route('**/api/duty-assignments?*', (route) =>
    route.fulfill({
      json: route.request().url().endsWith('startDate=2026-05-10&endDate=2026-05-10')
        ? [assignment, { ...assignment, id: 'draft', roster: { ...roster, status: 'DRAFT' } }]
        : [],
    }),
  );
  await page.route('**/api/duty-performance/leaderboard*', (route) =>
    route.fulfill({
      json: {
        leaderboard: [
          { student, totalAssigned: 1, totalCompleted: 1, completionRate: 100, averageRating: 4, totalPoints: 8 },
        ],
      },
    }),
  );
  await page.goto('/duties');
  await page.getByRole('button', { name: 'Pending 1' }).click();
  await expect(page.getByText('Lunch prep')).toBeVisible();
  await checkLayout(page, 'duties');
  await page.getByRole('link', { name: 'View duty leaderboard' }).click();
  await expect(page.getByText(/Mi Chan/).filter({ visible: true })).toBeVisible();
  await page.getByLabel('Start Date').fill('2026-05-10');
  await page.getByLabel('End Date').fill('2026-05-09');
  await expect(page.getByRole('button', { name: 'Apply' })).toBeDisabled();
  await checkLayout(page, 'performance');
});

test('participation retry, search and override validation preserve drafts', async ({ page }) => {
  await setup(page, 'TEACHER');
  let failed = true;
  const duty = { value: null, counted: 0, missed: 0, unrated: 0 };
  const row = {
    studentId: student.id,
    name: 'Mi Chan',
    studentCode: student.studentCode,
    boarding: true,
    rating: null,
    duty: { cooking: duty, cleaning: duty },
  };
  await page.route('**/api/participation/classes', (route) =>
    route.fulfill(
      failed
        ? { status: 503, json: { error: 'Classes offline' } }
        : {
            json: { classes: [{ id: 'c1', level: 'GED', name: 'Morning', students: 1 }], currentMonth: '2026-05' },
          },
    ),
  );
  await page.route('**/api/participation/rubric', (route) => route.fulfill({ json: DEFAULT_RUBRIC }));
  await page.route('**/api/participation/sheet?*', (route) => route.fulfill({ json: { rows: [row] } }));
  await page.route('**/api/participation/ratings/s1/2026-05', (route) =>
    route.fulfill({ json: { ...row, rating: route.request().postDataJSON() } }),
  );
  await page.goto('/participation');
  await expect(page.getByRole('alert')).toContainText('Classes offline');
  failed = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('combobox', { name: 'Cooking duty for Mi Chan' }).selectOption('4');
  await checkLayout(page, 'participation');
  await page.getByRole('searchbox', { name: 'Find a student' }).fill('nobody');
  await page.getByRole('button', { name: 'Save scores' }).click();
  const reason = page.getByRole('textbox', { name: /Reason for changing/ });
  await expect(reason).toBeVisible();
  await reason.fill('Makeup duty');
  await page.getByRole('button', { name: 'Save scores' }).click();
  await expect(page.getByText(/All scores for May 2026 are saved/)).toBeVisible();
});

test('conduct records expose actions and distinguish unavailable history from a clean record', async ({
  page,
}) => {
  await setup(page);
  const rule = { id: 'rule', article: 'Handbook', code: '12', severity: 'MINOR', title: 'Late arrival' };
  const violation = {
    id: 'v1',
    studentName: 'Mi Chan',
    studentId: 's1',
    studentCode: student.studentCode,
    ruleCode: rule.code,
    ruleTitle: rule.title,
    article: rule.article,
    severity: rule.severity,
    reportedByName: 'Staff',
    occurredAt: timestamp,
    note: 'Reviewed with student',
  };
  await page.route('**/api/student-life/students', (route) => route.fulfill({ json: [student] }));
  await page.route('**/api/conduct/rules', (route) => route.fulfill({ json: [rule] }));
  await page.route('**/api/conduct/violations*', (route) => route.fulfill({ json: [violation] }));
  await page.route('**/api/conduct/students/s1/summary', (route) =>
    route.fulfill({ status: 503, json: { error: 'Unavailable' } }),
  );
  await page.goto('/conduct');
  await page.getByText('View note and action').click();
  await expect(page.getByText(violation.note)).toBeVisible();
  await checkLayout(page, 'conduct');
  await page.getByRole('button', { name: 'Report Violation' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: /Student/ }).selectOption('s1');
  await expect(dialog.getByText('Could not load prior violations.')).toBeVisible();
  await expect(dialog.getByText(/No prior violations/)).toHaveCount(0);
  await checkLayout(page, 'report');
});

test('success filters distinguish overdue, due today and completed plans', async ({ page }) => {
  await setup(page);
  await page.clock.setFixedTime(new Date('2026-05-10T12:00:00Z'));
  const plan = {
    id: 'p1',
    title: 'Attendance review',
    student,
    priority: 'HIGH',
    status: 'OPEN',
    reason: 'Absences',
    dueDate: timestamp,
  };
  await page.route('**/api/student-success', (route) =>
    route.fulfill({
      json: {
        students: [
          {
            ...student,
            name: 'Mi Chan',
            className: 'GED',
            score: 55,
            risk: 'HIGH',
            activeInterventions: 2,
            reasons: [{ label: 'Low attendance' }],
            metrics: { attendanceRate: 50, missingHomework: 2, examAverage: null },
          },
        ],
      },
    }),
  );
  await page.route('**/api/interventions', (route) =>
    route.fulfill({
      json: [
        plan,
        { ...plan, id: 'p2', title: 'Earlier review', dueDate: '2026-05-09' },
        { ...plan, id: 'p3', status: 'COMPLETED', dueDate: '2026-05-08' },
      ],
    }),
  );
  await page.goto('/student-success');
  await expect(page.getByText('Mi Chan', { exact: true })).toBeVisible();
  await checkLayout(page, 'success');
  await page.getByRole('button', { name: 'Overdue 1' }).click();
  await expect(page.getByRole('heading', { name: /Earlier review/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Attendance review/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open plans 2' }).click();
  await expect(page.getByText(/Review 10 May 2026/)).toBeVisible();
  await checkLayout(page, 'plans');
});

test('participation ignores a previous month while the next sheet loads', async ({ page }) => {
  await setup(page);
  const duty = { value: null, counted: 0, missed: 0, unrated: 0 };
  await page.route('**/api/participation/classes', (route) =>
    route.fulfill({
      json: { classes: [{ id: 'c1', name: 'Class', level: 'GED', students: 1 }], currentMonth: '2026-05' },
    }),
  );
  await page.route('**/api/participation/rubric', (route) => route.fulfill({ json: DEFAULT_RUBRIC }));
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/participation/sheet?*', async (route) => {
    const month = new URL(route.request().url()).searchParams.get('month');
    if (month === '2026-04') await pending;
    await route.fulfill({
      json: {
        rows: [
          {
            studentId: 's1',
            name: 'Student ' + month,
            studentCode: 'GED-041',
            duty: { cooking: duty, cleaning: duty },
            rating: null,
          },
        ],
      },
    });
  });
  await page.goto('/participation');
  await expect(page.getByRole('link', { name: 'Student 2026-05' })).toBeVisible();
  const requested = page.waitForRequest((request) => request.url().includes('month=2026-04'));
  await page.getByRole('button', { name: 'Previous month' }).click();
  await requested;
  await expect(page.getByRole('link', { name: 'Student 2026-05' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByRole('link', { name: 'Student 2026-03' })).toBeVisible();
  release();
  await expect(page.getByRole('link', { name: 'Student 2026-04' })).toHaveCount(0);
});

test('a student starts a duty, completes it and sees the updated history', async ({ page }) => {
  await setup(page, 'STUDENT');
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: {
        user: {
          id: 'report-test',
          role: 'STUDENT',
          studentId: 's1',
          isActive: true,
          firstName: 'Mi',
          lastName: 'Chan',
          cursorEffect: 'NONE',
        },
      },
    }),
  );
  await page.clock.setFixedTime(new Date('2026-05-10T12:00:00Z'));
  let status = 'ASSIGNED';
  await page.route('**/api/duty-performance/s1', (route) =>
    route.fulfill({
      json: {
        history: [
          {
            id: 'd1',
            scheduledDate: timestamp,
            status,
            roster: { name: 'Week one' },
            dutyDefinition: { name: 'Breakfast setup' },
          },
        ],
        statistics: {
          totalAssigned: 1,
          totalCompleted: status === 'COMPLETED' ? 1 : 0,
          completionRate: status === 'COMPLETED' ? 100 : 0,
          totalPoints: 0,
          averageRating: null,
        },
      },
    }),
  );
  await page.route('**/api/duty-assignments/d1', (route) => {
    status = route.request().postDataJSON().status;
    return route.fulfill({ json: { status } });
  });
  await page.goto('/student/duties');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Mark Done' }).click();
  await expect(page.getByText('100%', { exact: true })).toBeVisible();
  await expect(page.getByText('No upcoming duties.')).toBeVisible();
  await checkLayout(page, 'myduties');
});
