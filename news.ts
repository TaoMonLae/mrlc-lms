import express from "express";
import { newsImporter } from "./lib/newsImport";
import { feedOnly, publicUrl } from "./lib/newsFetch";
import type { Permission } from "./shared/permissions";

interface JwtPayload { userId: string; role: string; email: string; }

interface Deps {
  app: express.Express;
  prisma: any;
  authMiddleware: express.RequestHandler;
  requirePermission: (permission: Permission) => express.RequestHandler;
  createAuditLog: (
    userId: string | null, userName: string | null, action: string,
    entityType: string, entityId: string | null, description: string,
    ip: string | null, ua: string | null, severity?: string,
  ) => Promise<void>;
  logger: { error: (...a: any[]) => void; warn: (...a: any[]) => void; info: (...a: any[]) => void };
}

// Starter set of well-known, stable public RSS feeds, seeded additively (by
// unique feedUrl) on every boot — an admin can edit/disable/remove any of
// these from Settings > News Sources at any time; re-adding new categories
// here later only inserts what's missing, it never touches existing rows.
const DEFAULT_SOURCES = [
  { name: "BBC News — World", feedUrl: "http://feeds.bbci.co.uk/news/world/rss.xml", category: "World" },
  { name: "NPR News", feedUrl: "https://feeds.npr.org/1004/rss.xml", category: "World" },
  { name: "Al Jazeera — All News", feedUrl: "https://www.aljazeera.com/xml/rss/all.xml", category: "World" },
  { name: "UN News", feedUrl: "https://news.un.org/feed/subscribe/en/news/all/rss.xml", category: "Global Affairs" },
  // IT / technology
  { name: "TechCrunch", feedUrl: "https://techcrunch.com/feed/", category: "IT" },
  { name: "Ars Technica", feedUrl: "https://feeds.arstechnica.com/arstechnica/index", category: "IT" },
  { name: "The Verge", feedUrl: "https://www.theverge.com/rss/index.xml", category: "IT" },
  // AI (.AI)
  { name: "AI News", feedUrl: "https://www.artificialintelligence-news.com/feed/", category: "AI" },
  { name: "MIT Technology Review — AI", feedUrl: "https://www.technologyreview.com/topic/artificial-intelligence/feed/", category: "AI" },
  // Education / educational
  { name: "EdSurge", feedUrl: "https://www.edsurge.com/articles_rss", category: "Education" },
  { name: "Inside Higher Ed", feedUrl: "https://www.insidehighered.com/rss.xml", category: "Education" },
  { name: "KQED MindShift", feedUrl: "https://ww2.kqed.org/mindshift/feed/", category: "Education" },
  { name: "eSchool News", feedUrl: "https://www.eschoolnews.com/category/top-news/feed/", category: "Education" },
  { name: "Chalkbeat", feedUrl: "https://www.chalkbeat.org/arc/outboundfeeds/rss/", category: "Education" },
  { name: "The 74", feedUrl: "https://www.the74million.org/feed/", category: "Education" },
  { name: "K-12 Dive", feedUrl: "https://www.k12dive.com/feeds/news/", category: "Education" },
  { name: "Higher Ed Dive", feedUrl: "https://www.highereddive.com/feeds/news/", category: "Education" },
  { name: "The Hechinger Report", feedUrl: "https://hechingerreport.org/feed/", category: "Education" },
  { name: "Khan Academy Blog", feedUrl: "https://blog.khanacademy.org/feed/", category: "Education" },
  // Myanmar — independent outlets only (deliberately excludes state/military-
  // run media like Global New Light of Myanmar or MRTV, given the audience).
  { name: "The Irrawaddy", feedUrl: "https://www.irrawaddy.com/feed", category: "Myanmar" },
  { name: "Myanmar Now", feedUrl: "https://myanmar-now.org/en/feed/", category: "Myanmar" },
  { name: "Frontier Myanmar", feedUrl: "https://www.frontiermyanmar.net/en/feed/", category: "Myanmar" },
  { name: "BBC Burmese", feedUrl: "https://feeds.bbci.co.uk/burmese/rss.xml", category: "Myanmar" },
  { name: "Independent Mon News Agency (IMNA)", feedUrl: "https://monnews.org/feed/", category: "Myanmar" },
  { name: "Karen News", feedUrl: "https://karennews.org/feed/", category: "Myanmar" },
  { name: "DVB English", feedUrl: "https://english.dvb.no/feed", category: "Myanmar" },
  // Malaysia
  { name: "Malaysiakini", feedUrl: "https://www.malaysiakini.com/rss/en/news.rss", category: "Malaysia" },
  { name: "Malay Mail", feedUrl: "https://www.malaymail.com/feed/rss/malaysia", category: "Malaysia" },
  // Social Studies (history, civics, culture)
  { name: "Smithsonian Magazine — History", feedUrl: "https://www.smithsonianmag.com/rss/history/", category: "Social Studies" },
  // Discovery (general-audience science & exploration)
  { name: "Discover Magazine", feedUrl: "https://www.discovermagazine.com/rss/all", category: "Discovery" },
  // STEM
  { name: "NASA Breaking News", feedUrl: "http://www.nasa.gov/rss/breaking_news.rss", category: "STEM" },
  { name: "ScienceDaily — All", feedUrl: "https://www.sciencedaily.com/rss/all.xml", category: "STEM" },
  { name: "Science News Explores", feedUrl: "https://www.snexplores.org/feed", category: "STEM" },
  // GED preparation, study skills, literacy, and adult education reporting.
  { name: "Essential Education — GED & HiSET Student Blog", feedUrl: "https://blog.essentialed.com/students/rss.xml", category: "GED" },
  { name: "ProLiteracy — Adult Learning", feedUrl: "https://www.proliteracy.org/news/feed/", category: "GED" },
  { name: "The Hechinger Report — Adult Learning", feedUrl: "https://hechingerreport.org/tags/adult-learning/feed/", category: "GED" },
  { name: "The Hechinger Report — Adult Education", feedUrl: "https://hechingerreport.org/tags/adult-education/feed/", category: "GED" },
];

// Articles older than this are pruned on refresh so the table doesn't grow
// forever — mirrors the ephemeral-cleanup pattern already used for social
// posts / chat photos in server.ts.
const RETENTION_DAYS = 30;
// GED study guides and adult-learning resources remain useful beyond the
// daily news cycle. Keep a bounded year of material in this category.
const GED_RETENTION_DAYS = 365;
export function registerNewsRoutes(deps: Deps) {
  const { app, prisma, authMiddleware, requirePermission, createAuditLog, logger } = deps;
  const { refreshSource, refresh, read } = newsImporter(prisma, logger);

  const user = (req: express.Request) => (req as any).user as JwtPayload;
  const ipOf = (req: express.Request) => (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.ip || null;
  const uaOf = (req: express.Request) => (req.headers["user-agent"] as string) || null;
  const degrade = (err: any, res: express.Response, empty: any) => {
    if (err?.code === "P2021" || err?.code === "P2022") { res.json(empty); return true; }
    return false;
  };

  async function pruneOldArticles(): Promise<void> {
    const now = Date.now();
    const cutoff = new Date(now - RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const gedCutoff = new Date(now - GED_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const olderThan = (date: Date) => ({
      OR: [{ publishedAt: { lt: date } }, { publishedAt: null, fetchedAt: { lt: date } }],
    });
    await prisma.newsArticle.deleteMany({
      where: {
        OR: [
          { source: { category: { equals: "GED", mode: "insensitive" } }, ...olderThan(gedCutoff) },
          {
            source: { OR: [{ category: null }, { category: { not: "GED", mode: "insensitive" } }] },
            ...olderThan(cutoff),
          },
        ],
      },
    });
  }

  async function ensureDefaultSources(): Promise<void> {
    try {
      const existing = await prisma.newsSource.findMany({ select: { feedUrl: true } });
      const have = new Set(existing.map((s: any) => s.feedUrl));
      const missing = DEFAULT_SOURCES.filter((s) => !have.has(s.feedUrl));
      if (!missing.length) return;
      for (const s of missing) {
        await prisma.newsSource.create({ data: s }).catch(() => {});
      }
      logger.info(`Seeded ${missing.length} new default news source(s).`);
    } catch (err: any) {
      if (err?.code === "P2021" || err?.code === "P2022") return; // migration not applied yet
      logger.error("Failed to seed default news sources:", err.message);
    }
  }

  const seeded = ensureDefaultSources();
  let running: ReturnType<typeof refreshEnabled> | undefined;
  async function refreshEnabled() {
    await seeded;
    const sources = await prisma.newsSource.findMany({ where: { enabled: true } });
    const result = await refresh(sources);
    await pruneOldArticles();
    logger.info(`News refresh saved ${result.count} stories from ${result.sources - result.failed} of ${result.sources} feeds.`);
    return result;
  }

  function refreshAllSources() {
    running ??= refreshEnabled().finally(() => { running = undefined; });
    return running;
  }

  // ── reader-facing endpoints (any authenticated role) ──────────────────────
  app.get("/api/news", authMiddleware, async (req, res) => {
    const field = (key: string) => typeof req.query[key] === "string" ? req.query[key].trim().slice(0, 200) : "";
    const category = field("category");
    const sourceId = field("sourceId");
    const q = field("q");
    const page = Math.max(1, Math.min(10000, Math.floor(Number(field("page"))) || 1));
    const take = 24;
    const skip = (page - 1) * take;
    try {
      const where: any = {
        ...(sourceId ? { sourceId } : {}),
        ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { summary: { contains: q, mode: "insensitive" } }] } : {}),
        // Case-insensitive: category is admin-entered free text (no enum),
        // so "World" and "world" would otherwise be treated as different
        // categories and silently split a source's articles out of the
        // filter the user actually meant.
        source: { enabled: true, ...(category ? { category: { equals: category, mode: "insensitive" } } : {}) },
      };
      const [items, total] = await Promise.all([
        prisma.newsArticle.findMany({
          where,
          select: {
            id: true, title: true, summary: true, link: true, imageUrl: true, author: true,
            publishedAt: true, fetchedAt: true,
            source: { select: { id: true, name: true, category: true } },
          },
          orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { fetchedAt: "desc" }, { id: "desc" }], take, skip,
        }),
        prisma.newsArticle.count({ where }),
      ]);
      const available = await prisma.newsArticle.findMany({
        where: { id: { in: items.map((item: { id: string }) => item.id) }, content: { not: null } },
        select: { id: true },
      });
      const full = new Set(available.map((row: { id: string }) => row.id));
      const slim = items.map((item: { id: string; link: string }) => {
        const url = publicUrl(item.link);
        return { ...item, hasFullContent: full.has(item.id), feedOnly: !url || feedOnly(new URL(url)) };
      });
      res.json({ items: slim, total, page, pageSize: take });
    } catch (err: any) {
      if (degrade(err, res, { items: [], total: 0, page: 1, pageSize: take })) return;
      logger.error("Error fetching news:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/news/categories", authMiddleware, async (_req, res) => {
    try {
      const sources = await prisma.newsSource.findMany({ where: { enabled: true }, select: { category: true } });
      // Dedupe case-insensitively (keeping the first-seen casing) so "World"
      // and "world" don't show up as two separate filter options even though
      // the article filter itself now treats them as the same category.
      const seen = new Set<string>();
      const cats: string[] = [];
      for (const s of sources as any[]) {
        if (!s.category) continue;
        const key = s.category.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        cats.push(s.category);
      }
      res.json(cats.sort((a, b) => a.localeCompare(b)));
    } catch (err: any) {
      if (degrade(err, res, [])) return;
      logger.error("Error fetching news categories:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/news/:id", authMiddleware, async (req, res) => {
    try {
      // Match the list endpoint's `source: { enabled: true }` filter -- without
      // it, an article whose source an admin has since disabled/removed from
      // rotation stayed reachable by direct ID (e.g. via a homework link that
      // pointed at it before the source was disabled), even though it no
      // longer shows up in the feed at all.
      const article = await prisma.newsArticle.findFirst({
        where: { id: req.params.id, source: { enabled: true } },
        include: { source: { select: { id: true, name: true, category: true } } },
      });
      if (!article) { res.status(404).json({ error: "Not found" }); return; }
      const link = publicUrl(article.link);
      if (!link) { res.status(404).json({ error: "Invalid article address" }); return; }
      if (article.content) {
        if (!article.imageUrl) void read(article);
        res.json({ ...article, link });
        return;
      }
      const details = await read(article);
      res.json({ ...article, ...details, link });
    } catch (err) {
      logger.error("Error fetching article:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // ── admin-only source management ──────────────────────────────────────────
  app.get("/api/news-sources", authMiddleware, requirePermission("manage_settings"), async (_req, res) => {
    try {
      const sources = await prisma.newsSource.findMany({
        include: { _count: { select: { articles: true } } },
        orderBy: { name: "asc" },
      });
      const totals = await prisma.newsArticle.groupBy({
        by: ["sourceId"], where: { content: { not: null } }, _count: { _all: true },
      });
      const readable = new Map(totals.map((row: { sourceId: string; _count: { _all: number } }) => [row.sourceId, row._count._all]));
      res.json(sources.map((source: { id: string }) => ({ ...source, fullArticles: readable.get(source.id) ?? 0 })));
    } catch (err: any) {
      if (degrade(err, res, [])) return;
      logger.error("Error fetching news sources:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.post("/api/news-sources", authMiddleware, requirePermission("manage_settings"), async (req, res) => {
    const jwtUser = user(req);
    const { name, feedUrl, category } = req.body || {};
    if (typeof name !== "string" || !name.trim() || !publicUrl(feedUrl)) {
      res.status(400).json({ error: "Enter a source name and a public HTTP or HTTPS feed URL." });
      return;
    }
    try {
      const source = await prisma.newsSource.create({
        data: {
          name: String(name).trim(),
          feedUrl: String(feedUrl).trim(),
          category: category ? String(category).trim() || null : null,
          createdById: jwtUser.userId,
        },
      });
      await createAuditLog(jwtUser.userId, jwtUser.email, "CREATE", "NEWS_SOURCE", source.id,
        `News source '${name}' added.`, ipOf(req), uaOf(req), "SUCCESS");
      const result = await refreshSource(source);
      res.status(201).json({ ...source, refresh: result });
    } catch (err: any) {
      if (err?.code === "P2002") { res.status(400).json({ error: "That feed URL is already added" }); return; }
      logger.error("Error creating news source:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.put("/api/news-sources/:id", authMiddleware, requirePermission("manage_settings"), async (req, res) => {
    const jwtUser = user(req);
    const { name, feedUrl, category, enabled } = req.body || {};
    if ((name !== undefined && (typeof name !== "string" || !name.trim())) ||
        (feedUrl !== undefined && !publicUrl(feedUrl)) || (enabled !== undefined && typeof enabled !== "boolean")) {
      res.status(400).json({ error: "Invalid source name, public feed URL or status." });
      return;
    }
    try {
      const source = await prisma.newsSource.update({
        where: { id: req.params.id },
        data: {
          ...(name !== undefined ? { name: String(name).trim() } : {}),
          ...(feedUrl !== undefined ? { feedUrl: String(feedUrl).trim() } : {}),
          ...(category !== undefined ? { category: category ? String(category).trim() || null : null } : {}),
          ...(enabled !== undefined ? { enabled: !!enabled } : {}),
        },
      });
      await createAuditLog(jwtUser.userId, jwtUser.email, "UPDATE", "NEWS_SOURCE", source.id,
        `News source '${source.name}' updated.`, ipOf(req), uaOf(req), "SUCCESS");
      res.json(source);
    } catch (err: any) {
      if (err?.code === "P2025") { res.status(404).json({ error: "Not found" }); return; }
      if (err?.code === "P2002") { res.status(400).json({ error: "That feed URL is already added" }); return; }
      logger.error("Error updating news source:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.delete("/api/news-sources/:id", authMiddleware, requirePermission("manage_settings"), async (req, res) => {
    const jwtUser = user(req);
    try {
      const source = await prisma.newsSource.delete({ where: { id: req.params.id } });
      await createAuditLog(jwtUser.userId, jwtUser.email, "DELETE", "NEWS_SOURCE", req.params.id,
        `News source '${source.name}' removed.`, ipOf(req), uaOf(req), "SUCCESS");
      res.json({ ok: true });
    } catch (err: any) {
      if (err?.code === "P2025") { res.status(404).json({ error: "Not found" }); return; }
      logger.error("Error deleting news source:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.post("/api/news-sources/:id/refresh", authMiddleware, requirePermission("manage_settings"), async (req, res) => {
    try {
      const source = await prisma.newsSource.findUnique({ where: { id: req.params.id } });
      if (!source) { res.status(404).json({ error: "Not found" }); return; }
      if (!source.enabled) { res.status(409).json({ error: "Turn on this source before refreshing it." }); return; }
      const result = await refreshSource(source);
      res.json(result);
    } catch (err) {
      logger.error("Error refreshing news source:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.post("/api/news/refresh", authMiddleware, requirePermission("manage_settings"), async (req, res) => {
    const jwtUser = user(req);
    try {
      const result = await refreshAllSources();
      await createAuditLog(jwtUser.userId, jwtUser.email, "REFRESH", "NEWS", null,
        "Manually triggered a full news refresh.", ipOf(req), uaOf(req), "SUCCESS");
      res.json({ ...result, ok: result.failed === 0 });
    } catch (err) {
      logger.error("Error refreshing news:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  return { refreshAllSources };
}
