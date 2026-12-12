import { schoolDateKey } from './schoolTime';

export const MAX_BOOK_COPIES = 2147483647;

export function latestPublicationYear() {
  return Number(schoolDateKey().slice(0, 4)) + 1;
}

export function validBookCover(value: string) {
  if (/^\/(?![\/\\])/.test(value)) return true;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function defaultDueDate(today = schoolDateKey()) {
  const date = new Date(today);
  date.setUTCDate(date.getUTCDate() + 14);
  return date.toISOString().slice(0, 10);
}

export function matchesBook(
  book: {
    title: string;
    author?: string;
    isbn?: string;
    shelfLocation?: string;
    category?: string;
    language?: string;
  },
  query: string,
) {
  const term = query.toLowerCase().trim();
  if (!term) return true;
  const isbn = term.replace(/[\s-]/g, '');
  return (
    [book.title, book.author, book.isbn, book.shelfLocation, book.category, book.language].some((value) =>
      value?.toLowerCase().includes(term),
    ) || Boolean(isbn && book.isbn?.toLowerCase().replace(/[\s-]/g, '').includes(isbn))
  );
}
