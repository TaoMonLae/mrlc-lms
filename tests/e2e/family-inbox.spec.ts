import { test, expect, type Page } from '@playwright/test';
import { setup } from './reportFixture';

const guardian = { firstName: 'Mi', lastName: 'Nanda', email: 'nanda@example.test' };
const student = { preferredName: 'Thiri', user: null, studentCode: 'S201', class: { name: 'GED Foundation' } };
const createdAt = '2026-12-11T01:30:00Z';
const open = {
  id: 'm1',
  topic: 'LEARNING',
  status: 'OPEN',
  createdAt,
  student,
  guardian,
  body: 'Could you send us the reading list for next term?',
  reply: null,
  repliedAt: null,
  guardianReadAt: null,
};
const answered = {
  ...open,
  id: 'm2',
  topic: 'FEES',
  status: 'ANSWERED',
  body: 'When is the next payment due?',
  student: { ...student, preferredName: 'Aye', studentCode: 'S202' },
  reply: 'Please visit the office on Monday.',
  repliedAt: '2026-12-11T03:00:00Z',
  repliedByName: 'Office',
};
const notice = {
  id: 'a1',
  type: 'MEDICAL',
  status: 'SUBMITTED',
  startDate: '2026-12-14',
  endDate: '2026-12-15',
  reason: 'Thiri has an appointment at the clinic.',
  student,
  guardian,
  createdAt,
};
const link = {
  id: 'l1',
  age: 19,
  basis: 'ADULT_NO_CONSENT',
  scopes: [],
  student: { name: 'Aye', code: 'S202', className: 'GED Foundation' },
  guardian: { name: 'Mi Nanda', email: guardian.email, active: true },
  consent: { at: null, scopes: [] },
};

async function inbox(page: Page) {
  await setup(page);
  await page.route('**/api/family/inbox', (route) => route.fulfill({ json: [answered, open] }));
  await page.route('**/api/family/absences/inbox', (route) => route.fulfill({ json: [notice] }));
  await page.route('**/api/family/links', (route) => route.fulfill({ json: [link] }));
}

test('staff can review messages in the family inbox', async ({ page }) => {
  await inbox(page);
  await page.goto('/family/inbox');
  await expect(page.getByText(open.body)).toBeVisible();
});

test('search, pending filters, isolated errors and reply drafts survive switching tabs', async ({
  page,
}, info) => {
  await inbox(page);
  await page.route('**/api/family/links', (route) =>
    route.fulfill({ status: 503, json: { error: 'Family links unavailable' } }),
  );
  const replies: unknown[] = [];
  let messages: unknown[] = [answered, open];
  await page.route('**/api/family/inbox', (route) => route.fulfill({ json: messages }));
  await page.route('**/api/family/inbox/m1', (route) => {
    replies.push(route.request().postDataJSON());
    if (replies.length === 1)
      return route.fulfill({ status: 409, json: { error: 'Please review before sending.' } });
    const sent = { ...open, status: 'ANSWERED', reply: 'I will send it today.', repliedAt: createdAt };
    messages = [sent, answered];
    return route.fulfill({ json: sent });
  });
  await page.goto('/family/inbox');
  const first = page.getByRole('button', { name: /Thiri.*Awaiting reply/ });
  await expect(first).toBeVisible();
  await page.screenshot({ path: info.outputPath('queue.png'), animations: 'disabled', scale: 'css' });
  const search = page.getByRole('searchbox', { name: 'Search messages' });
  await search.fill('S202');
  await expect(first).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Awaiting reply' }).check();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await first.click();
  const field = page.getByRole('textbox', { name: 'Reply to guardian' });
  await field.fill('I will send it today.');
  await page.screenshot({ path: info.outputPath('details.png'), animations: 'disabled', scale: 'css' });
  await page.getByRole('tab', { name: /Family links/ }).click();
  await expect(page.getByRole('alert')).toHaveText('Family links unavailable');
  await page.getByRole('tab', { name: /Messages/ }).click();
  await expect(field).toHaveValue('I will send it today.');
  const submit = page.getByRole('button', { name: 'Send reply' });
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('Please review before sending.');
  await expect(field).toHaveValue('I will send it today.');
  await submit.click();
  await expect(page.getByText('Reply sent to Mi Nanda.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Thiri.*Answered/ })).toBeVisible();
  expect(replies).toEqual(Array(2).fill({ reply: 'I will send it today.', expectedRepliedAt: null }));
  await page.getByRole('button', { name: /Aye.*Answered/ }).click();
  await page.getByRole('button', { name: 'Edit reply' }).click();
  await expect(page.getByLabel('Update reply')).toHaveValue(answered.reply);
  await expect(page.getByRole('button', { name: 'Send updated reply' })).toBeDisabled();
});

test('acknowledgement respects staff settings and sharing choices can be recorded in dark mode', async ({
  page,
}, info) => {
  await inbox(page);
  await page.addInitScript(() => localStorage.setItem('mrlc-lms-theme', 'dark'));
  let note: unknown;
  let consent: unknown;
  await page.route('**/api/family/absences/a1/acknowledge', (route) => {
    note = route.request().postDataJSON();
    return route.fulfill({ json: { excusedRecords: 0 } });
  });
  await page.route('**/api/family/links/l1/consent', (route) => {
    consent = route.request().postDataJSON();
    return route.fulfill({ json: { id: 'l1' } });
  });
  await page.goto('/family/inbox');
  await page.getByRole('tab', { name: /Messages/ }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /Thiri.*New notice/ }).click();
  await page.getByLabel('Note to the family (optional)').fill('Received');
  await page.getByRole('checkbox', { name: /Change existing/ }).uncheck();
  await page.screenshot({ path: info.outputPath('notice.png'), animations: 'disabled', scale: 'css' });
  await page.getByRole('button', { name: 'Acknowledge', exact: true }).click();
  await expect(page.getByText(/No attendance records changed/)).toBeVisible();
  expect(note).toEqual({ staffNote: 'Received', markExcused: false });
  await page.getByRole('tab', { name: /Family links/ }).click();
  await page.getByRole('button', { name: /Aye.*Awaiting choice/ }).click();
  await expect(page.getByRole('button', { name: 'Record no sharing' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Learning and results' }).check();
  await page.getByLabel('How the learner answered').fill('Signed consent');
  await page.screenshot({ path: info.outputPath('consent.png'), animations: 'disabled', scale: 'css' });
  await page.getByRole('button', { name: 'Save sharing choice' }).click();
  await expect(page.getByText('Sharing choice recorded for Aye.')).toBeVisible();
  expect(consent).toEqual({ scopes: ['LEARNING'], note: 'Signed consent', expectedConsentAt: null });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('switching learners clears the composer and marks only the received reply version as read', async ({
  page,
}) => {
  await setup(page, 'GUARDIAN');
  const learners = [
    { id: 's1', name: 'Thiri', unreadReplies: 1 },
    { id: 's2', name: 'Aye', unreadReplies: 0 },
  ];
  await page.route('**/api/family/students', (route) => route.fulfill({ json: learners }));
  await page.route('**/api/family/students/*/overview', (route) =>
    route.fulfill({ status: 503, json: { error: 'Overview unavailable' } }),
  );
  await page.route('**/api/family/messages?*', (route) =>
    route.fulfill({ json: route.request().url().endsWith('s1') ? [open, answered] : [] }),
  );
  let receipt: unknown;
  await page.route('**/api/family/messages/read', (route) => {
    receipt = route.request().postDataJSON();
    return route.fulfill({ json: { updated: 1, remaining: 0 } });
  });
  await page.goto('/family?student=s1&view=messages');
  await expect(page.getByText(answered.reply)).toBeVisible();
  await expect
    .poll(() => receipt)
    .toEqual({ studentId: 's1', replies: [{ id: 'm2', repliedAt: answered.repliedAt }] });
  const draft = page.getByLabel('Your message');
  await draft.fill('Private note for Thiri');
  await page.getByRole('button', { name: 'Aye', exact: true }).click();
  await expect(draft).toHaveValue('');
  await expect(page.getByText(answered.reply)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Send to MRLC' })).toBeDisabled();
});

test('long queues are searchable beyond the first page and stale drafts cannot replace a new answer', async ({
  page,
}, info) => {
  await inbox(page);
  const longName = 'A'.repeat(90);
  const batch = Array.from({ length: 25 }, (_, index) => ({ ...open, id: 'extra-' + index }));
  let last = {
    ...open,
    student: { ...student, preferredName: longName, studentCode: 'S999' },
    body: 'reading'.repeat(100),
  };
  await page.route('**/api/family/inbox', (route) => route.fulfill({ json: [...batch, last] }));
  await page.goto('/family/inbox');
  const target = page.getByRole('button', { name: new RegExp(longName) });
  await expect(page.getByText('25 of 26 shown')).toBeVisible();
  await expect(target).toHaveCount(0);
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(target).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search messages' }).fill('S999');
  if (info.project.name.includes('mobile')) await target.tap();
  else await target.click();
  await page.getByLabel('Reply to guardian').fill('My unsent reply');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  last = {
    ...last,
    status: 'ANSWERED',
    reply: 'New answer from another staff member',
    repliedAt: answered.repliedAt,
  };
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByText(last.reply)).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('record changed');
  await expect(page.getByRole('button', { name: 'Send updated reply' })).toBeDisabled();
  await page.getByRole('button', { name: 'Discard draft' }).click();
  await page.getByRole('button', { name: 'Edit reply' }).click();
  await expect(page.getByLabel('Update reply')).toHaveValue(last.reply);
});
