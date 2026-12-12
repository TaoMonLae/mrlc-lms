import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  BookOpenText,
  ClipboardList,
  LayoutGrid,
  List,
  Loader2,
  Newspaper,
  RefreshCw,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { Link, useNavigate, useLocation, useSearchParams } from "react-router";
import AnimatedContent from "@/components/AnimatedContent";
import { apiGet, apiSend } from "@/src/lib/api";
import { usePermissions } from "@/src/lib/permissions";
import { homeworkPrefillFor } from "@/src/lib/newsHomeworkPrefill";
import { NewsImage, newsDate, headlineClass } from "./NewsPresentation";
import { toast } from "sonner";
import "./news.css";

interface NewsArticle {
  id: string;
  title: string;
  summary: string | null;
  link: string;
  imageUrl: string | null;
  author: string | null;
  publishedAt: string | null;
  fetchedAt: string;
  hasFullContent: boolean;
  feedOnly?: boolean;
  source: { id: string; name: string; category: string | null };
}

export default function NewsFeed() {
  const { isAdmin, isTeacher } = usePermissions();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);
  const category =
    params.get("category") ||
    (location.state as { fromCategory?: string })?.fromCategory ||
    "ALL";
  const query = params.get("q") || "";
  const listView = params.get("view") === "list";
  const [search, setSearch] = useState(query);
  const topics = useRef<HTMLElement>(null);
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failedPage, setFailedPage] = useState(1);
  const [categoriesError, setCategoriesError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const requestSeqRef = useRef(0);
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(
    async (nextPage = 1) => {
      const seq = ++requestSeqRef.current;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      setLoading(true);
      setError(null);
      try {
        const request = new URLSearchParams({ page: String(nextPage) });
        if (category !== "ALL") request.set("category", category);
        if (query) request.set("q", query);
        const res = await apiGet<{ items: NewsArticle[]; total: number }>(
          `/api/news?${request}`, { signal: controller.signal },
        );
        if (seq !== requestSeqRef.current) return;
        setArticles((prev) =>
          nextPage === 1
            ? res.items
            : [
                ...prev,
                ...res.items.filter(
                  (item) => !prev.some((old) => old.id === item.id),
                ),
              ],
        );
        setTotal(res.total);
        setPage(nextPage);
      } catch {
        if (seq === requestSeqRef.current) {
          setFailedPage(nextPage);
          setError(
            "The news desk could not load these stories. Please try again.",
          );
        }
      } finally {
        if (seq === requestSeqRef.current) setLoading(false);
      }
    },
    [category, query],
  );

  const latestLoad = useRef(load);
  useEffect(() => { latestLoad.current = load; }, [load]);

  const loadCategories = useCallback(async () => {
    setCategoriesError(false);
    try {
      setCategories(await apiGet<string[]>("/api/news/categories"));
    } catch {
      setCategoriesError(true);
    }
  }, []);
  useEffect(() => { void loadCategories(); }, [loadCategories]);
  useEffect(() => {
    setArticles([]);
    setTotal(0);
    setPage(1);
    void load();
    return () => {
      requestSeqRef.current += 1;
      pending.current?.abort();
    };
  }, [load]);
  useEffect(() => {
    setSearch(query);
  }, [query]);

  useEffect(() => {
    const nav = topics.current;
    const selected = nav?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (nav && selected && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft += selected.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - selected.offsetWidth) / 2;
    }
  }, [categories, category]);

  const updateFilters = (changes: Record<string, string>) => {
    // Apply onto the latest params, including a change that has not re-rendered
    // yet. Two quick updates otherwise share one snapshot and the second drops
    // the first (search, then compact list).
    const next = new URLSearchParams(paramsRef.current);
    next.set("category", next.get("category") || category);
    Object.entries(changes).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    paramsRef.current = next;
    setParams(next, { replace: true });
  };
  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (search.trim() === query) void load();
    else updateFilters({ q: search.trim() });
  };
  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const result = await apiSend<{ failed: number; sources: number; count: number }>("/api/news/refresh", "POST");
      if (!result.sources) toast.info("Turn on a source to import stories.");
      else if (result.failed) toast.warning(`${result.failed} of ${result.sources} feeds failed. Check Manage sources for details.`);
      else toast.success(`${result.count} stories refreshed from ${result.sources} feeds`);
      await Promise.all([latestLoad.current(), loadCategories()]);
    } catch (err: any) {
      toast.error(err.message || "Refresh failed");
    } finally {
      setRefreshing(false);
    }
  };
  const returnTo = `/news${params.toString() ? `?${params}` : ""}`;
  const storyLink = (article: NewsArticle) => ({
    to: `/news/${article.id}`,
    state: { fromCategory: category, returnTo },
  });
  const showFrontPage = !query && !listView;
  const lead = showFrontPage ? articles[0] : null;
  const briefs = showFrontPage ? articles.slice(1, 4) : [];
  const archive = showFrontPage ? articles.slice(4) : articles;
  const assign = (article: NewsArticle) =>
    navigate("/teacher/homework", {
      state: { prefill: homeworkPrefillFor(article) },
    });
  const meta = (article: NewsArticle) => (
    <div className="news-story-meta">
      <span>{article.source.name}</span>
      <time dateTime={article.publishedAt || article.fetchedAt}>
        {newsDate(article.publishedAt || article.fetchedAt)}
      </time>
    </div>
  );
  const footer = (article: NewsArticle) => (
    <div className="news-story-footer">
      <Link {...storyLink(article)} aria-label={`Read ${article.title}`} className="news-read-link">
        <BookOpenText size={15} aria-hidden="true" />
        {article.hasFullContent ? "Read in Newsroom" : article.feedOnly ? "Read summary" : "Open story"}
      </Link>
      {(isAdmin || isTeacher) && (
        <button
          type="button"
          onClick={() => assign(article)}
          aria-label={`Assign ${article.title} as homework`}
          title="Assign as homework"
        >
          <ClipboardList size={15} />
          <span>Assign</span>
        </button>
      )}
    </div>
  );

  return (
    <div className="news-page">
      <header className="news-masthead">
        <div className="news-masthead-main">
          <h1>Newsroom</h1>
          {isAdmin && (
            <div className="news-admin-actions">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
              >
                <RefreshCw
                  size={14}
                  className={refreshing ? "animate-spin" : ""}
                />
                {refreshing ? "Refreshing…" : "Refresh news"}
              </button>
              <Link to="/settings/news-sources">
                <Settings2 size={14} />
                Manage sources
              </Link>
            </div>
          )}
        </div>
      </header>
      <nav ref={topics} className="news-topics" aria-label="News topics">
        {Array.from(new Set(["ALL", ...categories, category])).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={category === item}
            onClick={() => updateFilters({ category: item })}
          >
            {item === "ALL" ? "All stories" : item}
          </button>
        ))}
      </nav>
      {categoriesError && (
        <div className="news-topics-error" role="alert">
          <p>Topics could not be loaded. You can still browse or search stories.</p>
          <button className="news-action" onClick={loadCategories}>Retry topics</button>
        </div>
      )}
      <div className="news-search-bar">
        <form onSubmit={handleSearch} role="search">
          <Search size={18} aria-hidden="true" />
          <input
            aria-label="Search news articles"
            placeholder="Search news articles…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button className="news-search-submit" type="submit">
            Search
          </button>
        </form>
        <div
          className="news-view-switch"
          role="group"
          aria-label="Article layout"
        >
          <button
            type="button"
            aria-label="Editorial grid"
            aria-pressed={!listView}
            onClick={() => updateFilters({ view: "" })}
          >
            <LayoutGrid size={17} />
          </button>
          <button
            type="button"
            aria-label="Compact list"
            aria-pressed={listView}
            onClick={() => updateFilters({ view: "list" })}
          >
            <List size={18} />
          </button>
        </div>
      </div>
      {query && (
        <div className="news-query">
          <span>
            Search results for <strong>“{query}”</strong>{category !== "ALL" && ` in ${category}`}
          </span>
          <button type="button" onClick={() => updateFilters({ q: "" })}>
            Clear search
            <X size={14} />
          </button>
        </div>
      )}
      <div aria-busy={loading}>
        {loading && !articles.length && (
          <div className="news-state" role="status">
            <Loader2 className="animate-spin" size={25} />
            <h2>Opening the news desk</h2>
            <p>Gathering stories from your school’s sources.</p>
          </div>
        )}
        {error && !articles.length && (
          <div className="news-state" role="alert">
            <Newspaper size={28} />
            <h2>Let’s try that again.</h2>
            <p>{error}</p>
            <button
              type="button"
              className="news-action"
              onClick={() => load(failedPage)}
              disabled={loading}
            >
              Retry loading
            </button>
          </div>
        )}
        {!loading && !error && !articles.length && (
          <div className="news-state">
            <Search size={28} />
            <h2>
              {query || category !== "ALL"
                ? "No stories in this edition."
                : "The first edition is on its way."}
            </h2>
            <p>
              {query || category !== "ALL"
                ? "Try another topic or a broader search."
                : "Articles will appear here when your school’s sources refresh."}
            </p>
            {query || category !== "ALL" ? (
              <button
                className="news-action"
                onClick={() => updateFilters({ q: "", category: "ALL" })}
              >
                Browse all stories
              </button>
            ) : isAdmin ? (
              <Link className="news-action" to="/settings/news-sources">
                Manage news sources
                <ArrowUpRight size={16} />
              </Link>
            ) : null}
          </div>
        )}
        {lead && (
          <AnimatedContent
            key={`${category}-front`}
            className={briefs.length ? "news-front" : "news-front news-single"}
            distance={14}
            duration={0.45}
            threshold={0}
            container="main"
          >
            <article className="news-lead">
              <div className="news-section-label">
                <span>In focus</span>
                <span>{category === "ALL" ? "Latest edition" : category}</span>
              </div>
              <Link {...storyLink(lead)} className="news-story-link">
                <NewsImage
                  key={lead.imageUrl}
                  src={lead.imageUrl}
                  priority
                />
                {meta(lead)}
                <h2 className={headlineClass(lead.title)}>{lead.title}</h2>
              </Link>
              {lead.summary && (
                <p className="news-lead-summary">{lead.summary}</p>
              )}
              {footer(lead)}
            </article>
            {briefs.length > 0 && <aside className="news-briefing" aria-label="More headlines">
              <div className="news-section-label">
                <span>The briefing</span>
                <ArrowDown size={14} />
              </div>
              {briefs.map(article => (
                <article className="news-brief" key={article.id}>
                  {meta(article)}
                  <Link {...storyLink(article)}>
                    <NewsImage key={article.imageUrl} src={article.imageUrl} />
                    <h2 className={headlineClass(article.title)}>{article.title}</h2>
                  </Link>
                  {footer(article)}
                </article>
              ))}
              <div className="news-reading-note">
                <BookOpenText size={21} />
                <h3>Make room for a new perspective.</h3>
                <p>
                  Open a story, select an unfamiliar word, and use Define to
                  explore its meaning.
                </p>
                <Link to="/dictionary">
                  Explore the dictionary
                  <ArrowUpRight size={15} />
                </Link>
              </div>
            </aside>}
          </AnimatedContent>
        )}
        {archive.length > 0 && (
          <section
            className="news-archive"
            aria-labelledby="news-archive-title"
          >
            <div className="news-archive-heading">
              <div>
                <h2 id="news-archive-title">
                  {query
                    ? "Stories matching your search"
                    : category === "ALL"
                      ? "Across the headlines"
                      : `${category} stories`}
                </h2>
              </div>
              <span role="status">
                {articles.length} of {total} stories
              </span>
            </div>
            <div className={`news-stories ${listView ? "is-list" : ""}`}>
              {archive.map((article) => (
                <article className="news-story" key={article.id}>
                  <Link {...storyLink(article)} className="news-story-link">
                    <NewsImage
                      key={article.imageUrl}
                      src={article.imageUrl}
                    />
                    <div className="news-story-copy">
                      {meta(article)}
                      <h3 className={headlineClass(article.title)}>{article.title}</h3>
                      {article.summary && <p>{article.summary}</p>}
                    </div>
                  </Link>
                  {footer(article)}
                </article>
              ))}
            </div>
          </section>
        )}
        {error && articles.length > 0 && (
          <div className="news-load-error" role="alert">
            <p>{failedPage === 1 ? "Could not refresh these stories." : "More stories could not be loaded."} Your current stories are still here.</p>
            <button className="news-action" onClick={() => load(failedPage)} disabled={loading}>
              Retry loading stories
            </button>
          </div>
        )}
        {!error && articles.length < total && (
          <div className="news-load-more">
            <span>
              {articles.length} stories on your desk · {total} available
            </span>
            <button
              type="button"
              className="news-action"
              onClick={() => load(page + 1)}
              disabled={loading}
            >
              {loading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <ArrowDown size={16} />
              )}
              {loading ? "Loading stories…" : "Load more stories"}
            </button>
          </div>
        )}
      </div>
      <footer className="news-colophon">
        <strong>MRLC Newsroom</strong>
        <p>
          Stories and images belong to their publishers. If only a summary is available, open the original source to continue reading.
        </p>
      </footer>
    </div>
  );
}
