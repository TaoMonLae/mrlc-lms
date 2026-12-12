import { lookup } from 'node:dns/promises';
import { get as httpGet, type IncomingMessage } from 'node:http';
import { get as httpsGet } from 'node:https';
import { isIP } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import ipaddr from 'ipaddr.js';
import robotsParser from 'robots-parser';

const agent = 'MRLCNewsroom';
const maxRedirects = 4;
const limits = { feed: 4_000_000, article: 2_500_000, robots: 512_000 };
type Resource = keyof typeof limits;
type Site = { expires: number; nextAt: number; rules: Promise<ReturnType<typeof robotsParser> | null> };
const robots = new Map<string, Site>();

export function publicUrl(value: unknown, base?: string): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 4096) return null;
  try {
    const url = new URL(value.trim(), base);
    const host = url.hostname.replace(/\.$/, '');
    if (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password ||
        !host.includes('.') || isIP(host) || host.startsWith('[') || /\.(?:local|internal|localhost|home|lan)$/.test(host)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function isPublicAddress(address: string) {
  return ipaddr.isValid(address) && ipaddr.process(address).range() === 'unicast';
}

export function feedOnly(url: URL) {
  return /(^|\.)bbc\.(com|co\.uk)$/i.test(url.hostname.replace(/\.$/, ''));
}

async function request(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  const answers = await lookup(url.hostname, { all: true });
  if (!answers.length || answers.some(answer => !isPublicAddress(answer.address))) {
    throw new Error('The source must use a public network address.');
  }
  const resolved = answers.find(answer => answer.family === 4) ?? answers[0];
  const get = url.protocol === 'https:' ? httpsGet : httpGet;
  return new Promise((resolve, reject) => {
    get(url, {
      agent: false, signal, family: resolved.family,
      lookup: (_host, _options, done) => done(null, resolved.address, resolved.family),
      headers: {
        'User-Agent': agent + '/1.0',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/html, text/plain, */*;q=0.1',
        'Accept-Encoding': 'gzip, deflate, br',
      },
    }, resolve).once('error', reject);
  });
}

async function readText(response: IncomingMessage, limit: number) {
  const encoding = response.headers['content-encoding'];
  const decoder = encoding === 'gzip' ? createGunzip() : encoding === 'br' ? createBrotliDecompress()
    : encoding === 'deflate' ? createInflate() : null;
  if (decoder) response.on('error', error => decoder.destroy(error));
  const stream = decoder ? response.pipe(decoder) : response;
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw new Error('Publisher response is too large.');
    chunks.push(chunk);
  }
  const charset = response.headers['content-type']?.match(/charset=["']?([\w-]+)/i)?.[1];
  const bytes = Buffer.concat(chunks);
  try { return new TextDecoder(charset).decode(bytes); } catch { return bytes.toString('utf8'); }
}

async function mayRead(url: URL, signal: AbortSignal) {
  if (feedOnly(url)) return false;
  let site = robots.get(url.origin);
  if (!site || site.expires <= Date.now()) {
    const policyUrl = url.origin + '/robots.txt';
    const rules = fetchNews(policyUrl, 'robots').then(({ text }) => robotsParser(policyUrl, text)).catch(() => null);
    if (robots.size >= 300) robots.delete(robots.keys().next().value);
    site = { expires: Date.now() + 3_600_000, nextAt: 0, rules };
    robots.set(url.origin, site);
  }
  const policy = await site.rules;
  if (!policy || !policy.isAllowed(url.href, agent)) return false;
  const delay = Math.max(1.2, policy.getCrawlDelay(agent) ?? 0) * 1000;
  const start = Math.max(Date.now(), site.nextAt);
  const pause = start - Date.now();
  if (pause > 7500) return false;
  site.nextAt = start + delay;
  if (pause > 0) await wait(pause, undefined, { signal });
  return true;
}

export async function fetchNews(input: string, kind: Resource): Promise<{ text: string; url: string }> {
  const signal = AbortSignal.timeout(kind === 'feed' ? 12_000 : kind === 'article' ? 8_000 : 4_000);
  let target = publicUrl(input);
  for (let hop = 0; hop <= maxRedirects && target; hop++) {
    const url = new URL(target);
    if (kind === 'article' && !await mayRead(url, signal)) throw new Error('Publisher allows feed access only.');
    signal.throwIfAborted();
    const response = await request(url, signal);
    try {
      const status = response.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        target = publicUrl(response.headers.location, url.href);
        if (url.protocol === 'https:' && target?.startsWith('http:')) throw new Error('Insecure redirect.');
        continue;
      }
      if (kind === 'robots' && [404, 410].includes(status)) return { text: '', url: url.href };
      if (status === 403) throw new Error('The publisher denied access (HTTP 403). Check whether it offers a public feed.');
      if (status !== 200) throw new Error('Publisher returned HTTP ' + status);
      if (kind === 'article') {
        if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(response.headers['content-type'] || '')) throw new Error('Expected an HTML article.');
        if (/noarchive|nosnippet|noindex|\bnone\b/i.test(String(response.headers['x-robots-tag'] || '')) ||
          /\bno-store\b/i.test(response.headers['cache-control'] || '')) throw new Error('Publisher restricts caching.');
      }
      const text = await readText(response, limits[kind]);
      if (kind === 'robots' && /^\s*</.test(text)) throw new Error('Invalid publisher rules.');
      return { text, url: url.href };
    } finally {
      response.destroy();
    }
  }
  throw new Error('Invalid public URL or too many redirects.');
}
