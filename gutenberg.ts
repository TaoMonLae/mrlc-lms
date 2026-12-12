import type { Express, Request, RequestHandler } from 'express';
import type { Prisma, PrismaClient } from '@prisma/client';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import JSZip from 'jszip';
import sharp from 'sharp';
import { z } from 'zod';
import { cleanEbookTitle, findDuplicateEbookTitle, normalizedTitleForColumn } from './lib/ebookTitles';
import { roleHasPermission } from './shared/permissions';
import type { JwtPayload, createAuditLog, logger } from './server';

interface Deps {
  app: Express;
  prisma: PrismaClient;
  authMiddleware: RequestHandler;
  logger: typeof logger;
  createAuditLog: typeof createAuditLog;
  EBOOK_DIR: string;
  EBOOK_COVER_DIR: string;
  MAX_STANDARD_EBOOK_UPLOAD_BYTES: number;
}

const GUTENDEX_BASE = 'https://gutendex.com/books';
const positiveId = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().positive());
const searchParams = z.object({ q: z.string().trim().min(1).max(120), page: positiveId.default(1) });
const importParams = z.object({
  gutenbergId: positiveId,
  visibility: z.enum(['ALL', 'STUDENTS', 'TEACHERS_ONLY']).default('ALL'),
  downloadAllowed: z.boolean().default(true),
  category: z.string().trim().max(120).optional(),
});
const metadata = z.object({
  id: z.number().int().positive(),
  title: z.string().trim().min(1),
  authors: z.array(z.object({ name: z.string() })).default([]),
  languages: z.array(z.string()).default([]),
  subjects: z.array(z.string()).default([]),
  bookshelves: z.array(z.string()).default([]),
  formats: z.record(z.string(), z.string()),
  download_count: z.number().optional(),
  copyright: z.boolean().nullable(),
});
type GutendexBook = z.infer<typeof metadata>;

const GUTENBERG_CATEGORY_RULES: Array<[string, string]> = [
  ['science fiction', 'Science Fiction'],
  ['fantasy', 'Fantasy'],
  ['children', 'Children'],
  ['juvenile', 'Children'],
  ['history', 'History'],
  ['science', 'Science'],
  ['biography', 'Biography'],
  ['autobiography', 'Biography'],
  ['reference', 'Reference'],
  ['education', 'Education'],
  ['language', 'Language'],
  ['religion', 'Religion'],
  ['philosophy', 'Philosophy'],
  ['poetry', 'Poetry'],
  ['drama', 'Drama'],
  ['adventure', 'Adventure'],
  ['mystery', 'Mystery'],
  ['detective', 'Mystery'],
  ['fiction', 'Fiction'],
  ['literature', 'Literature'],
];

function inferGutenbergCategory(book: GutendexBook): string {
  const haystack = [...(book.subjects || []), ...(book.bookshelves || [])].join(' ').toLowerCase();
  for (const [needle, category] of GUTENBERG_CATEGORY_RULES) {
    if (haystack.includes(needle)) return category;
  }
  return 'Public Domain';
}

class ImportError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

function gutenbergFile(input: string | undefined) {
  if (!input) return null;
  try {
    const url = new URL(input);
    return ['https://www.gutenberg.org', 'https://gutenberg.org'].includes(url.origin) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function simplify(book: GutendexBook) {
  return {
    gutenbergId: book.id,
    title: cleanEbookTitle(book.title),
    author: book.authors.map((author) => author.name).join(', ') || null,
    languages: book.languages,
    subjects: book.subjects.slice(0, 6),
    category: inferGutenbergCategory(book),
    downloadCount: book.download_count,
    coverUrl: gutenbergFile(book.formats['image/jpeg']),
    hasEpub: book.copyright === false && !!gutenbergFile(book.formats['application/epub+zip']),
  };
}

async function catalogLookup(path: string) {
  const response = await fetch(GUTENDEX_BASE + path, { signal: AbortSignal.timeout(12000) });
  if (response.status === 404)
    throw new ImportError(404, 'This catalog entry is no longer available. Search again.');
  if (!response.ok) throw new ImportError(502, 'The Gutenberg catalog is unavailable. Try again later.');
  return response.json();
}

async function download(source: string, limit: number, timeout: number) {
  const signal = AbortSignal.timeout(timeout);
  let url = gutenbergFile(source);
  for (let redirects = 0; url && redirects <= 3; redirects++) {
    const response = await fetch(url, { redirect: 'manual', signal });
    if (response.status >= 300 && response.status < 400 && response.headers.has('location')) {
      await response.body?.cancel();
      url = gutenbergFile(new URL(response.headers.get('location')!, url).href);
      continue;
    }
    if (!response.ok || !response.body)
      throw new ImportError(502, 'Project Gutenberg could not provide the file. Try again later.');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      if (Number(response.headers.get('content-length')) > limit)
        throw new ImportError(413, 'The file exceeds the library size limit.');
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) throw new ImportError(413, 'The file exceeds the library size limit.');
        chunks.push(value);
      }
      return Buffer.concat(chunks, bytes);
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  throw new ImportError(502, 'The Gutenberg file link is unavailable.');
}

async function validateEpub(data: Buffer) {
  try {
    const archive = await JSZip.loadAsync(data);
    const size = (entry: JSZip.JSZipObject) =>
      (entry as JSZip.JSZipObject & { _data?: { uncompressedSize: number } })._data?.uncompressedSize || 0;
    const expanded = Object.values(archive.files).reduce((total, entry) => total + size(entry), 0);
    const mime = archive.file('mimetype');
    if (
      expanded <= 500 * 1024 * 1024 &&
      mime &&
      size(mime) <= 100 &&
      archive.file('META-INF/container.xml') &&
      (await mime.async('string')).trim() === 'application/epub+zip'
    )
      return;
  } catch {
    throw new ImportError(422, 'Project Gutenberg returned an unreadable EPUB.');
  }
  throw new ImportError(422, 'This file is not a supported EPUB.');
}

async function coverImage(source: string | null) {
  if (!source) return null;
  try {
    const image = await download(source, 5 * 1024 * 1024, 6000);
    return await sharp(image, { limitInputPixels: 16000000 })
      .resize({ width: 900, height: 1200, fit: 'inside', withoutEnlargement: true })
      .jpeg()
      .toBuffer();
  } catch {
    return null;
  }
}

async function checkDuplicate(db: Prisma.TransactionClient, originalName: string, title: string) {
  const imported = await db.ebook.findFirst({ where: { originalName }, select: { id: true } });
  if (imported) throw new ImportError(409, 'This edition is already in the E-Library.', 'ALREADY_IMPORTED');
  if (await findDuplicateEbookTitle(db, title))
    throw new ImportError(
      409,
      'A book with this title already exists. Check the E-Library before importing another edition.',
      'DUPLICATE_TITLE',
    );
}

const currentUser = (req: Request) => (req as Request & { user: JwtPayload }).user;

export function registerGutenbergRoutes(deps: Deps) {
  const {
    app,
    prisma,
    authMiddleware,
    logger,
    createAuditLog,
    EBOOK_DIR,
    EBOOK_COVER_DIR,
    MAX_STANDARD_EBOOK_UPLOAD_BYTES,
  } = deps;
  const manager: RequestHandler = (req, res, next) => {
    if (!roleHasPermission(currentUser(req).role, 'manage_ebooks')) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  };

  app.get('/api/admin/gutenberg/search', authMiddleware, manager, async (req, res) => {
    const params = searchParams.safeParse(req.query);
    if (!params.success) {
      res.status(400).json({ error: 'Enter a title or author (up to 120 characters) and a valid page.' });
      return;
    }
    try {
      const { q, page } = params.data;
      const data = z
        .object({ count: z.number(), next: z.string().nullish(), results: z.array(metadata) })
        .parse(
          await catalogLookup(
            '?search=' +
              encodeURIComponent(q) +
              '&copyright=false&mime_type=application%2Fepub%2Bzip&page=' +
              page,
          ),
        );
      const results = data.results.map(simplify).filter((book) => book.hasEpub);
      res.json({ count: data.count, hasNext: !!data.next, results });
    } catch (error) {
      if (error instanceof ImportError) res.status(error.status).json({ error: error.message });
      else {
        logger.error('Error searching Project Gutenberg', error);
        res.status(502).json({ error: 'Could not load the Gutenberg catalog. Please try again.' });
      }
    }
  });

  app.post('/api/admin/gutenberg/import', authMiddleware, manager, async (req, res) => {
    const params = importParams.safeParse(req.body);
    if (!params.success) {
      res.status(400).json({ error: 'Check the Gutenberg ID, audience and download settings.' });
      return;
    }
    const user = currentUser(req);
    const { gutenbergId, visibility, downloadAllowed, category } = params.data;
    const originalName = `gutenberg-${gutenbergId}.epub`;
    const pendingFiles: string[] = [];
    try {
      const book = metadata.parse(await catalogLookup('/' + gutenbergId));
      if (book.id !== gutenbergId)
        throw new ImportError(502, 'Gutenberg returned a different book. Search again.');
      const item = simplify(book);
      if (!item.hasEpub) throw new ImportError(422, 'This edition is not available for EPUB import.');
      await checkDuplicate(prisma, originalName, item.title);
      const epub = await download(book.formats['application/epub+zip'], MAX_STANDARD_EBOOK_UPLOAD_BYTES, 30000);
      await validateEpub(epub);
      const fileName = randomUUID() + '.epub';
      const filePath = path.join(EBOOK_DIR, fileName);
      pendingFiles.push(filePath);
      await fs.writeFile(filePath, epub, { flag: 'wx' });
      const cover = await coverImage(item.coverUrl);
      const coverName = randomUUID() + '.jpg';
      if (cover) {
        const coverPath = path.join(EBOOK_COVER_DIR, coverName);
        pendingFiles.push(coverPath);
        await fs.writeFile(coverPath, cover, { flag: 'wx' });
      }
      const ebook = await prisma.$transaction(
        async (tx) => {
          await checkDuplicate(tx, originalName, item.title);
          return tx.ebook.create({
            data: {
              title: item.title,
              titleLower: normalizedTitleForColumn(item.title),
              author: item.author,
              category: category || item.category,
              language: book.languages[0] || 'en',
              coverUrl: cover ? '/uploads/ebook-covers/' + coverName : null,
              format: 'EPUB',
              fileName,
              originalName,
              fileSize: epub.length,
              visibility,
              downloadAllowed,
              uploadedById: user.userId,
              uploadedByName: 'Project Gutenberg import',
            },
          });
        },
        { isolationLevel: 'Serializable' },
      );
      pendingFiles.length = 0;
      await createAuditLog(
        user.userId,
        user.email,
        'CREATE',
        'EBOOK',
        ebook.id,
        `Imported Project Gutenberg book ${gutenbergId}.`,
        req.ip,
        req.headers['user-agent'] || null,
        'SUCCESS',
      );
      res.status(201).json(ebook);
    } catch (error) {
      await Promise.allSettled(pendingFiles.map((file) => fs.unlink(file)));
      if (error instanceof ImportError) res.status(error.status).json({ error: error.message, code: error.code });
      else if ((error as { code?: string }).code === 'P2034')
        res.status(409).json({ error: 'The library changed during import. Check the E-Library and try again.' });
      else if (
        error instanceof z.ZodError ||
        error instanceof TypeError ||
        error instanceof SyntaxError ||
        (error as Error).name === 'TimeoutError'
      ) {
        res.status(502).json({ error: 'Could not retrieve this book from Project Gutenberg. Try again later.' });
      } else {
        logger.error('Error importing from Project Gutenberg', error);
        res.status(500).json({ error: 'Could not save this book. Please try again.' });
      }
    }
  });
}
