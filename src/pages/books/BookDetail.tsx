import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Pencil } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import BookAction from './BookAction';
import {
  BookCover,
  CatalogBackLink,
  DueDate,
  bookDate,
  useCatalog,
  type BookDetailRecord,
  type Loan,
} from './catalog';

function Borrower({ loan }: { loan: Loan }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <p className="font-semibold">
        {loan.borrowerName}
        {loan.borrowerType && (
          <span className="ml-2 font-normal capitalize text-muted-foreground">
            {loan.borrowerType.toLowerCase()}
          </span>
        )}
      </p>
      <p className="text-muted-foreground">Borrowed {bookDate(loan.borrowedDate)}</p>
      {loan.notes && <p className="mt-1 whitespace-pre-wrap">{loan.notes}</p>}
    </div>
  );
}

export default function BookDetail() {
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { data: book, reload, fallback } = useCatalog<BookDetailRecord>('/api/books/' + id);
  if (!book)
    return (
      <div className="space-y-4">
        <CatalogBackLink />
        {fallback}
      </div>
    );
  const active = book.loans
    .filter((loan) => loan.status !== 'RETURNED')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const returned = book.loans
    .filter((loan) => loan.status === 'RETURNED')
    .sort((a, b) => (b.returnedDate || '').localeCompare(a.returnedDate || ''));
  const details = [
    ['Shelf', book.shelfLocation],
    ['ISBN', book.isbn],
    ['Category', book.category],
    ['Language', book.language],
    ['Publisher', book.publisher],
    ['Published', book.publishedYear],
    ['Edition', book.edition],
  ].filter(([, value]) => value != null && value !== '');
  return (
    <div
      key={book.id}
      className="mx-auto max-w-5xl space-y-5 pb-8 text-sm text-foreground [overflow-wrap:anywhere]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CatalogBackLink />
        <Link to={'/books/' + id + '/edit'} state={state} className={buttonVariants({ variant: 'outline' })}>
          <Pencil aria-hidden /> Edit book
        </Link>
      </div>
      <section className="space-y-5 rounded-lg border border-border bg-card p-4 sm:p-6">
        <header className="flex flex-wrap items-start gap-4 sm:gap-5">
          <BookCover book={book} large />
          <div className="min-w-0 flex-[1_1_10rem]">
            <h1 className="text-2xl font-bold tracking-tight">{book.title}</h1>
            {book.author && <p className="mt-1 text-base text-muted-foreground">{book.author}</p>}
            <p className="mt-3 font-semibold tabular-nums">
              {book.availableCopies} of {book.totalCopies} {book.totalCopies === 1 ? 'copy' : 'copies'} available
            </p>
          </div>
          <BookAction action="checkout" book={book} disabled={!book.availableCopies} onRefresh={reload} />
        </header>
        {details.length > 0 && (
          <dl className="grid grid-cols-2 gap-4 border-t border-border pt-4 sm:grid-cols-3 lg:grid-cols-4">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {book.description && (
          <div>
            <h2 className="font-medium">Description and notes</h2>
            <p className="mt-1 max-w-prose whitespace-pre-wrap text-muted-foreground">{book.description}</p>
          </div>
        )}
      </section>
      <section className="rounded-lg border border-border bg-card">
        <h2 className="px-4 py-4 text-lg font-semibold sm:px-6">On loan ({active.length})</h2>
        {active.length === 0 && (
          <p className="px-4 pb-5 text-muted-foreground sm:px-6">All copies are available.</p>
        )}
        <ul>
          {active.map((loan) => (
            <li key={loan.id} className="flex flex-wrap items-center gap-3 border-t border-border p-4 sm:px-6">
              <div className="min-w-0 flex-[1_1_14rem]">
                <Borrower loan={loan} />
              </div>
              <DueDate loan={loan} />
              <BookAction action="return" loan={loan} book={book} onRefresh={reload} />
            </li>
          ))}
        </ul>
      </section>
      {returned.length > 0 && (
        <details className="rounded-lg border border-border bg-card">
          <summary className="cursor-pointer p-4 font-semibold hover:text-primary sm:px-6">
            Returned copies ({returned.length})
          </summary>
          <ul>
            {returned.map((loan) => (
              <li
                className="flex flex-wrap justify-between gap-3 border-t border-border p-4 sm:px-6"
                key={loan.id}
              >
                <Borrower loan={loan} />
                <div>
                  <p>{loan.returnedDate ? 'Returned ' + bookDate(loan.returnedDate) : 'Returned'}</p>
                  <p className="text-muted-foreground">Due {bookDate(loan.dueDate)}</p>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {active.length > 0 && (
          <span className="text-muted-foreground">Return all copies before deleting this book.</span>
        )}
        <BookAction
          action="delete"
          disabled={active.length > 0}
          book={book}
          onRefresh={reload}
          onDelete={() => navigate('/books', { state, replace: true })}
        />
      </div>
    </div>
  );
}
