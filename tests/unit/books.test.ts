import assert from 'node:assert/strict';
import test from 'node:test';
import { bookSchemas, effectiveLoan } from '../../bookRoutes';
import { defaultDueDate, latestPublicationYear, matchesBook, validBookCover } from '../../shared/bookCatalog';
import { schoolDayStart } from '../../shared/schoolTime';

test('catalog validation preserves partial updates and treats omitted and cleared fields differently', () => {
  assert.deepEqual(bookSchemas.update.parse({ author: '  ', publishedYear: '', availableCopies: 8 }), {
    author: null,
    publishedYear: null,
  });
  assert.deepEqual(bookSchemas.create.parse({ title: '  X  ', totalCopies: '2', isbn: ' 01 ' }), {
    title: 'X',
    totalCopies: 2,
    isbn: '01',
  });
  assert.equal(bookSchemas.create.parse({ title: 'Book' }).totalCopies, 1);
  for (const value of [0, null, -1, '1.5', '2copies', 9999999999, true, '']) {
    assert.equal(bookSchemas.update.safeParse({ totalCopies: value }).success, false);
  }
  assert.equal(bookSchemas.create.safeParse({ title: '  ' }).success, false);
  assert.equal(bookSchemas.update.safeParse({ publishedYear: latestPublicationYear() + 1 }).success, false);
  assert.equal(bookSchemas.loan.safeParse({ borrowerName: '  ', dueDate: '2099-02-01' }).success, false);
  assert.equal(bookSchemas.loan.safeParse({ borrowerName: 'Reader', dueDate: '2099-02-29' }).success, false);
});

test('catalog filters match ISBN punctuation, shelf, language and title', () => {
  const book = { title: 'A Book', isbn: '978-0-553-10953-5', shelfLocation: 'A-12', language: 'Mon' };
  for (const query of ['9780553109535', '978 055', ' a-12 ', 'mon', 'Book'])
    assert.equal(matchesBook(book, query), true);
  assert.equal(matchesBook(book, 'Fiction'), false);
  assert.equal(validBookCover('https://example.test/cover.png'), true);
  assert.equal(validBookCover('/covers/123.png'), true);
  for (const text of ['//example.test/path', 'javascript:void(0)', 'bad link'])
    assert.equal(validBookCover(text), false);
});

test('loan due dates include the entire school day and cross leap days and year boundaries', () => {
  assert.equal(defaultDueDate('2024-02-15'), '2024-02-29');
  assert.equal(defaultDueDate('2026-12-24'), '2027-01-07');
  const start = schoolDayStart('2026-12-13')!;
  const dueDate = new Date('2026-12-12T15:59:59.999Z');
  assert.equal(effectiveLoan({ status: 'BORROWED', dueDate }, start).status, 'OVERDUE');
  assert.equal(effectiveLoan({ status: 'RETURNED', dueDate }, start).status, 'RETURNED');
  assert.equal(effectiveLoan({ status: 'OVERDUE', dueDate: start }, start).status, 'BORROWED');
});
