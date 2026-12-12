import assert from 'node:assert/strict';
import test from 'node:test';
import { extractArticle, parseNewsFeed } from '../../lib/newsContent';
import { isPublicAddress, publicUrl } from '../../lib/newsFetch';
import { newsImporter } from '../../lib/newsImport';

const root = 'https://press.example/news/';
const body = ['Students measured rainfall every morning for their class project.', 'The class compared readings and graphed the results over time.', 'In the final week, the students presented what they had learned.']
  .map(text => '<p>' + (text + ' ').repeat(4) + '</p>').join('');
const page = `<html><head><title>Rainfall</title><meta property="og:image" content="/media/cover.jpg"><meta name="author" content="Science desk"></head>
<body><nav>Site links</nav><article><h1>Rainfall</h1><img src="/media/cover.jpg">${body}<a href="../data">Read data</a>
<img src="blank.gif" data-src="chart.png" onerror="alert(1)"><script>tracking()</script><form>Sign up</form></article></body></html>`;
const rss = (fields = '') => `<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>School news</title>
<item><title>Rainfall</title><link>rainfall</link><description>A study of rainfall</description>${fields}</item></channel></rss>`;

test('BBC-style media thumbnails, nested media and relative feed URLs survive parsing', async () => {
  const [story] = await parseNewsFeed(rss('<enclosure type="audio/mpeg" url="episode.mp3"/><media:thumbnail url="//images.example/t.jpg" width="240"/>'), root);
  assert.equal(story.imageUrl, 'https://images.example/t.jpg');
  assert.equal(story.link, root + 'rainfall');
  assert.equal(story.content, null);
  const [group] = await parseNewsFeed(rss('<media:group><media:content medium="video" url="clip.mp4"/><media:thumbnail url="/photo.jpg"/></media:group>'), root);
  assert.equal(group.imageUrl, 'https://press.example/photo.jpg');
});

test('full feed HTML retains paragraphs and safe links without scripts or duplicated cover photos', async () => {
  const [story] = await parseNewsFeed(rss(`<content:encoded><![CDATA[<img src="photo.jpg"/>${body}<script>tracking()</script><a href="javascript:alert(1)">more</a>]]></content:encoded>`), root);
  assert.equal(story.imageUrl, root + 'photo.jpg');
  assert.match(story.content!, /<p>Students/);
  assert.doesNotMatch(story.content!, /img|script|tracking/);
  assert.equal(story.summary, 'A study of rainfall');
});

test('article extraction keeps the lead photo, body, byline and resolved links, excluding page controls', () => {
  const story = { title: 'Rainfall', summary: 'A study of rainfall', imageUrl: null };
  const result = extractArticle(page, root + 'rainfall', story);
  assert.equal(result.imageUrl, 'https://press.example/media/cover.jpg');
  assert.equal(result.author, 'Science desk');
  assert.match(result.content!, /Students measured/);
  assert.match(result.content!, /https:\/\/press.example\/data/);
  assert.match(result.content!, /https:\/\/press.example\/news\/chart.png/);
  assert.doesNotMatch(result.content!, /tracking|<script|onerror|Sign up|Site links|cover.jpg/);
  for (const directive of ['noarchive', 'noindex', 'nosnippet']) {
    assert.deepEqual(extractArticle(page.replace('<head>', '<head><meta name="robots" content="' + directive + '">'), root, story), {});
  }
  assert.deepEqual(extractArticle(page.replace('<article>', '<article data-paywall="true">'), root, story), {});
  assert.equal(extractArticle(page.replace(body, '<p>A study of rainfall</p>'), root, story).content, null);
});

test('source addresses and redirects must point to public web destinations', () => {
  for (const address of ['127.0.0.1', '::1', 'fe80::1', '::ffff:192.168.1.3', '169.254.169.254', '10.0.0.4', 'fd00::1']) {
    assert.equal(isPublicAddress(address), false);
  }
  for (const url of ['file:///news', 'data:text/html,abc', 'javascript:alert(1)', 'http://localhost/', 'http://127.1/', 'https://u:p@example.com/', 'https://example.com:8443/', 'http://[::1]/']) {
    assert.equal(publicUrl(url), null);
  }
  assert.equal(isPublicAddress('1.1.1.1'), true);
});

test('on-demand requests share work and never erase the stored article on a later summary-only refresh', async () => {
  const [sourceStory] = await parseNewsFeed(rss(), root);
  const story = { ...sourceStory, id: 'abc' };
  let pages = 0;
  const importer = newsImporter({
    newsArticle: {
      upsert: async ({ update }: any) => {
        for (const [key, value] of Object.entries(update)) if (value !== undefined) Object.assign(story, { [key]: value });
        return story;
      },
      updateMany: async ({ data }: any) => { Object.assign(story, data); return { count: 1 }; },
    },
    newsSource: { update: async () => ({}) },
  } as any, console, async (url, kind) => {
    if (kind === 'feed') return { url, text: rss() };
    pages++;
    return { url, text: page };
  });
  const source = { id: 'a', feedUrl: root, enabled: true };
  const first = await importer.refreshSource(source);
  assert.equal(first.count, 1);
  await Promise.all([importer.read(story), importer.read(story)]);
  await importer.refreshSource(source);
  assert.equal(pages, 1);
  assert.equal(story.imageUrl, 'https://press.example/media/cover.jpg');
  assert.match(story.content!, /Students measured/);
});

test('failed extraction leaves a readable summary and suppresses repeated requests', async () => {
  const [story] = await parseNewsFeed(rss(), root);
  let calls = 0;
  const importer = newsImporter({} as any, console, async () => { calls++; throw new Error('Unavailable'); });
  assert.deepEqual(await importer.read({ ...story, id: '1', link: 'https://www.bbc.com/burmese/story' }), {});
  assert.equal(calls, 0);
  for (let n = 0; n < 3; n++) assert.deepEqual(await importer.read({ ...story, id: '2' }), {});
  assert.equal(calls, 1);
});

test('a failed article write is reported and excluded from refresh counts', async () => {
  const importer = newsImporter({
    newsArticle: { upsert: async () => { throw new Error('Could not save'); } },
    newsSource: { update: async () => ({}) },
  } as any, { warn: () => {} }, async url => ({ url, text: rss() }));
  const result = await importer.refresh([{ id: 'a', enabled: true, feedUrl: root }]);
  assert.deepEqual(result, { count: 0, failed: 1, sources: 1 });
});

test('a feed redirected to a homepage reports an actionable feed error', async () => {
  await assert.rejects(parseNewsFeed('<!doctype html><html><head></head><body>Home</body></html>', root), /RSS or Atom feed URL/);
});

test('a feed photo and the publisher cover do not get repeated in the article body', () => {
  const story = { title: 'Rainfall', summary: 'Study results', imageUrl: root + 'thumb.jpg' };
  const result = extractArticle(page, root + 'rainfall', story);
  assert.equal(result.imageUrl, story.imageUrl);
  assert.match(result.content!, /chart.png/);
  assert.doesNotMatch(result.content!, /thumb.jpg|cover.jpg/);
});
