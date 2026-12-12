import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import Parser from 'rss-parser';
import { publicUrl } from './newsFetch';

type Media = { $?: { url?: string; medium?: string; type?: string; width?: string } };
type ExtraFields = {
  'content:encoded'?: string;
  'media:thumbnail'?: Media[];
  'media:content'?: Media[];
  'media:group'?: ExtraFields[];
  author?: string;
};
export type NewsStory = {
  title: string;
  link: string;
  summary: string | null;
  author: string | null;
  imageUrl: string | null;
  content: string | null;
  publishedAt: Date | null;
};

const parser = new Parser<{}, ExtraFields>({
  customFields: { item: ['media:thumbnail', 'media:content', 'media:group'].map(key => [key, key, { keepArray: true }]) },
});
const tags = new Set('p h2 h3 h4 ul ol li strong em b i u sub sup blockquote pre code br hr a figure figcaption img table tr th td thead tbody'.split(' '));
const ignored = 'script,style,iframe,form,button,svg,object,embed,audio,video,canvas,template,noscript,aside,nav,footer,[hidden],[aria-hidden="true"],[data-nosnippet],.advertisement,.related-posts,.sharedaddy,.newsletter,.social-share,.comments';
const compact = (value: string) => value.replace(/\s+/g, ' ').trim();
const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function plain(value: unknown) {
  if (typeof value !== 'string' || !value) return '';
  if (!/[<&]/.test(value)) return compact(value);
  const { document } = parseHTML('<html><body>' + value + '</body></html>');
  document.querySelectorAll(ignored).forEach(node => node.remove());
  return compact(document.body.textContent || '');
}

function photo(value: unknown, base: string) {
  const url = publicUrl(value, base);
  if (!url || /(?:spacer|tracking|pixel|1x1|blank)\.(?:gif|png)|\.svg(?:\?|$)/i.test(url)) return null;
  return url.replace(/^http:/i, 'https:');
}

function imageSource(image: Element, base: string) {
  for (const size of ['width', 'height']) {
    if (/^\d+$/.test(image.getAttribute(size) || '') && Number(image.getAttribute(size)) <= 3) return null;
  }
  const candidates = (image.getAttribute('data-srcset') || image.getAttribute('srcset') || '')
    .split(',').map(part => part.trim().split(/\s+/)).sort((a, b) => parseFloat(b[1]) - parseFloat(a[1]));
  for (const value of [image.getAttribute('data-src'), image.getAttribute('data-lazy-src'), image.getAttribute('data-original'), candidates[0][0], image.getAttribute('src')]) {
    const url = photo(value, base);
    if (url) return url;
  }
  return null;
}

function firstPhoto(root: ParentNode, base: string) {
  for (const image of root.querySelectorAll('img')) {
    const url = imageSource(image, base);
    if (url) return url;
  }
  return null;
}

function serialize(node: Node, base: string, images: Set<string>, depth = 0): string {
  if (depth > 65) return '';
  if (node.nodeType === 3) return escape(node.textContent || '');
  if (node.nodeType !== 1) return '';
  const el = node as Element;
  const tag = el.localName;
  if (tag === 'img') {
    const url = imageSource(el, base);
    if (!url || images.has(url) || images.size >= 16) return '';
    images.add(url);
    return '<img src="' + escape(url) + '" alt="' + escape(el.getAttribute('alt') || '') + '" loading="lazy" referrerpolicy="no-referrer">';
  }
  if (tag === 'hr' || tag === 'br') return '<' + tag + '>';
  const inner = Array.from(el.childNodes, child => serialize(child, base, images, depth + 1)).join('');
  if (tag === 'a') {
    const url = publicUrl(el.getAttribute('href'), base);
    return url ? '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>' : inner;
  }
  if (!tags.has(tag)) return inner + (['div', 'section', 'article'].includes(tag) ? '\n' : '');
  return '<' + tag + '>' + inner + '</' + tag + '>';
}

function bodyOf(html: string, link: string, cover: string | null, title: string, alternate?: string | null) {
  const { document } = parseHTML('<html><body>' + html + '</body></html>');
  document.querySelectorAll(ignored).forEach(node => node.remove());
  const first = document.querySelector('h1,h2,h3');
  if (first && compact(first.textContent || '') === compact(title)) first.remove();
  const text = compact(document.body.textContent || '');
  const imageUrl = cover || firstPhoto(document.body, link);
  const excluded = new Set<string>();
  if (imageUrl) excluded.add(imageUrl);
  if (alternate) excluded.add(alternate);
  const content = serialize(document.body, link, excluded).trim();
  return { text, imageUrl, content: content.length <= 350_000 ? content : '' };
}

function feedPhoto(item: Parser.Item & ExtraFields, link: string) {
  const sources = [item, ...(item['media:group'] || [])];
  const media = sources.flatMap(s => [...(s['media:content'] || []), ...(s['media:thumbnail'] || [])])
    .map(m => m.$).sort((a, b) => Number(b?.width || 0) - Number(a?.width || 0));
  for (const file of [item.enclosure, ...media]) {
    if (!file || ('medium' in file && file.medium && file.medium !== 'image') || (file.type && !file.type.startsWith('image/'))) continue;
    const url = photo(file.url, link);
    if (url && !/\.(mp3|mp4|wav|m4a|ogg)(\?|$)/i.test(url)) return url;
  }
  return null;
}

export async function parseNewsFeed(xml: string, url: string): Promise<NewsStory[]> {
  if (/^\s*(?:<!doctype html|<html\b)/i.test(xml)) {
    throw new Error('This address returned a web page. Check the publisher’s RSS or Atom feed URL.');
  }
  const feed = await parser.parseString(xml);
  const rows = new Map<string, NewsStory>();
  for (const item of feed.items.slice(0, 30)) {
    const link = publicUrl(item.link, url) || publicUrl(item.guid);
    const title = plain(item.title);
    if (!link || !title || rows.has(link)) continue;
    const raw = item['content:encoded'] || item.content || '';
    const description = plain(item.summary || item.contentSnippet || item.content);
    const body = bodyOf(typeof raw === 'string' ? raw : '', link, feedPhoto(item, link), title);
    const isBody = body.text.length >= 320 && (body.text.length > description.length * 1.25 ||
      (body.text.length > 550 && (item['content:encoded'] || /<\/p>\s*<p[ >]/i.test(raw)) && !/(?:…|\.\.\.|read more|continue reading)\s*$/i.test(body.text)));
    const date = new Date(item.isoDate || item.pubDate || '');
    const snippet = description || body.text;
    rows.set(link, {
      link, title, summary: snippet.length > 380 ? snippet.slice(0, 377).trimEnd() + '…' : snippet || null,
      author: plain(item.creator || item.author) || null, publishedAt: Number.isFinite(date.getTime()) ? date : null,
      imageUrl: body.imageUrl, content: isBody && body.content ? body.content : null,
    });
  }
  return [...rows.values()];
}

export function extractArticle(html: string, url: string, story: Pick<NewsStory, 'title' | 'summary' | 'imageUrl'>) {
  const { document } = parseHTML(html);
  if (document.querySelector('meta[name="robots" i][content*="noarchive" i],meta[name="robots" i][content*="nosnippet" i],meta[name="robots" i][content*="noindex" i],meta[name="robots" i][content="none" i], [itemprop="isAccessibleForFree"][content="false" i], [data-paywall="true"], .paywall, #paywall') ||
    /"isAccessibleForFree"\s*:\s*"?false/i.test(html) || /^(just a moment|access denied|sign in|verify you are human|captcha)/i.test(document.title.trim())) return {};
  document.querySelectorAll('base').forEach(node => node.remove());
  const base = document.createElement('base');
  base.href = url;
  document.head.prepend(base);
  const meta = (name: string) => document.querySelector('meta[property="' + name + '" i],meta[name="' + name + '" i]')?.getAttribute('content');
  const cover = photo(meta('og:image:secure_url'), url) || photo(meta('og:image'), url) || photo(meta('twitter:image'), url) ||
    photo(meta('twitter:image:src'), url) || photo(document.querySelector('link[rel="image_src"]')?.getAttribute('href'), url);
  const author = plain(meta('author') || meta('article:author'));
  document.querySelectorAll(ignored).forEach(node => node.remove());
  const article = document.querySelector('[itemprop="articleBody"], .entry-content, .article-body, article, main, [role="main"]');
  const fallback = article?.innerHTML;
  const imageUrl = story.imageUrl || cover || (article && firstPhoto(article, url)) || null;
  const parsed = new Readability(document, { charThreshold: 240, maxElemsToParse: 25000 }).parse();
  const body = bodyOf(parsed?.content || fallback || '', url, imageUrl, story.title, cover);
  const text = body.text;
  const summary = compact(story.summary || '').replace(/(…|\.\.\.)$/, '');
  const enough = text.length >= 240 && text.length >= summary.length + 70 && !summary.startsWith(text) &&
    !/(?:subscribe|sign in|log in) to (?:continue|keep|read|unlock)|enable javascript (?:to|and)|checking your browser/i.test(text);
  const byline = author || parsed?.byline;
  return {
    imageUrl: body.imageUrl,
    content: enough && body.content ? body.content : null,
    author: byline && byline.length < 160 && !byline.startsWith('http') ? byline : null,
  };
}
