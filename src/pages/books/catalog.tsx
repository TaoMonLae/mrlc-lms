import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { Book, BookLoan } from '@prisma/client';
import { ArrowLeft, BookMarked } from 'lucide-react';
import { SCHOOL_TIME_ZONE, schoolDateKey } from '@/shared/schoolTime';
import { validBookCover } from '@/shared/bookCatalog';
import { LoadError } from '@/src/components/ui/load-error';
import { Skeleton } from '@/src/components/ui/loading-skeleton';
import { useRequest } from '@/src/hooks/useRequest';

export type CatalogBook = Omit<Book, 'createdAt' | 'updatedAt'> & { activeLoans: number };
export type Loan = Pick<BookLoan, 'id' | 'borrowerName' | 'borrowerType' | 'notes' | 'status'> & {
  borrowedDate: string;
  dueDate: string;
  returnedDate: string | null;
};
export type BookDetailRecord = CatalogBook & { loans: Loan[] };
export type BookLabel = Pick<
  Book,
  'id' | 'title' | 'coverUrl' | 'author' | 'shelfLocation' | 'isbn' | 'category' | 'language'
>;

const formatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: SCHOOL_TIME_ZONE,
});
export const bookDate = (date: string) => formatter.format(new Date(date));

export function useCatalog<T>(path: string) {
  const { data, error, retry: reload } = useRequest<T>(path, 20000);
  const fallback = error ? (
    <LoadError title="Couldn’t load library records" message={error} onRetry={reload} />
  ) : (
    <div className="space-y-3" aria-label="Loading books">
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} className="h-16 motion-reduce:animate-none" />
      ))}
    </div>
  );
  return { data, fallback, reload };
}

export function CatalogBackLink() {
  const { state } = useLocation();
  return (
    <Link
      className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline focus-visible:outline-ring"
      to="/books"
      state={state}
    >
      <ArrowLeft className="size-4" aria-hidden /> Book Catalog
    </Link>
  );
}

export function BookCover({ book, large = false }: { book: BookLabel; large?: boolean }) {
  const [broken, setBroken] = useState('');
  const size = large ? 'w-20 sm:w-28' : 'w-10';
  return (
    <div
      className={`flex aspect-[3/4] ${size} shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-muted text-muted-foreground`}
    >
      {book.coverUrl && validBookCover(book.coverUrl) && broken !== book.coverUrl ? (
        <img
          src={book.coverUrl}
          loading="lazy"
          referrerPolicy="no-referrer"
          alt=""
          className="size-full object-cover"
          onError={() => setBroken(book.coverUrl)}
        />
      ) : (
        <BookMarked aria-hidden className={large ? 'size-8' : 'size-5'} />
      )}
    </div>
  );
}

export function DueDate({ loan }: { loan: Loan }) {
  const today = schoolDateKey(new Date(loan.dueDate)) === schoolDateKey();
  return (
    <time
      dateTime={loan.dueDate}
      className={loan.status === 'OVERDUE' ? 'font-medium text-destructive' : 'text-muted-foreground'}
    >
      {loan.status === 'OVERDUE' ? 'Overdue · ' : today ? 'Due today · ' : 'Due '}
      {bookDate(loan.dueDate)}
    </time>
  );
}
