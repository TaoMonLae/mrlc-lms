import { test, expect, type Page } from '@playwright/test';
import { CURRENT_RELEASE } from '../../src/data/releases';

test.use({ serviceWorkers: 'block' });
const createdAt = '2026-05-20T10:00:00Z';
const notice = {
  id: 'notice', title: 'New library hours', body: 'The library is open from nine.', audience: 'CLASS',
  className: 'Year 9', classId: 'c1', createdAt, status: 'ACTIVE', pinned: true, createdByName: 'Teacher',
};

async function setup(page: Page, role = 'TEACHER') {
  const user = { id: 'tester', firstName: 'Test', lastName: 'Teacher', role, isActive: true, mfaEnabled: true, cursorEffect: 'NONE' };
  await page.addInitScript(({ user, release }) => {
    sessionStorage.setItem('auth_token', 'fixture');
    sessionStorage.setItem('auth_user', JSON.stringify(user));
    localStorage.setItem(`mrlc:release-seen:${user.id}`, release);
    localStorage.setItem('mrlc-lms-theme', 'light');
  }, { user, release: CURRENT_RELEASE.id });
  const conversations = ['Science', 'History'].map(title => ({
    id: title, title, unread: 0, participants: [], lastMessageAt: createdAt, type: 'GROUP', messages: [], pinnedMessages: [],
  }));
  const posts = [{
    id: 'post', body: 'Class picnic', author: { name: 'Mi Su', role: 'STUDENT' }, createdAt, audience: 'SCHOOL',
    type: 'POST', media: [{ url: '/icon-192.png' }, { url: '/icon-512.png' }], reactionCounts: {}, commentCount: 0, likeCount: 0,
  }];
  const requests: unknown[] = [];
  await page.route('**/api/**', route => {
    const request = route.request();
    const url = new URL(request.url());
    const send = (json: unknown) => route.fulfill({ json });
    if (url.pathname === '/api/auth/me') return send({ user });
    if (/settings|branding/.test(url.pathname)) return send({ name: 'MRLC', cursorEffect: 'NONE' });
    if (url.pathname === '/api/announcements') {
      if (request.method() === 'POST') { requests.push(request.postDataJSON()); return send(notice); }
      return send([notice, { ...notice, title: 'Old hours', id: 'expired', expiresAt: '2020-01-01T00:00:00Z' }]);
    }
    if (url.pathname === '/api/announcements/notice') return send(notice);
    if (url.pathname === '/api/classes') return send([{ id: 'c1', name: 'Year 9' }]);
    if (url.pathname === '/api/chat/conversations') return send(conversations);
    if (url.pathname.endsWith('/messages')) {
      if (request.method() === 'POST') {
        requests.push(request.postDataJSON());
        return send({ id: 'm1', ...request.postDataJSON(), mine: true, createdAt });
      }
      return send(conversations.find(c => url.pathname.includes(c.id)));
    }
    if (url.pathname === '/api/social/composer-options') return send({ classes: [], videos: [] });
    if (url.pathname === '/api/social') return send({ posts: url.searchParams.get('type') === 'POST' ? posts : [], nextCursor: null });
    return send([]);
  });
  return requests;
}

test('announcements show actual visibility and restore search after reading', async ({ page }) => {
  await setup(page);
  await page.goto('/announcements');
  const audience = page.getByRole('combobox', { name: 'Audience' });
  await expect.poll(async () => (await audience.boundingBox())?.width ?? 0).toBeGreaterThan(115);
  await page.getByRole('combobox', { name: 'Status' }).selectOption('Expired');
  await expect(page.getByRole('link', { name: 'Old hours' })).toBeVisible();
  await expect(page.getByRole('link', { name: notice.title })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('searchbox', { name: 'Search announcements' }).fill('library');
  await page.getByRole('link', { name: notice.title }).click();
  await expect(page.getByText('For Year 9')).toBeVisible();
  await page.locator('main').getByRole('link', { name: 'Announcements', exact: true }).click();
  await expect(page.getByRole('searchbox', { name: 'Search announcements' })).toHaveValue('library');
});

test('a class notice requires a selected class', async ({ page }) => {
  const writes = await setup(page);
  await page.goto('/announcements/new');
  await page.getByLabel('Title', { exact: true }).fill(notice.title);
  await page.getByLabel('Message Body').fill(notice.body);
  await page.getByRole('combobox').first().click();
  await page.getByRole('option', { name: 'Specific Class' }).click();
  const publish = page.getByRole('button', { name: 'Publish Announcement' });
  await publish.click();
  await expect(page.getByText('Choose a class for this announcement.')).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByRole('combobox').last().click();
  await page.getByRole('option', { name: 'Year 9' }).click();
  await publish.click();
  await expect(page).toHaveURL(/\/announcements$/);
  expect(writes).toMatchObject([{ audience: 'CLASS', classId: 'c1' }]);
});

test('chat isolates drafts and sends multiline messages only on confirmation', async ({ page, isMobile }) => {
  const writes = await setup(page);
  await page.goto('/chat');
  const draft = page.getByRole('textbox', { name: 'Message', exact: true });
  await page.getByRole('button', { name: /Science/ }).click();
  await draft.fill('First');
  await draft.press('Shift+Enter');
  await draft.pressSequentially('Second');
  if (isMobile) await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: /History/ }).click();
  await expect(draft).toHaveValue('');
  if (isMobile) await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: /Science/ }).click();
  await expect(draft).toHaveValue('First\nSecond');
  await draft.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(draft).toHaveValue('First\nSecond');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.getByRole('log')).toContainText('First Second');
  expect(writes).toEqual([{ body: 'First\nSecond', attachmentUrl: null }]);
});

test('social gallery controls work and a failed feed never shows another section', async ({ page }) => {
  await setup(page);
  await page.goto('/social');
  await page.getByRole('button', { name: 'Next photo' }).click();
  await expect(page.getByRole('button', { name: 'Photo 2' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'View full size' }).click();
  await expect(page.getByRole('dialog', { name: 'Photo 2 of 2' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'React to post' }).click();
  await page.getByRole('button', { name: 'Love', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Change reaction (LOVE)' })).toBeVisible();
  await page.route('**/api/social?*', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.getByRole('button', { name: 'Class Snapshots' }).click();
  await expect(page.getByRole('alert')).toContainText('Could not load this feed');
  await expect(page.getByText('Class picnic')).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No class snapshots have been published yet.')).toBeVisible();
});

test('moderators open the reported conversation and can reach custom sticker controls', async ({ page }) => {
  await setup(page, 'ADMIN');
  await page.route('**/api/chat/reports?*', route => route.fulfill({ json: [{
    id: 'report', status: 'OPEN', conversationId: 'Science', message: { id: 'm1', body: 'Reported message', sender: 'Test', createdAt },
  }] }));
  await page.goto('/chat/moderation');
  const request = page.waitForRequest(req => req.url().endsWith('/api/chat/conversations/Science/messages?around=m1'));
  await page.getByRole('link', { name: 'Open conversation' }).click();
  await request;
  await expect(page.getByRole('log')).toBeVisible();
  await page.route('**/api/chat/stickers', route => route.fulfill({ json: {
    packs: [{ name: 'School', editable: true, stickers: ['/stickers/builtin.png', '/uploads/stickers/School/hello.png'] }],
  } }));
  await page.goto('/chat/stickers');
  await expect(page.getByRole('button', { name: 'Remove School sticker 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove School sticker 1' })).toHaveCount(0);
  await expect(page.getByLabel('New pack')).toBeVisible();
});

test('council status filters reset and forum category survives opening a discussion', async ({ page }) => {
  await setup(page);
  await page.route('**/api/council/workspace', route => route.fulfill({ json: { today: '2026-05-20', plans: [], students: [], members: [], appointments: [] } }));
  await page.route('**/api/council/entries?*', route => route.fulfill({ json: [{ id: 'duty', date: '2026-05-20', dutyName: 'Kitchen', status: 'PENDING', members: [], rating: null }] }));
  const topic = { id: 'topic', title: 'Study after class', category: 'Study together', createdAt, _count: { replies: 0 }, replies: [] };
  await page.route('**/api/council/forum?*', route => route.fulfill({ json: { topics: [topic], count: 1 } }));
  await page.route('**/api/council/forum/topic?*', route => route.fulfill({ json: topic }));
  await page.goto('/council');
  await page.getByLabel('Duty status').selectOption('COMPLETED');
  await expect(page.getByText('No duties match these filters')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('heading', { name: /Kitchen/ })).toBeVisible();
  await page.goto('/student-forum');
  await page.getByRole('button', { name: 'Study together' }).click();
  await page.getByRole('link', { name: topic.title }).click();
  await page.getByRole('link', { name: /All discussions/ }).click();
  await expect(page.getByRole('button', { name: 'Study together' })).toHaveAttribute('aria-pressed', 'true');
});
