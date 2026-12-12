import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { CURRENT_RELEASE } from '../../src/data/releases';

export const className = 'GED Foundation';

export async function setup(page: Page, role = 'ADMIN') {
  const user = {
    id: 'report-test',
    role,
    firstName: 'Test',
    lastName: 'Educator',
    isActive: true,
    cursorEffect: 'NONE',
  };
  await page.addInitScript(
    ({ user, release }) => {
      sessionStorage.setItem('auth_token', 'fixture');
      sessionStorage.setItem('auth_user', JSON.stringify(user));
      localStorage.setItem('mrlc:release-seen:' + user.id, release);
      if (user.role === 'TEACHER') localStorage.setItem('mrlc-lms-theme', 'dark');
    },
    { user, release: CURRENT_RELEASE.id },
  );
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/stream'))
      return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
    if (path === '/api/auth/me') return route.fulfill({ json: { user } });
    if (path === '/api/reports/class-options') return route.fulfill({ json: [{ id: 'c1', name: className }] });
    if (path === '/api/subjects') return route.fulfill({ json: [{ id: 'bio', name: 'Biology' }] });
    return route.fulfill({ json: path.includes('settings') ? { name: 'Test School' } : [] });
  });
}

export async function select(page: Page, label: string, name: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

export async function download(page: Page, name: string) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name }).click();
  const file = await pending;
  return { filename: file.suggestedFilename(), content: await readFile(await file.path()) };
}
