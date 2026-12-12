import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Search, BookOpen, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/src/components/ui/loading-skeleton';
import { ApiError, apiGet, apiSend } from '@/src/lib/api';
import { toast } from 'sonner';

interface GutenbergResult {
  gutenbergId: number;
  title: string;
  author: string | null;
  languages: string[];
  category: string;
  coverUrl: string | null;
}
interface SearchResponse {
  count: number;
  hasNext: boolean;
  results: GutenbergResult[];
}
type Results = SearchResponse & { query: string; page: number };
type ImportStatus = { state: 'adding' | 'added' | 'error'; message?: string; id?: string };

function Cover({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-muted text-muted-foreground">
      {url && !failed ? (
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <BookOpen aria-hidden className="size-5" />
      )}
    </div>
  );
}

export default function GutenbergImport() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<Results>();
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [visibility, setVisibility] = useState('ALL');
  const [downloadAllowed, setDownloadAllowed] = useState(true);
  const [imports, setImports] = useState<Record<number, ImportStatus>>({});
  const current = useRef<AbortController>(null);

  useEffect(() => () => current.current?.abort(), []);

  function editQuery(value: string) {
    current.current?.abort();
    setQuery(value);
    setSearching(false);
    setError('');
    setResult(undefined);
  }

  async function search(previous?: Results) {
    const term = previous?.query || query.trim();
    if (!term) return;
    current.current?.abort();
    const request = new AbortController();
    current.current = request;
    const page = previous ? previous.page + 1 : 1;
    setSearching(true);
    setError('');
    setResult(previous);
    try {
      const params = new URLSearchParams({ q: term, page: String(page) });
      const data = await apiGet<SearchResponse>('/api/admin/gutenberg/search?' + params, {
        signal: request.signal,
        timeoutMs: 18000,
      });
      if (request.signal.aborted) return;
      const unique = new Map(
        [...(previous?.results || []), ...data.results].map((book) => [book.gutenbergId, book]),
      );
      setResult({ ...data, query: term, page, results: Array.from(unique.values()) });
    } catch (reason) {
      if (!request.signal.aborted)
        setError(reason instanceof Error ? reason.message : 'Could not search the catalog.');
    } finally {
      if (!request.signal.aborted) setSearching(false);
    }
  }

  async function importBook(book: GutenbergResult) {
    const gutenbergId = book.gutenbergId;
    const update = (status: ImportStatus) => setImports((prev) => ({ ...prev, [gutenbergId]: status }));
    update({ state: 'adding' });
    try {
      const created = await apiSend<{ id: string }>('/api/admin/gutenberg/import', 'POST', {
        gutenbergId,
        visibility,
        downloadAllowed,
      });
      update({ state: 'added', id: created.id });
      toast.success('Book added to the E-Library.');
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'ALREADY_IMPORTED') update({ state: 'added' });
      else
        update({
          state: 'error',
          message: reason instanceof Error ? reason.message : 'Could not import this book.',
        });
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10 text-sm">
      <header>
        <Link
          to="/elibrary"
          className="mb-2 inline-flex min-h-10 items-center gap-2 font-medium text-primary hover:underline focus-visible:outline-ring"
        >
          <ArrowLeft className="size-4" aria-hidden /> E-Library
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Import from Project Gutenberg</h1>
        <p className="mt-1 text-muted-foreground">
          Find an EPUB by title or author and choose who can read it in the E-Library.
        </p>
      </header>
      <section className="rounded-lg border border-border bg-card" aria-label="Gutenberg search">
        <form
          className="flex gap-2 p-4 sm:p-5"
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
        >
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              maxLength={120}
              aria-label="Title or author"
              value={query}
              onChange={(event) => editQuery(event.target.value)}
              placeholder="Title or author"
              className="pl-9"
            />
          </div>
          <Button type="submit" disabled={searching || !query.trim()}>
            Search
          </Button>
        </form>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border px-4 py-3 sm:px-5">
          <label className="flex flex-wrap items-center gap-2 font-medium">
            Visible to
            <select
              className="h-10 rounded-sm border border-input bg-card px-3 font-normal focus-visible:outline-ring"
              value={visibility}
              onChange={(event) => setVisibility(event.target.value)}
            >
              <option value="ALL">Everyone</option>
              <option value="STUDENTS">Students only</option>
              <option value="TEACHERS_ONLY">Teachers only</option>
            </select>
          </label>
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2">
            <input
              className="size-4 accent-primary"
              type="checkbox"
              checked={downloadAllowed}
              onChange={(event) => setDownloadAllowed(event.target.checked)}
            />
            Allow downloads
          </label>
        </div>
      </section>
      {searching && !result && (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-20 motion-reduce:animate-none" />
          ))}
        </div>
      )}
      {result && (
        <section className="space-y-3 [overflow-wrap:anywhere]">
          <p role="status" className="text-muted-foreground">
            {result.results.length
              ? `Showing ${result.results.length} of ${result.count.toLocaleString()} matches for “${result.query}”`
              : result.hasNext
                ? 'No importable editions on this page. Load more results.'
                : `No EPUBs found for “${result.query}”. Try a different title or author.`}
          </p>
          {result.results.length > 0 && (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {result.results.map((book) => {
                const status = imports[book.gutenbergId];
                return (
                  <li
                    key={book.gutenbergId}
                    className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:px-5"
                  >
                    <Cover url={book.coverUrl} />
                    <div>
                      <h2 className="font-semibold">{book.title}</h2>
                      {book.author && <p className="text-muted-foreground">{book.author}</p>}
                      <p className="mt-1 text-muted-foreground">
                        {[book.category, ...book.languages.map((language) => language.toUpperCase())].join(' · ')}
                      </p>
                      {status?.state === 'error' && (
                        <p role="alert" className="mt-2 text-destructive">
                          {status.message}
                        </p>
                      )}
                    </div>
                    <div className="col-start-2 sm:col-start-3">
                      {status?.state === 'added' ? (
                        <Link
                          className="inline-flex min-h-10 items-center gap-2 font-medium text-primary hover:underline focus-visible:outline-ring"
                          to={status.id ? '/elibrary/' + status.id + '/read' : '/elibrary'}
                        >
                          <CheckCircle2 aria-hidden className="size-4" /> {status.id ? 'Read book' : 'In library'}
                        </Link>
                      ) : (
                        <Button
                          variant="outline"
                          disabled={status?.state === 'adding'}
                          onClick={() => importBook(book)}
                        >
                          {status?.state === 'adding' ? 'Importing…' : 'Import'}
                          <span className="sr-only"> {book.title}</span>
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      {error ? (
        <div role="alert" className="space-y-3">
          <p className="text-destructive">{error}</p>
          <Button variant="outline" onClick={() => search(result)}>
            Retry
          </Button>
        </div>
      ) : (
        result?.hasNext && (
          <div className="flex justify-center">
            <Button variant="outline" disabled={searching} onClick={() => search(result)}>
              {searching ? 'Loading more…' : 'Load more'}
            </Button>
          </div>
        )
      )}
    </div>
  );
}
