import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ChevronRight, Plus, Search } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { matchesBook } from '@/shared/bookCatalog';
import BookAction from './BookAction';
import { BookCover, DueDate, useCatalog, type BookLabel, type CatalogBook, type Loan } from './catalog';

type OpenLoan = Loan & { book: BookLabel };
const views = ['Catalog', 'On loan', 'Overdue'] as const;
type View = (typeof views)[number];
type Filters = { view: View; query: string; available: boolean };

function BookSummary({ book }: { book: BookLabel }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <BookCover book={book} />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <div className="font-semibold text-foreground group-hover:text-primary group-hover:underline">
          {book.title}
        </div>
        {book.author && <div className="text-muted-foreground">{book.author}</div>}
        {book.isbn && <div className="text-xs text-muted-foreground">ISBN {book.isbn}</div>}
      </div>
    </div>
  );
}

export default function BooksList() {
  const { state } = useLocation();
  const [view, setView] = useState<View>(views.includes(state?.view) ? state.view : 'Catalog');
  const [query, setQuery] = useState<string>(state?.query || '');
  const [available, setAvailable] = useState(Boolean(state?.available));
  const books = useCatalog<CatalogBook[]>('/api/books');
  const loans = useCatalog<OpenLoan[]>('/api/book-loans?status=ACTIVE');
  const overdue = loans.data?.filter((loan) => loan.status === 'OVERDUE');
  const catalog = view === 'Catalog';
  const filters: Filters = { view, query, available };
  const totals = books.data?.reduce(
    (sum, book) => ({ total: sum.total + book.totalCopies, available: sum.available + book.availableCopies }),
    { total: 0, available: 0 },
  );
  const visibleBooks = books.data?.filter(
    (book) => (!available || book.availableCopies > 0) && matchesBook(book, query),
  );
  const visibleLoans = (view === 'Overdue' ? overdue : loans.data)?.filter(
    (loan) =>
      matchesBook(loan.book, query) || loan.borrowerName.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const count = catalog ? visibleBooks?.length : visibleLoans?.length;
  const filtered = !!query || (catalog && available);
  const refresh = () => {
    books.reload();
    loans.reload();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Book Catalog</h1>
          {totals && (
            <p className="mt-1 text-sm tabular-nums text-muted-foreground">
              {books.data.length} {books.data.length === 1 ? 'title' : 'titles'} · {totals.available} of{' '}
              {totals.total} {totals.total === 1 ? 'copy' : 'copies'} available
            </p>
          )}
        </div>
        <Link to="/books/new" state={filters} className={buttonVariants()}>
          <Plus aria-hidden /> Add book
        </Link>
      </header>

      <section aria-label="Books and loans" className="rounded-lg border border-border bg-card text-sm">
        <div
          className="flex flex-wrap gap-x-4 border-b border-border px-4 sm:gap-x-7 sm:px-5"
          role="group"
          aria-label="Catalog view"
        >
          {views.map((name, index) => {
            const total = [books.data?.length, loans.data?.length, overdue?.length][index];
            return (
              <button
                key={name}
                type="button"
                aria-pressed={view === name}
                onClick={() => setView(name)}
                className="flex min-h-12 items-center gap-1.5 border-b-2 border-transparent font-medium text-muted-foreground hover:text-foreground focus-visible:outline-ring aria-pressed:border-primary aria-pressed:text-primary"
              >
                {name}
                {total != null && (
                  <span
                    className={
                      name === 'Overdue' && total > 0
                        ? 'font-semibold tabular-nums text-destructive'
                        : 'tabular-nums'
                    }
                  >
                    {total}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border p-4 sm:px-5">
          <div className="relative min-w-0 flex-[1_1_18rem]">
            <Search
              className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
              aria-hidden
            />
            <Input
              className="pl-9"
              type="search"
              aria-label={catalog ? 'Search books' : 'Search loans'}
              value={query}
              placeholder={catalog ? 'Title, author, ISBN, shelf or category' : 'Borrower, title, ISBN or shelf'}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          {catalog && (
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={available}
                onChange={(event) => setAvailable(event.target.checked)}
                className="size-4 accent-primary"
              />{' '}
              Available only
            </label>
          )}
          <span role="status" className="text-muted-foreground tabular-nums empty:hidden">
            {count != null &&
              (filtered ? count + ' ' + (count === 1 ? 'match' : 'matches') : !catalog && 'Earliest due first')}
          </span>
        </div>
        {count == null ? (
          <div className="p-4">{catalog ? books.fallback : loans.fallback}</div>
        ) : count === 0 ? (
          <div className="space-y-2 p-8 text-center">
            <p className="font-medium">
              {filtered
                ? 'No matching records'
                : catalog
                  ? 'No books in the catalog'
                  : view === 'Overdue'
                    ? 'No overdue loans'
                    : 'No copies on loan'}
            </p>
            {filtered ? (
              <Button
                variant="outline"
                onClick={() => {
                  setQuery('');
                  setAvailable(false);
                }}
              >
                Clear filters
              </Button>
            ) : catalog ? (
              <p className="text-muted-foreground">Add the first book to begin lending copies.</p>
            ) : (
              <Button variant="outline" onClick={() => setView('Catalog')}>
                Browse catalog
              </Button>
            )}
          </div>
        ) : catalog ? (
          <ul className="divide-y divide-border">
            {visibleBooks.map((book) => (
              <li key={book.id}>
                <Link
                  to={'/books/' + book.id}
                  state={filters}
                  className="group grid items-center gap-x-4 gap-y-1 px-4 py-4 hover:bg-muted/50 focus-visible:outline-ring sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto] sm:px-5"
                >
                  <BookSummary book={book} />
                  <div className="pl-[3.25rem] [overflow-wrap:anywhere] sm:pl-0">
                    {book.shelfLocation && (
                      <span className="mr-2 font-medium sm:block">Shelf {book.shelfLocation}</span>
                    )}
                    <span className="text-muted-foreground">
                      {[book.category, book.language].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  <div className="pl-[3.25rem] font-medium tabular-nums sm:min-w-28 sm:pl-0 sm:text-right">
                    {book.availableCopies > 0 ? (
                      <span className="text-primary">
                        {book.availableCopies} of {book.totalCopies} available
                      </span>
                    ) : (
                      <span className="text-muted-foreground">All on loan ({book.totalCopies})</span>
                    )}
                  </div>
                  <ChevronRight aria-hidden className="hidden size-4 text-muted-foreground sm:block" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-border">
            {visibleLoans.map((loan) => (
              <li
                key={loan.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 p-4 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] sm:px-5"
              >
                <Link
                  to={'/books/' + loan.book.id}
                  state={filters}
                  className="group col-span-2 rounded-sm focus-visible:outline-ring sm:col-span-1"
                >
                  <BookSummary book={loan.book} />
                </Link>
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <div className="font-medium">{loan.borrowerName}</div>
                  <DueDate loan={loan} />
                </div>
                <BookAction book={loan.book} action="return" loan={loan} onRefresh={refresh} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
