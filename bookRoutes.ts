import type { Prisma, PrismaClient, BookLoanStatus } from '@prisma/client';
import type { Express, Request, Response, RequestHandler } from 'express';
import { z } from 'zod';
import type { JwtPayload, authMiddleware, requirePermission, validate, createAuditLog, logger } from './server';
import { roleHasPermission } from './shared/permissions';
import { schoolDateKey, isDateOnlyKey, schoolDayStart } from './shared/schoolTime';
import { MAX_BOOK_COPIES, latestPublicationYear, validBookCover } from './shared/bookCatalog';

type BookContext = {
  prisma: PrismaClient;
  authMiddleware: typeof authMiddleware;
  requirePermission: typeof requirePermission;
  validate: typeof validate;
  createAuditLog: typeof createAuditLog;
  logger: typeof logger;
};

const optionalText = z
  .string()
  .trim()
  .transform((value) => value || null)
  .nullish();
const positiveInteger = z
  .union([z.number(), z.string().trim().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().positive().max(MAX_BOOK_COPIES));
const book = z.object({
  title: z.string().trim().min(1, 'Enter a book title.'),
  author: optionalText,
  isbn: optionalText,
  publisher: optionalText,
  publishedYear: z
    .union([
      positiveInteger.refine((value) => value <= latestPublicationYear(), 'Enter a valid publication year.'),
      z.literal('').transform(() => null),
    ])
    .nullish(),
  category: optionalText,
  language: optionalText,
  edition: optionalText,
  shelfLocation: optionalText,
  description: optionalText,
  coverUrl: optionalText.refine(
    (value) => !value || validBookCover(value),
    'Enter an HTTP or HTTPS URL or a local image path.',
  ),
  totalCopies: positiveInteger,
});

export const bookSchemas = {
  create: book.extend({ totalCopies: positiveInteger.default(1) }),
  update: book.partial(),
  loan: z.object({
    borrowerName: z.string().trim().min(1, 'Enter a borrower name.'),
    borrowerType: z.enum(['STUDENT', 'TEACHER', 'STAFF', 'OTHER']).nullish(),
    studentId: optionalText,
    notes: optionalText,
    dueDate: z
      .string()
      .refine((key) => isDateOnlyKey(key) && key >= schoolDateKey(), 'Choose today or a later date.'),
  }),
};

class BookError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const active = { status: { not: 'RETURNED' } } as const;
const loanCount = { select: { loans: { where: active } } };

function inventory<T extends { totalCopies: number; _count: { loans: number } }>({ _count, ...record }: T) {
  return { ...record, activeLoans: _count.loans, availableCopies: Math.max(0, record.totalCopies - _count.loans) };
}

export function effectiveLoan<T extends { status: BookLoanStatus; dueDate: Date }>(loan: T, start: Date) {
  const status = loan.status === 'RETURNED' ? 'RETURNED' : loan.dueDate < start ? 'OVERDUE' : 'BORROWED';
  return { ...loan, status };
}

async function lockInventory(tx: Prisma.TransactionClient, id: string) {
  const [record] = await tx.$queryRaw<
    { totalCopies: number }[]
  >`SELECT "totalCopies" FROM "Book" WHERE id = ${id} FOR UPDATE`;
  if (!record) throw new BookError(404, 'Book not found.');
  const onLoan = await tx.bookLoan.count({ where: { bookId: id, ...active } });
  return { total: record.totalCopies, onLoan };
}

export function registerBookRoutes(app: Express, ctx: BookContext) {
  const { prisma, authMiddleware, requirePermission, validate, createAuditLog, logger } = ctx;
  const read = [authMiddleware, requirePermission('view_books')];
  const manage = [authMiddleware, requirePermission('manage_books')];

  function endpoint(handler: (req: Request, res: Response, user: JwtPayload) => Promise<void>): RequestHandler {
    return async (req, res) => {
      try {
        await handler(req, res, (req as Request & { user: JwtPayload }).user);
      } catch (error) {
        if (error instanceof BookError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        logger.error('Book catalog request failed', error);
        res.status(500).json({ error: 'The library could not process this request. Please try again.' });
      }
    };
  }

  function audit(req: Request, user: JwtPayload, action: string, id: string, description: string) {
    return createAuditLog(
      user.userId,
      user.email,
      action,
      'BOOK',
      id,
      description,
      req.ip,
      req.headers['user-agent'] || null,
      'SUCCESS',
    );
  }

  app.get(
    '/api/books',
    ...read,
    endpoint(async (req, res, user) => {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const contains = { contains: search, mode: 'insensitive' as const };
      const books = await prisma.book.findMany({
        where: search
          ? {
              OR: [
                { title: contains },
                { author: contains },
                { isbn: contains },
                { category: contains },
                { shelfLocation: contains },
                { language: contains },
              ],
            }
          : {},
        include: { _count: loanCount },
        omit: { description: !roleHasPermission(user.role, 'manage_books') },
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
      });
      res.json(books.map(inventory));
    }),
  );

  app.get(
    '/api/books/:id',
    ...read,
    endpoint(async (req, res, user) => {
      const manager = roleHasPermission(user.role, 'manage_books');
      const record = await prisma.book.findUnique({
        where: { id: req.params.id },
        include: { _count: loanCount, loans: manager ? { orderBy: { borrowedDate: 'desc' } } : false },
        omit: { description: !manager },
      });
      if (!record) throw new BookError(404, 'Book not found.');
      const start = schoolDayStart(schoolDateKey())!;
      res.json({ ...inventory(record), loans: record.loans?.map((loan) => effectiveLoan(loan, start)) });
    }),
  );

  app.post(
    '/api/books',
    ...manage,
    validate(bookSchemas.create),
    endpoint(async (req, res, user) => {
      const data: z.infer<typeof bookSchemas.create> = req.body;
      const created = await prisma.book.create({ data: { ...data, availableCopies: data.totalCopies } });
      await audit(
        req,
        user,
        'CREATE',
        created.id,
        `Book '${created.title}' added to catalog (${created.totalCopies} copies).`,
      );
      res.status(201).json(created);
    }),
  );

  app.put(
    '/api/books/:id',
    ...manage,
    validate(bookSchemas.update),
    endpoint(async (req, res, user) => {
      const { id } = req.params;
      const changes: z.infer<typeof bookSchemas.update> = req.body;
      const updated = await prisma.$transaction(async (tx) => {
        const { total, onLoan } = await lockInventory(tx, id);
        const copies = changes.totalCopies ?? total;
        if (copies < onLoan)
          throw new BookError(409, `${onLoan} copies are on loan. Return copies before reducing the total.`);
        return tx.book.update({ where: { id }, data: { ...changes, availableCopies: copies - onLoan } });
      });
      await audit(req, user, 'UPDATE', id, `Book '${updated.title}' updated.`);
      res.json(updated);
    }),
  );

  app.delete(
    '/api/books/:id',
    ...manage,
    endpoint(async (req, res, user) => {
      const { id } = req.params;
      await prisma.$transaction(async (tx) => {
        const { onLoan } = await lockInventory(tx, id);
        if (onLoan) throw new BookError(409, 'Return all copies before deleting this book.');
        await tx.book.delete({ where: { id } });
      });
      await audit(req, user, 'DELETE', id, `Book ID ${id} removed from catalog.`);
      res.json({ message: 'Book deleted successfully' });
    }),
  );

  app.post(
    '/api/books/:id/loans',
    ...manage,
    validate(bookSchemas.loan),
    endpoint(async (req, res, user) => {
      const { id } = req.params;
      const data: z.infer<typeof bookSchemas.loan> = req.body;
      const loan = await prisma.$transaction(async (tx) => {
        const { total, onLoan } = await lockInventory(tx, id);
        if (onLoan >= total)
          throw new BookError(409, 'All copies are on loan. Refresh this book to see current loans.');
        const created = await tx.bookLoan.create({
          data: {
            ...data,
            bookId: id,
            dueDate: new Date(data.dueDate),
            recordedById: user.userId,
            recordedByName: user.email,
          },
        });
        await tx.book.update({ where: { id }, data: { availableCopies: total - onLoan - 1 } });
        return created;
      });
      await audit(req, user, 'CHECKOUT', id, `Book checked out to '${loan.borrowerName}'.`);
      res.status(201).json(loan);
    }),
  );

  app.post(
    '/api/book-loans/:loanId/return',
    ...manage,
    endpoint(async (req, res, user) => {
      const id = req.params.loanId;
      const loan = await prisma.$transaction(async (tx) => {
        const record = await tx.bookLoan.findUnique({ where: { id }, select: { bookId: true } });
        if (!record) throw new BookError(404, 'Loan not found.');
        const { total, onLoan } = await lockInventory(tx, record.bookId);
        const [updated] = await tx.bookLoan.updateManyAndReturn({
          where: { id, ...active },
          data: { status: 'RETURNED', returnedDate: new Date() },
        });
        if (!updated) throw new BookError(409, 'This copy has already been returned.');
        await tx.book.update({
          where: { id: record.bookId },
          data: { availableCopies: Math.max(0, total - onLoan + 1) },
        });
        return updated;
      });
      await audit(req, user, 'RETURN', loan.bookId, `Book returned by '${loan.borrowerName}'.`);
      res.json(loan);
    }),
  );

  app.get(
    '/api/book-loans',
    ...manage,
    endpoint(async (req, res) => {
      const { status } = req.query;
      const start = schoolDayStart(schoolDateKey())!;
      let where: Prisma.BookLoanWhereInput;
      switch (status) {
        case undefined:
          where = {};
          break;
        case 'RETURNED':
          where = { status: 'RETURNED' };
          break;
        case 'ACTIVE':
          where = active;
          break;
        case 'OVERDUE':
          where = { ...active, dueDate: { lt: start } };
          break;
        case 'BORROWED':
          where = { ...active, dueDate: { gte: start } };
          break;
        default:
          throw new BookError(400, 'Choose a valid loan status.');
      }
      const loans = await prisma.bookLoan.findMany({
        where,
        include: {
          book: {
            select: {
              id: true,
              title: true,
              author: true,
              coverUrl: true,
              shelfLocation: true,
              isbn: true,
              category: true,
              language: true,
            },
          },
        },
        orderBy:
          status === 'ACTIVE' || status === 'OVERDUE' || status === 'BORROWED'
            ? [{ dueDate: 'asc' }, { borrowedDate: 'asc' }]
            : { borrowedDate: 'desc' },
      });
      res.json(loans.map((loan) => effectiveLoan(loan, start)));
    }),
  );
}
