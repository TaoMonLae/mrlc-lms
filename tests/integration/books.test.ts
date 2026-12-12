import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';
import { schoolDateKey, schoolDayStart } from '../../shared/schoolTime';

const dbUrl = process.env.BOOK_TEST_DATABASE_URL;
const base = process.env.BOOK_TEST_BASE_URL;
const secret = process.env.BOOK_TEST_SECRET;
const url = dbUrl && new URL(dbUrl);
const enabled =
  url &&
  url.hostname === '127.0.0.1' &&
  url.port === '55497' &&
  /^\/books_tmp_\d+$/.test(url.pathname) &&
  base === 'http://127.0.0.1:5897' &&
  secret;

test('book inventory, loan access and returns', { skip: !enabled }, async (t) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl! }) });
  const users = (['ADMIN', 'LIBRARIAN', 'STUDENT', 'STAFF'] as const).map((role) => ({
    role,
    id: randomUUID(),
    email: randomUUID() + '@example.test',
    firstName: 'Test',
    lastName: role,
  }));
  const title = 'Catalog ' + randomUUID();
  try {
    await db.user.createMany({ data: users });
    const [admin, librarian, student, staff] = await Promise.all(
      users.map((user) =>
        signSessionToken(db, secret!, { userId: user.id, role: user.role, email: user.email }, 300),
      ),
    );
    async function send(token: string, path: string, body?: object, method = body ? 'POST' : 'GET') {
      const response = await fetch(base + '/api/' + path, {
        method,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      return { status: response.status, data: await response.json() };
    }
    async function request(token: string, path: string, status = 200, body?: object, method?: string) {
      const result = await send(token, path, body, method);
      assert.equal(result.status, status, path + ' ' + JSON.stringify(result.data));
      return result.data;
    }

    const book = await request(librarian, 'books', 201, {
      title,
      description: 'Donation notes',
      shelfLocation: 'Rare shelf',
      availableCopies: 50,
    });
    const path = 'books/' + book.id;
    const loans = path + '/loans';
    const checkout = { borrowerName: 'Example Reader', dueDate: schoolDateKey(), notes: 'Private loan note' };
    let loanId: string;

    await t.test('validates copy counts and due dates, ignores forged availability', async () => {
      assert.equal(book.totalCopies, 1);
      assert.equal(book.availableCopies, 1);
      await request(admin, path, 400, { totalCopies: 1.5 }, 'PUT');
      await request(librarian, loans, 400, { ...checkout, dueDate: '2027-02-30' });
      await request(librarian, loans, 400, { ...checkout, dueDate: '2001-01-01' });
      assert.equal((await request(admin, 'books?search=rare%20shelf'))[0].id, book.id);
    });

    await t.test('serializes simultaneous checkouts of the last copy', async () => {
      const attempts = await Promise.all([librarian, admin].map((token) => send(token, loans, checkout)));
      assert.deepEqual(attempts.map((a) => a.status).sort(), [201, 409]);
      loanId = attempts.find((a) => a.status === 201)!.data.id;
      const detail = await request(admin, path);
      assert.equal(detail.availableCopies, 0);
      assert.equal(detail.loans.length, 1);
      assert.equal(detail.loans[0].status, 'BORROWED');
      assert.equal(detail.loans[0].notes, checkout.notes);
      await request(admin, path, 409, undefined, 'DELETE');
    });

    await t.test('keeps borrower history and donor notes private', async () => {
      await request(staff, 'books', 403);
      await request(student, loans, 403, checkout);
      await request(student, 'book-loans', 403);
      await request(student, 'book-loans/' + loanId + '/return', 403, {});
      const detail = await request(student, path);
      assert.equal(detail.availableCopies, 0);
      assert.equal('loans' in detail, false);
      assert.equal('description' in detail, false);
      assert.equal('description' in (await request(student, 'books'))[0], false);
    });

    await t.test('derives overdue state at school midnight and protects checked-out copies', async () => {
      await request(admin, path, 200, { totalCopies: '2' }, 'PUT');
      const second = await request(librarian, loans, 201, { ...checkout, borrowerName: 'Other Reader' });
      await db.bookLoan.update({
        where: { id: second.id },
        data: { dueDate: new Date(schoolDayStart(schoolDateKey())!.getTime() - 1) },
      });
      await request(admin, path, 409, { totalCopies: 1 }, 'PUT');
      await request(admin, 'book-loans?status=BAD', 400);
      const active = await request(admin, 'book-loans?status=ACTIVE');
      assert.deepEqual(
        active.map((loan) => loan.status),
        ['OVERDUE', 'BORROWED'],
      );
      assert.equal((await request(librarian, 'book-loans?status=OVERDUE'))[0].id, second.id);
      assert.equal((await request(admin, 'book-loans?status=BORROWED')).length, 1);
      assert.equal((await request(admin, path)).loans.find((loan) => loan.id === second.id).status, 'OVERDUE');
      const returns = await Promise.all(
        [admin, librarian].map((token) => send(token, 'book-loans/' + loanId + '/return', {})),
      );
      assert.deepEqual(returns.map((a) => a.status).sort(), [200, 409]);
      assert.equal((await db.book.findUniqueOrThrow({ where: { id: book.id } })).availableCopies, 1);
      await request(admin, 'book-loans/' + second.id + '/return', 200, {});
      assert.equal((await request(admin, path)).availableCopies, 2);
      assert.equal((await request(admin, 'book-loans?status=RETURNED')).length, 2);
      await request(librarian, path, 200, undefined, 'DELETE');
      await request(librarian, path, 404);
    });
  } finally {
    await db.book.deleteMany({ where: { title } });
    await db.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
    await db.$disconnect();
  }
});
