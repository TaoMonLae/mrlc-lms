import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { File, FileImage, FileText, FileVideo, Link2, Plus, Search } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiGet } from '@/src/lib/api';
import { libraryFormats, libraryAudiences } from '@/shared/libraryResources';
import {
  LoadingError,
  ResourceControls,
  resourceMeta,
  selectClass,
  useLibraryAccess,
  type Resource,
} from './ResourceControls';

const icons = { PDF: FileText, DOCUMENT: FileText, IMAGE: FileImage, VIDEO: FileVideo, LINK: Link2, OTHER: File };
type Page = { items: Resource[]; nextCursor: string | null };

export default function LibraryList() {
  const { canAdd, isStudent } = useLibraryAccess();
  const [initial, setParams] = useSearchParams();
  const [params, setFilters] = useState(initial);
  const [rows, setRows] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState<string | null>(null);
  const [request, setRequest] = useState({ cursor: '', version: 0 });
  const [error, setError] = useState('');
  const query = params.get('q') || '';
  const type = params.get('type') || '';
  const visibility = params.get('visibility') || '';
  const mine = canAdd && params.get('mine') === '1';
  const filtered = !!(query || type || visibility || mine);
  const update = (key?: string, value?: string) => {
    const next = new URLSearchParams(key ? params : undefined);
    if (key) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setRequest({ cursor: '', version: 0 });
    setFilters(next);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  useEffect(() => {
    const controller = new AbortController();
    const { cursor } = request;
    const search = new URLSearchParams({ paginated: '1' });
    if (query.trim()) search.set('q', query.trim());
    if (type) search.set('type', type);
    if (visibility) search.set('visibility', visibility);
    if (mine) search.set('mine', '1');
    if (cursor) search.set('cursor', cursor);
    setLoading(true);
    setError('');
    if (!cursor) {
      setRows([]);
      setMore(null);
    }
    const timer = setTimeout(
      async () => {
        try {
          const data = await apiGet<Page | Resource[]>('/api/library?' + search, {
            signal: controller.signal,
            timeoutMs: 15000,
          });
          if (controller.signal.aborted) return;
          const items = Array.isArray(data) ? data : data.items;
          if (!Array.isArray(items)) throw new Error('Missing resources');
          setRows((old) => (cursor ? [...old, ...items] : items));
          setMore(Array.isArray(data) ? null : data.nextCursor);
        } catch {
          if (!controller.signal.aborted)
            setError(
              cursor ? 'Could not load more resources.' : 'Could not load the library. Check your connection.',
            );
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      },
      query && !cursor ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, type, visibility, mine, request]);
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Library</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {canAdd
              ? 'Share teaching materials with classes and colleagues.'
              : 'Find resources shared with you by the school.'}
          </p>
        </div>
        {canAdd && (
          <Link to="/library/new" className={buttonVariants()}>
            <Plus />
            Add resource
          </Link>
        )}
      </header>
      <section className="rounded-lg border border-border bg-card" aria-label="Library resources">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <div className="relative w-full md:w-auto md:min-w-56 md:flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
            />
            <Input
              type="search"
              maxLength={150}
              value={query}
              onChange={(e) => update('q', e.target.value)}
              aria-label="Search resources"
              placeholder="Search resources"
              className="pl-9"
            />
          </div>
          <select
            className={selectClass + ' flex-auto sm:flex-none'}
            value={type}
            aria-label="Format"
            onChange={(e) => update('type', e.target.value)}
          >
            <option value="">All formats</option>
            {Object.entries(libraryFormats).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          {canAdd && (
            <>
              <select
                className={selectClass + ' flex-auto sm:flex-none'}
                value={visibility}
                aria-label="Audience"
                onChange={(e) => update('visibility', e.target.value)}
              >
                <option value="">All audiences</option>
                {Object.entries(libraryAudiences).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={mine}
                  onChange={(e) => update('mine', e.target.checked ? '1' : '')}
                />
                My uploads
              </label>
            </>
          )}
        </div>
        {filtered && (
          <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-1 text-sm">
            <span role="status">
              {loading
                ? 'Searching…'
                : error
                  ? 'Search results'
                  : rows.length + (more ? '+' : '') + (rows.length === 1 ? ' result' : ' results')}
            </span>
            <Button variant="ghost" onClick={() => update()}>
              Clear filters
            </Button>
          </div>
        )}
        {rows.length > 0 && (
          <ul className="divide-y divide-border">
            {rows.map((r) => {
              const Icon = icons[r.type] || File;
              return (
                <li
                  key={r.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-5"
                >
                  <Icon
                    aria-hidden
                    className="row-span-2 hidden size-6 self-center text-muted-foreground sm:block"
                  />
                  <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                    <h2 className="font-semibold leading-relaxed">
                      <Link className="text-primary hover:underline" to={'/library/' + encodeURIComponent(r.id)}>
                        {r.title}
                      </Link>
                    </h2>
                    {r.description && <p className="line-clamp-2 text-sm leading-relaxed">{r.description}</p>}
                  </div>
                  <div className="sm:row-span-2 sm:self-center">
                    <ResourceControls
                      resource={r}
                      onDeleted={() => setRows((prev) => prev.filter((item) => item.id !== r.id))}
                    />
                  </div>
                  <p className="col-span-full text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere] sm:col-span-1">
                    {resourceMeta(r)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        {error ? (
          <LoadingError message={error} retry={() => setRequest((s) => ({ ...s, version: s.version + 1 }))} />
        ) : loading ? (
          <p className="p-6 text-sm text-muted-foreground" role="status">
            Loading resources…
          </p>
        ) : rows.length === 0 && !more ? (
          <div className="space-y-1 px-5 py-10 text-center">
            <h2 className="font-semibold">{filtered ? 'No matching resources' : 'No resources yet'}</h2>
            <p className="text-sm text-muted-foreground">
              {filtered
                ? 'Try another search or clear the filters.'
                : canAdd
                  ? 'Add a file or link to start sharing.'
                  : 'Materials shared with you will appear here.'}
            </p>
          </div>
        ) : (
          more && (
            <div className="border-t border-border p-4 text-center">
              <Button
                variant="outline"
                onClick={() => setRequest((s) => ({ cursor: more, version: s.version + 1 }))}
              >
                Load more
              </Button>
            </div>
          )
        )}
      </section>
      {isStudent && (
        <p className="text-sm text-muted-foreground">
          These materials are for private study only. Do not share them with others or post them online.
        </p>
      )}
    </div>
  );
}
