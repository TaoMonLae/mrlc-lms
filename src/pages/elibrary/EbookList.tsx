import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowUpDown,
  BarChart3,
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  LibraryBig,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiSend, downloadAuthenticatedFile } from '../../lib/api';
import { useRequest } from '../../hooks/useRequest';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { ebookHomeworkPrefill } from '../../lib/ebookHomeworkPrefill';
import { useUser } from '../../lib/permissions';
import { roleHasPermission } from '@/shared/permissions';
import { ebookMatchesSearch } from '../../../lib/ebookSearch';

export interface Ebook {
  id: string;
  title: string;
  author?: string | null;
  description?: string | null;
  category?: string | null;
  seriesName?: string | null;
  seriesNumber?: number | null;
  language?: string | null;
  coverUrl?: string | null;
  format: string;
  fileSize?: number | null;
  visibility?: string | null;
  downloadAllowed: boolean;
  uploadedByName?: string | null;
  createdAt?: string;
}

interface ProgressEntry {
  ebook: { id: string; title: string; author?: string | null; format: string; coverUrl?: string | null };
  location: string;
  percent: number | null;
  updatedAt: string;
}

interface GenreGroup {
  key: string;
  genre: string;
  books: Ebook[];
}

function fmtSize(bytes?: number | null) {
  if (!bytes) return '';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function BookCover({ book }: { book: Pick<Ebook, 'coverUrl' | 'format'> }) {
  const [failed, setFailed] = useState(false);
  if (book.coverUrl && !failed)
    return (
      <img
        src={book.coverUrl}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="size-full object-cover"
      />
    );
  return (
    <span className="flex size-full flex-col items-center justify-center gap-1 bg-accent text-accent-foreground">
      <BookMarked aria-hidden="true" className="size-5" />
      <span className="text-xs font-medium">{book.format}</span>
    </span>
  );
}

const SORT_OPTIONS = [
  { value: 'recent', label: 'Recently added' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'author', label: 'Author A–Z' },
] as const;
type SortValue = (typeof SORT_OPTIONS)[number]['value'];

export default function EbookList() {
  const navigate = useNavigate();
  const { user } = useUser();
  const canManage = roleHasPermission(user?.role, 'manage_ebooks');
  const canAssignHomework = user?.role === 'ADMIN' || user?.role === 'TEACHER';

  const catalog = useRequest<Ebook[]>('/api/ebooks');
  const reading = useRequest<ProgressEntry[]>('/api/ebooks/my/progress');
  const ebooks = catalog.data ?? [];
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [collectionMenuOpen, setCollectionMenuOpen] = useState(false);
  const [collectionQuery, setCollectionQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortValue>('title');
  const [selectedGenreKey, setSelectedGenreKey] = useState<string | null>(null);
  const [selectedBook, setSelectedBook] = useState<Ebook | null>(null);

  const [expandedSeries, setExpandedSeries] = useState<Set<string>>(new Set());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query);
  const [visibleLimit, setVisibleLimit] = useState(24);
  useEffect(() => setVisibleLimit(24), [deferredQuery, sortBy, selectedGenreKey]);

  const resume = useMemo(() => {
    const available = new Set(ebooks.map((book) => book.id));
    return (reading.data ?? []).filter((row) => available.has(row.ebook.id) && row.location);
  }, [ebooks, reading.data]);

  const genreGroups = useMemo<GenreGroup[]>(() => {
    const groups = new Map<string, GenreGroup>();
    ebooks.forEach((book) => {
      const genre = book.category?.trim() || 'Uncategorized';
      const key = genre.toLocaleLowerCase();
      const group = groups.get(key) || { key, genre, books: [] };
      group.books.push(book);
      groups.set(key, group);
    });
    return Array.from(groups.values()).sort((a, b) => {
      if (a.genre === 'Uncategorized') return 1;
      if (b.genre === 'Uncategorized') return -1;
      return a.genre.localeCompare(b.genre);
    });
  }, [ebooks]);

  const selectedGroup = genreGroups.find((group) => group.key === selectedGenreKey) || null;

  const sortBooks = useCallback(
    (books: Ebook[]) => {
      const sorted = [...books];
      if (sortBy === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
      else if (sortBy === 'author') sorted.sort((a, b) => (a.author || '').localeCompare(b.author || ''));
      else sorted.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      return sorted;
    },
    [sortBy],
  );

  useEffect(() => {
    if (catalog.data && selectedGenreKey && !selectedGroup) setSelectedGenreKey(null);
  }, [catalog.data, selectedGenreKey, selectedGroup]);

  const shelfBooks = useMemo(
    () => sortBooks((selectedGroup?.books ?? ebooks).filter((book) => ebookMatchesSearch(book, deferredQuery))),
    [deferredQuery, selectedGroup, ebooks, sortBooks],
  );

  const shelfGroups = useMemo(() => {
    const series = new Map<string, { key: string; name: string; books: Ebook[] }>();
    const standalone: Ebook[] = [];
    shelfBooks.forEach((book) => {
      const name = book.seriesName?.trim();
      if (!name || !selectedGroup || deferredQuery.trim()) {
        standalone.push(book);
        return;
      }
      const key = name.toLocaleLowerCase();
      const group = series.get(key) || { key, name, books: [] };
      group.books.push(book);
      series.set(key, group);
    });
    return {
      standalone,
      series: Array.from(series.values()).map((group) => ({
        ...group,
        books: [...group.books].sort(
          (a, b) =>
            (a.seriesNumber ?? Number.MAX_SAFE_INTEGER) - (b.seriesNumber ?? Number.MAX_SAFE_INTEGER) ||
            a.title.localeCompare(b.title),
        ),
      })),
    };
  }, [shelfBooks, selectedGroup, deferredQuery]);

  const selectGenre = (key: string | null) => {
    setSelectedGenreKey(key);
    setExpandedSeries(new Set());
    setCollectionMenuOpen(false);
    setCollectionQuery('');
  };

  const handleDownload = async (book: Ebook) => {
    setDownloadingId(book.id);
    try {
      await downloadAuthenticatedFile(
        `/api/ebooks/${book.id}/download`,
        `${book.title}.${book.format.toLowerCase()}`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (book: Ebook) => {
    setDeleting(true);
    try {
      await apiSend(`/api/ebooks/${book.id}`, 'DELETE');
      setSelectedBook(null);
      setConfirmDelete(false);
      catalog.retry();
      reading.retry();
      toast.success('E-book deleted.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete this book.');
    } finally {
      setDeleting(false);
    }
  };

  const toggleSeries = (key: string) => {
    setExpandedSeries((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const collections = genreGroups.filter((group) =>
    group.genre.toLocaleLowerCase().includes(collectionQuery.trim().toLocaleLowerCase()),
  );
  const renderBooks = (books: Ebook[]) => (
    <ul className="grid grid-cols-1 gap-x-6 md:grid-cols-2 2xl:grid-cols-3">
      {books.map((book) => (
        <li key={book.id} className="elibrary-book-card min-w-0 border-t border-border">
          <button
            aria-label={'View information for ' + book.title}
            onClick={() => setSelectedBook(book)}
            className="group flex h-full w-full cursor-pointer items-center gap-3 py-4 pr-2 text-left hover:bg-muted/50 focus-visible:outline-primary"
          >
            <span className="aspect-[3/4] w-16 shrink-0 overflow-hidden rounded-md border border-border">
              <BookCover book={book} />
            </span>
            <span className="min-w-0 grow space-y-1 text-sm">
              <span className="line-clamp-2 break-words text-base font-semibold group-hover:text-primary">
                {book.title}
              </span>
              {book.author && <span className="block truncate">{book.author}</span>}
              <span className="block truncate text-muted-foreground">
                {[
                  book.category,
                  book.seriesNumber && 'Vol. ' + book.seriesNumber,
                  book.language,
                  book.coverUrl && book.format,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="grid grid-cols-[1fr_auto] items-center gap-3 md:flex md:flex-wrap md:justify-between">
        <div>
          <h1 className="text-2xl font-bold">E-library</h1>
          {catalog.data && (
            <p className="text-sm text-muted-foreground">
              {ebooks.length} {ebooks.length === 1 ? 'book' : 'books'} · {genreGroups.length}{' '}
              {genreGroups.length === 1 ? 'collection' : 'collections'}
            </p>
          )}
        </div>
        {canManage && (
          <Button className="md:hidden" nativeButton={false} render={<Link to="/elibrary/upload" />}>
            <Plus />
            Upload book
          </Button>
        )}
        {canManage && (
          <nav aria-label="E-library management" className="col-span-2 flex flex-wrap items-center gap-2">
            <Button variant="outline" nativeButton={false} render={<Link to="/elibrary/analytics" />}>
              <BarChart3 />
              Reading analytics
            </Button>
            <Button variant="outline" nativeButton={false} render={<Link to="/elibrary/gutenberg" />}>
              <BookMarked />
              Gutenberg
            </Button>
            <Button className="hidden md:inline-flex" nativeButton={false} render={<Link to="/elibrary/upload" />}>
              <Plus />
              Upload book
            </Button>
          </nav>
        )}
      </header>
      {catalog.error ? (
        <div role="alert" className="space-y-3 rounded-xl border bg-card p-5">
          <p>Could not load the e-library. {catalog.error}</p>
          <Button variant="outline" onClick={catalog.retry}>
            Try again
          </Button>
        </div>
      ) : !catalog.data ? (
        <p role="status">Loading books…</p>
      ) : !ebooks.length ? (
        <p className="rounded-xl border bg-card p-5">
          No books available yet.{canManage && ' Upload a PDF, EPUB, CBR or CBZ file to get started.'}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-0 basis-full sm:flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="Search all books"
                className="h-11 bg-card px-10"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Title, author, subject or language"
                autoComplete="off"
              />
              {query && (
                <Button
                  className="absolute right-0 top-0 size-11"
                  variant="ghost"
                  size="icon"
                  aria-label="Clear library search"
                  onClick={() => setQuery('')}
                >
                  <X />
                </Button>
              )}
            </div>
            <Popover
              open={collectionMenuOpen}
              onOpenChange={(open) => {
                setCollectionMenuOpen(open);
                if (!open) setCollectionQuery('');
              }}
            >
              <PopoverTrigger
                aria-label={'Choose collection, ' + (selectedGroup?.genre || 'All collections')}
                className="flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted sm:max-w-56"
              >
                <LibraryBig className="size-4 shrink-0" />
                <span className="truncate">{selectedGroup?.genre || 'All collections'}</span>
                <ChevronDown className="size-4 shrink-0" />
              </PopoverTrigger>
              <PopoverContent align="start" aria-label="Choose a book collection" className="max-w-[90vw] p-2">
                <Input
                  autoFocus
                  aria-label="Find a collection"
                  placeholder="Find a collection"
                  value={collectionQuery}
                  onChange={(event) => setCollectionQuery(event.target.value)}
                />
                <div className="library-collection-options mt-2 max-h-[40dvh] overflow-y-auto text-sm">
                  <button
                    className="flex min-h-11 w-full items-center justify-between rounded-md px-3 hover:bg-muted aria-pressed:bg-accent"
                    aria-pressed={!selectedGroup}
                    onClick={() => selectGenre(null)}
                  >
                    All books<span>{ebooks.length}</span>
                  </button>
                  {collections.map((group) => (
                    <button
                      key={group.key}
                      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 text-left hover:bg-muted aria-pressed:bg-accent"
                      aria-pressed={group.key === selectedGenreKey}
                      onClick={() => selectGenre(group.key)}
                    >
                      <span className="break-all">{group.genre}</span>
                      <span>{group.books.length}</span>
                    </button>
                  ))}
                  {!collections.length && (
                    <p role="status" className="p-3">
                      No matching collections.
                    </p>
                  )}
                </div>
              </PopoverContent>
            </Popover>
            <Select value={sortBy} onValueChange={(value) => setSortBy(value as SortValue)}>
              <SelectTrigger aria-label="Sort books" className="h-11! bg-card">
                <ArrowUpDown />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!selectedGroup &&
            !query.trim() &&
            (reading.error ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
                Could not load reading positions.
                <Button variant="outline" onClick={reading.retry}>
                  Retry
                </Button>
              </div>
            ) : (
              resume.length > 0 && (
                <section className="space-y-2" aria-labelledby="continue-reading">
                  <h2 id="continue-reading" className="text-lg font-semibold">
                    Continue reading
                  </h2>
                  <div className="flex snap-x gap-3 overflow-x-auto pb-1">
                    {resume.map(({ ebook, percent }) => (
                      <button
                        key={ebook.id}
                        aria-label={
                          'Resume ' + ebook.title + (percent == null ? '' : ', ' + Math.round(percent) + '% read')
                        }
                        onClick={() => navigate('/elibrary/' + ebook.id + '/read')}
                        className="flex w-72 max-w-full shrink-0 snap-start cursor-pointer items-center gap-3 rounded-xl border border-border bg-card p-3 text-left hover:border-primary focus-visible:outline-offset-[-3px]"
                      >
                        <span className="aspect-[3/4] w-12 shrink-0 overflow-hidden rounded border">
                          <BookCover book={ebook} />
                        </span>
                        <span className="min-w-0 grow text-sm">
                          <span className="block truncate font-semibold">{ebook.title}</span>
                          <span className="block truncate text-muted-foreground">{ebook.author}</span>
                          {percent != null && (
                            <span className="flex items-center gap-2 text-xs tabular-nums">
                              <progress
                                max="100"
                                value={percent}
                                className="h-1.5 w-full min-w-0 ebook-progress"
                              />
                              {Math.round(percent)}%
                            </span>
                          )}
                        </span>
                        <BookOpen aria-hidden="true" className="size-5 shrink-0 text-primary" />
                      </button>
                    ))}
                  </div>
                </section>
              )
            ))}
          <section className="rounded-xl border border-border bg-card px-4 pb-1 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2 py-4">
              <h2 className="min-w-0 break-words text-lg font-semibold">
                {selectedGroup?.genre || (query.trim() ? 'Search results' : 'All books')}{' '}
                <span role="status" className="ml-1 text-sm font-normal text-muted-foreground">
                  {shelfBooks.length} {shelfBooks.length === 1 ? 'book' : 'books'}
                </span>
              </h2>
              {selectedGroup && (
                <Button variant="ghost" onClick={() => selectGenre(null)}>
                  <X />
                  Clear collection
                </Button>
              )}
            </div>
            {!shelfBooks.length && (
              <div className="space-y-3 border-t py-5">
                <p>No books match this search.</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setQuery('');
                    selectGenre(null);
                  }}
                >
                  Clear filters
                </Button>
              </div>
            )}
            {shelfGroups.series.map((group) => (
              <div key={group.key}>
                <button
                  className="flex min-h-14 w-full items-center gap-3 border-t py-3 text-left hover:text-primary"
                  aria-expanded={expandedSeries.has(group.key)}
                  onClick={() => toggleSeries(group.key)}
                >
                  <ChevronRight
                    className={'size-4 shrink-0 ' + (expandedSeries.has(group.key) ? 'rotate-90' : '')}
                  />
                  <strong className="min-w-0 flex-1 break-words">{group.name}</strong>
                  <span className="text-sm text-muted-foreground">
                    Series · {group.books.length} {group.books.length === 1 ? 'volume' : 'volumes'}
                  </span>
                </button>
                {expandedSeries.has(group.key) && renderBooks(group.books)}
              </div>
            ))}
            {renderBooks(shelfGroups.standalone.slice(0, visibleLimit))}
            {visibleLimit < shelfGroups.standalone.length && (
              <div className="border-t py-3 text-center">
                <Button variant="outline" onClick={() => setVisibleLimit((n) => n + 24)}>
                  Show more books
                </Button>
              </div>
            )}
          </section>
        </>
      )}
      <Dialog
        open={!!selectedBook}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setSelectedBook(null);
            setConfirmDelete(false);
          }
        }}
      >
        {selectedBook && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
            <div className="flex items-start gap-4 pr-6">
              <div className="aspect-[3/4] w-20 shrink-0 overflow-hidden rounded-md border sm:w-24">
                <BookCover book={selectedBook} />
              </div>
              <div className="min-w-0 space-y-2 break-words">
                <p className="text-sm text-muted-foreground">
                  {[
                    selectedBook.category,
                    selectedBook.seriesName,
                    selectedBook.seriesNumber && 'Vol. ' + selectedBook.seriesNumber,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <DialogTitle className="text-xl">{selectedBook.title}</DialogTitle>
                {selectedBook.author && <p>{selectedBook.author}</p>}
              </div>
            </div>
            <DialogDescription className="whitespace-pre-line break-words">
              {selectedBook.description?.trim() || 'No description available.'}
            </DialogDescription>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="outline">{selectedBook.format}</Badge>
              {[
                selectedBook.language,
                fmtSize(selectedBook.fileSize),
                selectedBook.visibility === 'TEACHERS_ONLY' && 'Teachers only',
                selectedBook.downloadAllowed ? 'Read and download' : 'Read online only',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
            {confirmDelete ? (
              <section role="alert" className="space-y-3 border-t pt-4">
                <p className="break-words text-sm">
                  Delete “{selectedBook.title}” and all saved progress and highlights for this book? This cannot be
                  undone.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={deleting} onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </Button>
                  <Button variant="destructive" disabled={deleting} onClick={() => handleDelete(selectedBook)}>
                    {deleting ? 'Deleting…' : 'Delete permanently'}
                  </Button>
                </div>
              </section>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => navigate('/elibrary/' + selectedBook.id + '/read')}>
                    <BookOpen />
                    Read now
                  </Button>
                  {selectedBook.downloadAllowed && (
                    <Button
                      variant="outline"
                      disabled={downloadingId === selectedBook.id}
                      onClick={() => handleDownload(selectedBook)}
                    >
                      <Download />
                      {downloadingId === selectedBook.id ? 'Downloading…' : 'Download'}
                    </Button>
                  )}
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2 border-t pt-4">
                    {canAssignHomework && selectedBook.visibility !== 'TEACHERS_ONLY' && (
                      <Button
                        variant="outline"
                        onClick={() =>
                          navigate('/teacher/homework', { state: { prefill: ebookHomeworkPrefill(selectedBook) } })
                        }
                      >
                        <ClipboardList />
                        Assign
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      nativeButton={false}
                      render={<Link to={'/elibrary/' + selectedBook.id + '/edit'} />}
                    >
                      <Pencil />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      className="ml-auto text-destructive"
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 />
                      Delete
                    </Button>
                  </div>
                )}
              </>
            )}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
