import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterReaders,
  readingStats,
  readingTotals,
  type BookReading,
  type Reader,
} from '../../shared/ebookReading';
import { roleHasPermission } from '../../shared/permissions';

const book: BookReading = {
  ebook: { id: 'b', title: 'A field guide', format: 'PDF', author: 'K. Bell' },
  percent: 90,
  completedAt: null,
  totalReadingSeconds: 130,
  openCount: 1,
  lastOpenedAt: '2026-11-21T05:00:00.000Z',
};
const reader: Reader = {
  userId: 'u',
  name: 'Mi Chan',
  studentCode: 'S21',
  classId: 'a',
  className: 'English',
  books: [
    book,
    { ...book, ebook: { ...book.ebook, id: 'c', title: 'Rivers' }, percent: null, totalReadingSeconds: 170 },
  ],
};
const students = [
  reader,
  {
    ...reader,
    userId: 'other',
    name: 'Nai',
    classId: null,
    className: 'Unassigned',
    studentCode: 'S22',
    books: [],
  },
];

test('unmeasured positions do not lower average progress or count as completed', () => {
  assert.deepEqual(readingStats(reader.books), {
    booksStarted: 2,
    completedBooks: 1,
    averagePercent: 90,
    totalReadingSeconds: 300,
    lastReadAt: book.lastOpenedAt,
  });
  assert.equal(readingStats([{ ...book, percent: 20, completedAt: book.lastOpenedAt }]).completedBooks, 1);
  assert.equal(readingStats([]).averagePercent, null);
});

test('reading totals follow only matching students and books', () => {
  const filter = (status: string, term = '', group = 'all') => filterReaders(students, group, status, term);
  assert.deepEqual(readingTotals(filter('all')), {
    activeStudents: 1,
    booksStarted: 2,
    booksCompleted: 1,
    totalReadingSeconds: 300,
  });
  assert.equal(filter('all', '  S21  ')[0].booksStarted, 2);
  assert.equal(filter('all', 'bell')[0].booksStarted, 2);
  assert.equal(filter('completed', 'rivers').length, 0);
  assert.equal(filter('reading', 'RIVERS')[0].totalReadingSeconds, 170);
  assert.equal(filter('unstarted', '', 'unassigned')[0].name, 'Nai');
  assert.equal(filter('unstarted', '', 'a').length, 0);
});

test('librarians can create and manage teaching resources without access to video lessons', () => {
  assert.ok(roleHasPermission('LIBRARIAN', 'manage_own_library'));
  assert.ok(roleHasPermission('LIBRARIAN', 'manage_library'));
  assert.equal(roleHasPermission('LIBRARIAN', 'view_videos'), false);
  assert.equal(roleHasPermission('STUDENT', 'manage_ebooks'), false);
});
