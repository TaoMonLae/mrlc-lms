import { expect, test, type Page } from '@playwright/test';
import { CURRENT_RELEASE } from '../../src/data/releases';

test.use({ serviceWorkers: 'block' });

async function openLessons(page: Page, role: string) {
  const user = { id: 'owner', role, firstName: 'Lesson', lastName: 'Tester', isActive: true };
  const lesson = {
    id: 'earth',
    title: 'Earth science',
    videoUrl: '/uploads/videos/earth.mp4',
    thumbnailUrl: null,
    duration: 600,
    className: 'Year 1',
    subjectName: 'Science',
    status: 'PUBLISHED',
    visibility: 'ALL',
    uploadedById: 'owner',
    uploadedByName: 'Aye',
    createdAt: '2026-09-17T06:00:00Z',
  };
  const videos = [
    lesson,
    { ...lesson, id: 'river', title: 'River systems', isRequired: true, dueDate: '2029-02-21' },
    {
      ...lesson,
      id: 'math',
      title: 'Numbers',
      uploadedById: 'other',
      uploadedByName: 'May',
      subjectName: 'Math',
      className: 'Year 2',
    },
  ];
  const changes: string[] = [];
  let failList = role === 'ADMIN';
  let failProgress = role === 'STUDENT';
  let failOne = true;
  await page.addInitScript(
    ({ user, releaseId }) => {
      sessionStorage.setItem('auth_token', 'video-fixture');
      sessionStorage.setItem('auth_user', JSON.stringify(user));
      localStorage.setItem(`mrlc:release-seen:${user.id}`, releaseId);
    },
    { user, releaseId: CURRENT_RELEASE.id },
  );
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/stream')) return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
    if (path === '/api/auth/me') return route.fulfill({ json: { user } });
    if (path === '/api/videos') {
      if (failList) {
        return route.fulfill({ status: 503, json: { error: 'List unavailable' } });
      }
      return route.fulfill({ json: videos });
    }
    if (path === '/api/videos/progress') {
      if (failProgress) {
        return route.fulfill({ status: 503, json: { error: 'History unavailable' } });
      }
      return route.fulfill({
        json: [
          {
            videoId: 'river',
            currentPosition: 300,
            resumePosition: 120,
            isCompleted: false,
            lastWatchedAt: '2026-09-18',
          },
          { videoId: 'math', currentPosition: 600, isCompleted: true, lastWatchedAt: '2026-09-17' },
        ],
      });
    }
    if (path.startsWith('/api/videos/') && ['DELETE', 'PUT'].includes(route.request().method())) {
      changes.push(path);
      if (path.endsWith('/river') && role === 'TEACHER' && failOne) {
        failOne = false;
        return route.fulfill({ status: 503, json: { error: 'Retry' } });
      }
      return route.fulfill({ json: {} });
    }
    return route.fulfill({ json: path.includes('settings') ? {} : [] });
  });
  await page.goto(role === 'ADMIN' ? '/videos' : '/' + role.toLowerCase() + '/videos');
  if (failList || failProgress) {
    const retry = page.getByRole('button', { name: 'Retry', exact: true });
    await expect(retry).toBeVisible();
    if (failList) await expect(page.getByText('No lessons yet')).toHaveCount(0);
    if (failProgress) await expect(page.getByRole('combobox', { name: 'All lessons' })).toBeDisabled();
    failList = false;
    failProgress = false;
    await retry.click();
  }
  return changes;
}

test('retry failed loading, clear hidden selections and confirm deletion by title', async ({ page }) => {
  const changes = await openLessons(page, 'ADMIN');
  await page.getByRole('button', { name: 'Select Earth science' }).click();
  await page.getByRole('textbox', { name: 'Search video lessons' }).fill('  May  math  ');
  await expect(page.getByText('1 selected')).toHaveCount(0);
  await page.getByRole('button', { name: 'Select all', exact: true }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Numbers');
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByText('No matching lessons')).toBeVisible();
  expect(changes).toEqual(['/api/videos/math']);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('link', { name: 'Watch Earth science' })).toBeVisible();
});

test('teacher bulk archive excludes other uploaders and keeps only failed selections', async ({ page }) => {
  const changes = await openLessons(page, 'TEACHER');
  await page.getByRole('button', { name: 'Select my lessons' }).click();
  await expect(page.getByRole('button', { name: 'Select Numbers' })).toHaveCount(0);
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page.getByText('1 selected')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select River systems' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page.getByText('Archived', { exact: true })).toHaveCount(2);
  expect(changes.sort()).toEqual(['/api/videos/earth', '/api/videos/river', '/api/videos/river']);
});

test('student history retries, resumes at the saved position and filters by progress', async ({ page }, info) => {
  await openLessons(page, 'STUDENT');
  await expect(page.getByRole('link', { name: 'Continue watching · 2:00' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Watch progress for River systems' })).toHaveAttribute(
    'aria-valuenow',
    '50',
  );
  await expect(page.getByRole('article').first()).toContainText('River systems');
  await expect(page.getByRole('button', { name: 'New Playlist' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('video-browser.png'), fullPage: true });
  await page.getByRole('combobox', { name: 'All lessons' }).click();
  await page.getByRole('option', { name: 'Not started' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('article')).toContainText('Earth science');
});
