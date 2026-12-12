import type express from 'express';
import type { FocusSession, Prisma, PrismaClient } from '@prisma/client';
import crypto from 'node:crypto';
import { z } from 'zod';
import { asyncHandler } from './lib/asyncHandler';

type Identity = { userId: string; role: string; sessionId?: string; externalLearner?: boolean };
const identity = (req: express.Request) => (req as any).user as Identity;
const heartbeatBody = z.object({
  focused: z.boolean(),
  fullscreen: z.boolean(),
  presentationMode: z.enum(['KIOSK', 'FULLSCREEN', 'WEB_APP', 'BROWSER']).optional(),
});
const durationBody = z.union([
  z.strictObject({ deltaMinutes: z.union([z.literal(15), z.literal(-15)]), expectedEndsAt: z.iso.datetime() }),
  z.strictObject({ minutesRemaining: z.number().int().min(1).max(480) }),
]);
const releaseBody = z.strictObject({
  expectedEndsAt: z.iso.datetime().optional(),
  expectedReleaseRequestedAt: z.iso.datetime().nullable().optional(),
}).refine(body => (body.expectedEndsAt === undefined) === (body.expectedReleaseRequestedAt === undefined));
const watchBody = z.object({ sessionId: z.string().min(1).max(100), token: z.string().length(64).regex(/^[a-f0-9]+$/) });

function studentScope(user: Identity): Prisma.UserWhereInput {
  const scope: Prisma.UserWhereInput = { role: 'STUDENT', isActive: true, isExternalLearner: false };
  if (user.role === 'TEACHER') {
    scope.studentProfile = { class: { teachers: { some: { teacher: { userId: user.userId } } } } };
  }
  return scope;
}

export function registerFocusRoutes(app: express.Express, prisma: PrismaClient, auth: express.RequestHandler, watchSecret: string) {
  const db = prisma;
  const watchToken = (id: string) => crypto.createHmac('sha256', watchSecret).update(`mrlc-focus-watch:v1:${id}`).digest('hex');

  const studentOnly: express.RequestHandler = (req, res, next) => {
    const user = identity(req);
    if (!user.userId || user.role !== 'STUDENT' || user.externalLearner) return res.status(403).json({ error: 'School student account required' });
    if (!user.sessionId) return res.status(403).json({ error: 'Please sign in again to start a focus session' });
    next();
  };
  const staffOnly: express.RequestHandler = (req, res, next) => {
    const user = identity(req);
    if (!user.userId || user.externalLearner || !['TEACHER', 'ADMIN'].includes(user.role)) return res.status(403).json({ error: 'Teacher or administrator required' });
    next();
  };
  async function warnStaff(row: FocusSession, type: 'LMS_LOST_FOCUS' | 'FULLSCREEN_EXITED' | 'RELEASE_REQUESTED') {
    const learner = await prisma.user.findUnique({ where: { id: row.studentUserId, role: 'STUDENT', isActive: true, isExternalLearner: false },
      select: { firstName: true, lastName: true },
    });
    if (!learner) return;
    const assignedClass = { students: { some: { userId: row.studentUserId } } };
    const recipients = await prisma.user.findMany({
      where: { isActive: true, isExternalLearner: false, OR: [
        { role: 'ADMIN' },
        { role: 'TEACHER', teacherProfile: { classes: { some: { class: assignedClass } } } },
      ] },
      select: { id: true },
    });
    const name = [learner.firstName, learner.lastName].filter(Boolean).join(' ') || 'A student';
    const message = type === 'LMS_LOST_FOCUS' ? `${name}: LMS page lost focus.` : type === 'FULLSCREEN_EXITED' ? `${name} exited full screen.` : `${name} requested release.`;
    const bucket = Math.floor(Date.now() / (5 * 60_000));
    if (recipients.length) await prisma.notification.createMany({
      data: recipients.map(({ id: userId }) => ({ userId, type: 'FOCUS_WARNING', title: 'Student focus alert', message: `${message} Review the focus monitor.`, href: '/focus-monitor', sourceId: `focus:${row.id}:${type}:${bucket}` })),
      skipDuplicates: true,
    });
  }
  const serialise = (row: FocusSession) => ({
    id: row.id, startedAt: row.startedAt, endsAt: row.endsAt,
    lastHeartbeatAt: row.lastHeartbeatAt, isFocused: row.isFocused,
    isFullscreen: row.isFullscreen, presentationMode: row.presentationMode,
    releaseRequestedAt: row.releaseRequestedAt,
    releasedAt: row.releasedAt,
    status: row.releasedAt ? 'RELEASED' : row.endsAt <= new Date() ? 'COMPLETED' : 'ACTIVE',
  });

  app.post('/api/focus/session', auth, studentOnly, asyncHandler(async (req, res) => {
    const user = identity(req);
    const row = await db.$transaction(async (tx) => {
      const [account] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "User" WHERE "id" = ${user.userId}
        AND "role" = 'STUDENT' AND "isActive" AND NOT "isExternalLearner" FOR UPDATE
      `;
      if (!account) return null;
      const current = await tx.focusSession.findUnique({ where: { authSessionId: user.sessionId } });
      if (current) return current.studentUserId === user.userId ? current : null;
      // Re-signing in resumes the same assigned period instead of resetting its clock.
      const now = new Date();
      const [existing] = await tx.$queryRaw<FocusSession[]>`
        SELECT * FROM "FocusSession"
        WHERE "studentUserId" = ${user.userId} AND "releasedAt" IS NULL AND "endsAt" > ${now}
        ORDER BY "startedAt" DESC LIMIT 1 FOR UPDATE
      `;
      if (existing) return tx.focusSession.update({ where: { id: existing.id }, data: { authSessionId: user.sessionId } });
      return tx.focusSession.create({ data: { authSessionId: user.sessionId, studentUserId: user.userId, startedAt: now, endsAt: new Date(now.getTime() + 60 * 60_000) } });
    });
    if (!row) return res.status(403).json({ error: 'Focus session does not belong to this student' });
    res.json({ ...serialise(row), watchToken: watchToken(row.id) });
  }));

  app.get('/api/focus/session', auth, studentOnly, asyncHandler(async (req, res) => {
    const user = identity(req);
    const row = await db.focusSession.findUnique({ where: { authSessionId: user.sessionId, studentUserId: user.userId } });
    res.json(row ? { ...serialise(row), watchToken: watchToken(row.id) } : null);
  }));

  // Read-only bearer capability for a kiosk that has already authenticated the
  // student's session. It remains usable if the LMS page later clears its login.
  app.post('/api/focus/watch', asyncHandler(async (req, res) => {
    const parsed = watchBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid watch request' });
    const expected = Buffer.from(watchToken(parsed.data.sessionId), 'hex');
    const supplied = Buffer.from(parsed.data.token, 'hex');
    if (!crypto.timingSafeEqual(expected, supplied)) return res.status(403).json({ error: 'Invalid watch token' });
    const row = await db.focusSession.findUnique({ where: { id: parsed.data.sessionId } });
    if (!row || row.startedAt < new Date(Date.now() - 24 * 60 * 60_000)) return res.status(404).json({ error: 'Focus session not found' });
    res.json({ status: serialise(row).status });
  }));

  type StudentChange = { data: Prisma.FocusSessionUpdateInput; events: string[] };
  async function updateStudentSession(req: express.Request, res: express.Response, change: (row: FocusSession, now: Date) => StudentChange | null) {
    const user = identity(req);
    const result = await db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<FocusSession[]>`
        SELECT * FROM "FocusSession"
        WHERE "authSessionId" = ${user.sessionId} AND "studentUserId" = ${user.userId} FOR UPDATE
      `;
      if (!row) return null;
      const now = new Date();
      const update = !row.releasedAt && row.endsAt > now ? change(row, now) : null;
      if (!update) return { row, events: [] };
      const updated = await tx.focusSession.update({ where: { id: row.id }, data: update.data });
      if (update.events.length) await tx.focusEvent.createMany({ data: update.events.map((type) => ({ sessionId: row.id, type })) });
      return { row: updated, events: update.events };
    });
    if (!result) return res.status(404).json({ error: 'Focus session not found' });
    for (const type of result.events) {
      if (type === 'LMS_LOST_FOCUS' || type === 'FULLSCREEN_EXITED' || type === 'RELEASE_REQUESTED') {
        await warnStaff(result.row, type).catch(() => {});
      }
    }
    res.json(serialise(result.row));
  }

  app.post('/api/focus/heartbeat', auth, studentOnly, asyncHandler(async (req, res) => {
    const parsed = heartbeatBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid focus status' });
    const { focused } = parsed.data;
    // Older clients only send fullscreen. Keep accepting them during rollout.
    const presentationMode = parsed.data.presentationMode || (parsed.data.fullscreen ? 'FULLSCREEN' : 'BROWSER');
    const fullscreen = presentationMode === 'KIOSK' || presentationMode === 'FULLSCREEN';
    return updateStudentSession(req, res, (row, now) => {
      const events: string[] = [];
      if (row.isFocused !== focused) events.push(focused ? 'FOCUS_RETURNED' : 'LMS_LOST_FOCUS');
      if (row.isFullscreen !== fullscreen) events.push(fullscreen ? 'FULLSCREEN_ENTERED' : 'FULLSCREEN_EXITED');
      return { data: { lastHeartbeatAt: now, isFocused: focused, isFullscreen: fullscreen, presentationMode }, events };
    });
  }));

  app.post('/api/focus/release-request', auth, studentOnly, asyncHandler(async (req, res) => {
    return updateStudentSession(req, res, (row, now) => row.releaseRequestedAt ? null : {
      data: { releaseRequestedAt: now }, events: ['RELEASE_REQUESTED'],
    });
  }));

  app.get('/api/focus/monitor', auth, staffOnly, asyncHandler(async (req, res) => {
    const rows = await db.focusSession.findMany({
      where: { releasedAt: null, endsAt: { gt: new Date() }, student: studentScope(identity(req)) },
      orderBy: [{ releaseRequestedAt: { sort: 'asc', nulls: 'last' } }, { startedAt: 'desc' }, { id: 'asc' }],
      take: 250,
      include: {
        student: { select: { firstName: true, lastName: true, studentProfile: { select: { class: { select: { name: true } } } } } },
        events: { select: { id: true, type: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });
    res.json(rows.map((row) => ({ ...serialise(row), studentName: `${row.student.firstName} ${row.student.lastName}`.trim(), className: row.student.studentProfile?.class?.name || 'Unassigned', events: row.events })));
  }));

  type StaffAction = ({ type: 'time' } & z.infer<typeof durationBody>) | ({ type: 'release' | 'deny' } & z.infer<typeof releaseBody>);
  async function updateByStaff(req: express.Request, res: express.Response, action: StaffAction) {
    const user = identity(req);
    const where = { id: req.params.id, student: studentScope(user) };
    const row = await db.focusSession.findUnique({ where });
    if (!row) {
      const exists = await db.focusSession.findUnique({ where: { id: where.id }, select: { id: true } });
      if (!exists) return res.status(404).json({ error: 'Focus session not found' });
      return res.status(403).json({ error: 'You cannot manage this student' });
    }
    const now = new Date();
    if (row.releasedAt || row.endsAt <= now) return res.status(409).json({ error: 'Session has ended' });
    const stale = () => res.status(409).json({ error: 'This session changed. Refresh and try again.' });
    if ('expectedEndsAt' in action && action.expectedEndsAt && Date.parse(action.expectedEndsAt) !== row.endsAt.getTime()) return stale();
    if (action.type !== 'time' && action.expectedReleaseRequestedAt !== undefined && action.expectedReleaseRequestedAt !== (row.releaseRequestedAt?.toISOString() ?? null)) return stale();

    let data: Prisma.FocusSessionUncheckedUpdateManyInput;
    let event: string;
    if (action.type === 'time') {
      const endsAt = 'minutesRemaining' in action
        ? new Date(now.getTime() + action.minutesRemaining * 60_000)
        : new Date(row.endsAt.getTime() + action.deltaMinutes * 60_000);
      if (endsAt <= now) return res.status(409).json({ error: 'This would end the session. Use Release instead.' });
      if (endsAt.getTime() > now.getTime() + 480 * 60_000) return res.status(409).json({ error: 'A session can have at most 8 hours remaining.' });
      data = { endsAt };
      event = 'TIME_CHANGED';
    } else if (action.type === 'release') {
      data = { releasedAt: now, approvedById: user.userId, releaseRequestedAt: null };
      event = 'RELEASE_APPROVED';
    } else {
      if (!row.releaseRequestedAt) return res.status(409).json({ error: 'No pending release request' });
      data = { releaseRequestedAt: null };
      event = 'RELEASE_DENIED';
    }

    const updated = await db.$transaction(async (tx) => {
      if (data.endsAt instanceof Date && data.endsAt.getTime() <= Date.now()) return null;
      const [changed] = await tx.focusSession.updateManyAndReturn({
        where: { ...where, releasedAt: null, endsAt: { equals: row.endsAt, gt: new Date() }, releaseRequestedAt: row.releaseRequestedAt },
        data,
      });
      if (changed) await tx.focusEvent.create({ data: { sessionId: row.id, type: event } });
      return changed;
    });
    if (!updated) return stale();
    res.json(serialise(updated));
  }

  app.patch('/api/focus/sessions/:id/time', auth, staffOnly, asyncHandler(async (req, res) => {
    const parsed = durationBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Adjust by 15 minutes or set 1 to 480 minutes remaining.' });
    return updateByStaff(req, res, { type: 'time', ...parsed.data });
  }));

  for (const type of ['release', 'deny'] as const) {
    app.post(`/api/focus/sessions/:id/${type}`, auth, staffOnly, asyncHandler(async (req, res) => {
      const parsed = releaseBody.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: 'Invalid release details' });
      return updateByStaff(req, res, { type, ...parsed.data });
    }));
  }
}
