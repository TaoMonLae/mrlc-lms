export const COMPLETION_PERCENT = 90;

export interface BookReading {
  ebook: { id: string; title: string; author: string | null; format: string };
  percent: number | null;
  totalReadingSeconds: number;
  openCount: number;
  completedAt: string | null;
  lastOpenedAt: string;
}

export interface Reader {
  userId: string;
  name: string;
  studentCode: string | null;
  classId: string | null;
  className: string;
  books: BookReading[];
}

export function isFinished(book: Pick<BookReading, 'percent' | 'completedAt'>) {
  return !!book.completedAt || (book.percent ?? 0) >= COMPLETION_PERCENT;
}

export function readingStats(books: BookReading[]) {
  const measured = books.filter((book) => book.percent !== null);
  return {
    booksStarted: books.length,
    completedBooks: books.filter(isFinished).length,
    totalReadingSeconds: books.reduce((sum, book) => sum + book.totalReadingSeconds, 0),
    lastReadAt: books[0]?.lastOpenedAt ?? null,
    averagePercent: measured.length
      ? Math.round((measured.reduce((sum, book) => sum + book.percent!, 0) * 10) / measured.length) / 10
      : null,
  };
}

export function readingTotals(rows: ReturnType<typeof readingStats>[]) {
  return rows.reduce(
    (sum, row) => ({
      activeStudents: sum.activeStudents + Number(row.booksStarted > 0),
      booksStarted: sum.booksStarted + row.booksStarted,
      booksCompleted: sum.booksCompleted + row.completedBooks,
      totalReadingSeconds: sum.totalReadingSeconds + row.totalReadingSeconds,
    }),
    { activeStudents: 0, booksStarted: 0, booksCompleted: 0, totalReadingSeconds: 0 },
  );
}

export function filterReaders(students: Reader[], classId: string, status: string, query: string) {
  const term = query.trim().normalize().toLowerCase();
  const matches = (text: string | null) => text?.normalize().toLowerCase().includes(term);
  return students.flatMap((student) => {
    if (classId !== 'all' && (student.classId ?? 'unassigned') !== classId) return [];
    if (status === 'unstarted' && student.books.length) return [];
    const studentMatch = matches(student.name) || matches(student.studentCode);
    const books = student.books.filter((book) => {
      if (status === 'completed' && !isFinished(book)) return false;
      if (status === 'reading' && isFinished(book)) return false;
      return studentMatch || matches(book.ebook.title) || matches(book.ebook.author);
    });
    if (!books.length && (!studentMatch || (status !== 'unstarted' && status !== 'all'))) return [];
    return [{ ...student, books, ...readingStats(books) }];
  });
}
