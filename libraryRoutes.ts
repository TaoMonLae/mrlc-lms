import { unlink } from 'node:fs/promises';
import path from 'node:path';
import type { Express, Request, RequestHandler } from 'express';
import type { LibraryResource, Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { asyncHandler } from './lib/asyncHandler';
import {
  isLibraryLink,
  isLibraryUpload,
  libraryAudiences,
  libraryFileFormat,
  libraryFormats,
} from './shared/libraryResources';
import { roleHasPermission } from './shared/permissions';
import type { JwtPayload, authMiddleware, createAuditLog, logger } from './server';

type LibraryContext = {
  authMiddleware: typeof authMiddleware;
  createAuditLog: typeof createAuditLog;
  logger: typeof logger;
  prisma: PrismaClient;
  getTeacherClassIds: (userId: string) => Promise<string[]>;
  uploadLibraryFile: RequestHandler;
  LIBRARY_FILE_DIR: string;
};

const input = z.object({
  title: z.string().trim().min(1, 'Enter a title.').max(250),
  description: z.string().trim().max(10000).nullish(),
  type: z.enum(Object.keys(libraryFormats)),
  visibility: z.enum(Object.keys(libraryAudiences)).optional(),
  classId: z.string().trim().max(100).nullish(),
  subjectId: z.string().trim().max(100).nullish(),
  externalUrl: z.string().trim().max(4096).nullish(),
});
const editInput = input.partial();
const filters = z.object({
  q: z.string().trim().max(150).optional(),
  type: input.shape.type.optional(),
  visibility: input.shape.visibility,
  mine: z.literal('1').optional(),
  cursor: z.string().max(100).optional(),
  paginated: z.literal('1').optional(),
});

export async function libraryScope(
  user: JwtPayload,
  prisma: PrismaClient,
  getTeacherClassIds: LibraryContext['getTeacherClassIds'],
): Promise<Prisma.LibraryResourceWhereInput> {
  if (user.externalLearner || !roleHasPermission(user.role, 'view_library')) return { id: { in: [] } };
  if (roleHasPermission(user.role, 'manage_library')) return {};
  if (user.role === 'TEACHER') {
    const ids = await getTeacherClassIds(user.userId);
    return {
      OR: [
        { uploadedById: user.userId },
        { visibility: { in: ['ALL', 'TEACHERS_ONLY'] }, OR: [{ classId: null }, { classId: { in: ids } }] },
      ],
    };
  }
  if (user.role === 'STUDENT') {
    const student = await prisma.student.findUnique({ where: { userId: user.userId }, select: { classId: true } });
    return {
      visibility: { in: ['ALL', 'STUDENTS'] },
      OR: [{ classId: null }, { classId: student?.classId ?? null }],
    };
  }
  return { visibility: 'ALL', classId: null };
}

const userOf = (req: Request) => (req as Request & { user: JwtPayload }).user;
const PAGE_SIZE = 50;
const selectOption = { id: true, name: true };

export function registerLibraryRoutes(app: Express, ctx: LibraryContext) {
  const {
    authMiddleware,
    prisma,
    getTeacherClassIds,
    createAuditLog,
    logger,
    uploadLibraryFile,
    LIBRARY_FILE_DIR,
  } = ctx;
  const scope = (req: Request) => libraryScope(userOf(req), prisma, getTeacherClassIds);
  const canRead: RequestHandler = (req, res, next) => {
    if (roleHasPermission(userOf(req).role, 'view_library')) next();
    else res.status(403).json({ error: 'You cannot view the library.' });
  };
  const canWrite: RequestHandler = (req, res, next) => {
    const { role } = userOf(req);
    if (roleHasPermission(role, 'manage_library') || roleHasPermission(role, 'manage_own_library')) next();
    else res.status(403).json({ error: 'You cannot manage library resources.' });
  };

  async function withLabels(resources: LibraryResource[]) {
    const classIds = resources.flatMap((r) => (r.classId ? [r.classId] : []));
    const subjectIds = resources.flatMap((r) => (r.subjectId ? [r.subjectId] : []));
    const [classes, subjects] = await Promise.all([
      classIds.length ? prisma.class.findMany({ where: { id: { in: classIds } }, select: selectOption }) : [],
      subjectIds.length
        ? prisma.subject.findMany({ where: { id: { in: subjectIds } }, select: selectOption })
        : [],
    ]);
    return resources.map((r) => ({
      ...r,
      className: classes.find((c) => c.id === r.classId)?.name ?? null,
      subjectName: subjects.find((s) => s.id === r.subjectId)?.name ?? null,
    }));
  }

  app.get(
    '/api/library',
    authMiddleware,
    canRead,
    asyncHandler(async (req, res) => {
      const parsed = filters.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ error: 'Check the library filters.' });
        return;
      }
      const { q, type, visibility, mine, cursor, paginated } = parsed.data;
      const clauses: Prisma.LibraryResourceWhereInput[] = [await scope(req)];
      if (q) {
        const contains = { contains: q.replace(/[\\_%]/g, '\\$&'), mode: 'insensitive' as const };
        clauses.push({
          OR: [{ title: contains }, { description: contains }, { author: contains }, { tags: { has: q } }],
        });
      }
      const rows = await prisma.libraryResource.findMany({
        where: { AND: clauses, type, visibility, uploadedById: mine ? userOf(req).userId : undefined },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: PAGE_SIZE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      const items = await withLabels(rows.slice(0, PAGE_SIZE));
      const nextCursor = rows.length > PAGE_SIZE ? items[PAGE_SIZE - 1].id : null;
      res.json(paginated || cursor != null ? { items, nextCursor } : items);
    }),
  );

  app.get(
    '/api/library/options',
    authMiddleware,
    canWrite,
    asyncHandler(async (req, res) => {
      const user = userOf(req);
      const ids = user.role === 'TEACHER' ? await getTeacherClassIds(user.userId) : null;
      const [classes, subjects] = await Promise.all([
        prisma.class.findMany({
          where: ids ? { id: { in: ids } } : {},
          select: selectOption,
          orderBy: { name: 'asc' },
        }),
        prisma.subject.findMany({ select: selectOption, orderBy: { name: 'asc' } }),
      ]);
      res.json({ classes, subjects });
    }),
  );

  app.get(
    '/api/library/:id',
    authMiddleware,
    canRead,
    asyncHandler(async (req, res) => {
      const row = await prisma.libraryResource.findFirst({ where: { id: req.params.id, AND: await scope(req) } });
      if (!row) {
        res.status(404).json({ error: 'Resource not found.' });
        return;
      }
      res.json((await withLabels([row]))[0]);
    }),
  );

  app.post(
    '/api/library/:id/download',
    authMiddleware,
    canRead,
    asyncHandler(async (req, res) => {
      const where = { id: req.params.id, AND: await scope(req) };
      const row = await prisma.libraryResource.findFirst({ where });
      if (!row || (!isLibraryUpload(row.externalUrl) && !isLibraryLink(row.externalUrl))) {
        res.status(404).json({ error: 'Resource unavailable.' });
        return;
      }
      const { downloadCount, lastDownloaded } = await prisma.libraryResource.update({
        where: { ...where, externalUrl: row.externalUrl },
        data: { downloadCount: { increment: 1 }, lastDownloaded: new Date() },
      });
      res.json({ url: row.externalUrl, downloadCount, lastDownloaded });
    }),
  );

  async function removeFile(url?: string | null) {
    if (!url || !isLibraryUpload(url)) return;
    try {
      const inUse = await prisma.libraryResource.findFirst({ where: { externalUrl: url }, select: { id: true } });
      if (!inUse) await unlink(path.join(LIBRARY_FILE_DIR, path.basename(url)));
    } catch (error) {
      logger.error('Could not remove library file', error);
    }
  }

  function audit(req: Request, row: LibraryResource, action: 'CREATE' | 'UPDATE' | 'DELETE') {
    const user = userOf(req);
    return createAuditLog(
      user.userId,
      user.email,
      action,
      'LIBRARY',
      row.id,
      row.title,
      req.ip,
      req.headers['user-agent'] || null,
      'SUCCESS',
    );
  }

  function editable(req: Request) {
    const { role, userId } = userOf(req);
    return prisma.libraryResource.findFirst({
      where: { id: req.params.id, uploadedById: roleHasPermission(role, 'manage_library') ? undefined : userId },
    });
  }

  const save = asyncHandler(async (req, res) => {
    const file = req.file;
    const upload = file ? '/uploads/library/' + file.filename : null;
    const fileOnly = req.route.path === '/api/library/:id/file';
    let saved = false;
    try {
      const user = userOf(req);
      const existing = req.params.id ? await editable(req) : null;
      if (req.params.id && !existing) {
        res.status(404).json({ error: 'Resource not found.' });
        return;
      }
      if (fileOnly && !file) {
        res.status(400).json({ error: 'Choose a file.' });
        return;
      }
      const parsed = (existing ? editInput : input).safeParse(fileOnly ? {} : req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0].message });
        return;
      }
      const data = parsed.data;
      const classId = data.classId === undefined ? existing?.classId : data.classId || null;
      const subjectId = data.subjectId === undefined ? existing?.subjectId : data.subjectId || null;
      if (classId && classId !== existing?.classId) {
        const allowed =
          user.role === 'TEACHER'
            ? (await getTeacherClassIds(user.userId)).includes(classId)
            : await prisma.class.findUnique({ where: { id: classId }, select: { id: true } });
        if (!allowed) {
          res.status(400).json({ error: 'Choose an available class.' });
          return;
        }
      }
      if (
        subjectId &&
        subjectId !== existing?.subjectId &&
        !(await prisma.subject.findUnique({ where: { id: subjectId }, select: { id: true } }))
      ) {
        res.status(400).json({ error: 'Choose an available subject.' });
        return;
      }
      const source = upload ?? (data.externalUrl === undefined ? existing?.externalUrl : data.externalUrl);
      if (
        (!upload && !(source === existing?.externalUrl && isLibraryUpload(source)) && !isLibraryLink(source)) ||
        (file && (!file.size || data.externalUrl))
      ) {
        res.status(400).json({ error: 'Choose a non-empty file or enter a valid HTTP or HTTPS link.' });
        return;
      }
      const changed = source !== existing?.externalUrl;
      const values = {
        title: data.title ?? existing!.title,
        type: (source && isLibraryUpload(source) && libraryFileFormat(source)) || data.type || existing!.type,
        description: data.description,
        visibility: data.visibility,
        classId,
        subjectId,
        externalUrl: source,
        ...(changed
          ? { fileSize: file?.size ?? null, mimeType: file?.mimetype ?? null, lastDownloaded: null }
          : {}),
      };
      const row = existing
        ? await prisma.libraryResource.update({
            where: { id: existing.id, externalUrl: existing.externalUrl },
            data: values,
          })
        : await prisma.libraryResource.create({
            data: {
              ...values,
              uploadedById: user.userId,
              uploadedByName: user.email,
              tags: [],
              subjectAreas: [],
              gradeLevels: [],
            },
          });
      saved = true;
      if (changed) await removeFile(existing?.externalUrl);
      await audit(req, row, existing ? 'UPDATE' : 'CREATE');
      if (fileOnly && file)
        res.json({
          url: row.externalUrl,
          originalName: file.originalname,
          size: file.size,
          mimeType: file.mimetype,
        });
      else res.status(existing ? 200 : 201).json(row);
    } finally {
      if (!saved && upload) await removeFile(upload);
    }
  });
  app.post('/api/library', authMiddleware, canWrite, uploadLibraryFile, save);
  app.put('/api/library/:id', authMiddleware, canWrite, uploadLibraryFile, save);
  app.put('/api/library/:id/file', authMiddleware, canWrite, uploadLibraryFile, save);

  app.delete(
    '/api/library/:id',
    authMiddleware,
    canWrite,
    asyncHandler(async (req, res) => {
      const row = await editable(req);
      if (!row) {
        res.status(404).json({ error: 'Resource not found.' });
        return;
      }
      await prisma.libraryResource.delete({ where: { id: row.id, externalUrl: row.externalUrl } });
      await removeFile(row.externalUrl);
      await audit(req, row, 'DELETE');
      res.json({ message: 'Resource deleted.' });
    }),
  );
}
