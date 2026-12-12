import type { NewsArticle, NewsSource, PrismaClient } from '@prisma/client';
import { setTimeout as wait } from 'node:timers/promises';
import { extractArticle, parseNewsFeed } from './newsContent';
import { feedOnly, fetchNews, publicUrl } from './newsFetch';

type Feed = Pick<NewsSource, 'id' | 'feedUrl' | 'enabled'>;
type Result = { ok: boolean; count: number; error?: string };
type Story = Pick<NewsArticle, 'id' | 'link' | 'title' | 'content' | 'imageUrl' | 'summary' | 'author'>;
type Details = Partial<Pick<Story, 'content' | 'imageUrl' | 'author'>>;

export function newsImporter(
  db: Pick<PrismaClient, 'newsSource' | 'newsArticle'>,
  logger: { warn: (...args: unknown[]) => void },
  fetchResource = fetchNews,
) {
  const refreshing = new Map<string, Promise<Result>>();
  const reading = new Map<string, Promise<Details>>();
  const retryAt = new Map<string, number>();
  const queue = new Map<string, Story>();
  const busy = new Set<string>();
  let active = 0;

  function eligible(story: Story) {
    const link = publicUrl(story.link);
    return !!link && (!story.content || !story.imageUrl) && !feedOnly(new URL(link)) &&
      (retryAt.get(story.id) || 0) <= Date.now();
  }

  async function collect(story: Story): Promise<Details> {
    const { text, url } = await fetchResource(story.link, 'article');
    const result = extractArticle(text, url, story);
    const data: Details = {};
    if (!story.content && result.content) data.content = result.content;
    if (!story.imageUrl && result.imageUrl) data.imageUrl = result.imageUrl;
    if (!story.author && result.author) data.author = result.author;
    if (!Object.keys(data).length) return {};
    const saved = await db.newsArticle.updateMany({
      where: { id: story.id, link: story.link, source: { enabled: true },
        ...(data.content && { content: story.content }), ...(data.imageUrl && { imageUrl: story.imageUrl }) },
      data,
    });
    return saved.count ? data : {};
  }

  function read(story: Story): Promise<Details> {
    const current = reading.get(story.id);
    if (current) return current;
    if (!eligible(story) || reading.size >= 10) return Promise.resolve({});
    queue.delete(story.id);
    const task = collect(story)
      .catch(() => ({}))
      .finally(() => {
        reading.delete(story.id);
        if (retryAt.size >= 3000) retryAt.delete(retryAt.keys().next().value);
        retryAt.set(story.id, Date.now() + 30 * 60_000);
      });
    reading.set(story.id, task);
    return task;
  }

  function drain() {
    for (const [id, story] of queue) {
      if (active >= 4) return;
      const host = new URL(story.link).hostname;
      if (busy.has(host)) continue;
      queue.delete(id);
      busy.add(host);
      active++;
      void read(story).finally(async () => {
        await wait(1200, undefined, { ref: false });
        busy.delete(host);
        active--;
        drain();
      });
    }
  }

  async function ingest(source: Feed): Promise<Result> {
    let count = 0;
    try {
      const { text, url } = await fetchResource(source.feedUrl, 'feed');
      const items = await parseNewsFeed(text, url);
      let failures = 0;
      for (const item of items) {
        const { link, title, content, imageUrl, author, summary, publishedAt } = item;
        try {
          const story = await db.newsArticle.upsert({
            where: { sourceId_link: { sourceId: source.id, link } },
            create: { sourceId: source.id, ...item },
            update: {
              title, summary: summary ?? undefined, publishedAt: publishedAt ?? undefined,
              content: content ?? undefined, imageUrl: imageUrl ?? undefined, author: author ?? undefined,
            },
            select: { id: true, link: true, title: true, summary: true, content: true, imageUrl: true, author: true },
          });
          count++;
          if (source.enabled && eligible(story) && queue.size < 1200) queue.set(story.id, story);
        } catch (error) {
          failures++;
          logger.warn('News article could not be saved', source.id, error instanceof Error ? error.name : 'Unknown error');
        }
      }
      drain();
      if (failures) throw new Error('Could not save ' + failures + ' of ' + items.length + ' stories.');
      await db.newsSource.update({ where: { id: source.id }, data: { lastFetchedAt: new Date(), lastError: null } });
      return { ok: true, count };
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 300) : 'Unable to read feed.';
      logger.warn('News refresh failed', source.id, message);
      await db.newsSource.update({
        where: { id: source.id }, data: { lastFetchedAt: new Date(), lastError: message },
      }).catch(() => {});
      return { ok: false, count, error: message };
    }
  }

  function refreshSource(source: Feed) {
    const current = refreshing.get(source.id);
    if (current) return current;
    const task = ingest(source).finally(() => refreshing.delete(source.id));
    refreshing.set(source.id, task);
    return task;
  }

  async function refresh(sources: Feed[]) {
    let count = 0;
    let failed = 0;
    const pending = sources.values();
    await Promise.all(Array.from({ length: Math.min(6, sources.length) }, async () => {
      for (const source of pending) {
        const result = await refreshSource(source);
        count += result.count;
        if (!result.ok) failed++;
      }
    }));
    return { count, failed, sources: sources.length };
  }

  return { read, refreshSource, refresh };
}
