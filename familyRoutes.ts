import type { Express, Request, RequestHandler, Response } from "express";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { notificationService } from "./lib/notifications";
import { buildStudentParticipation } from "./lib/participation";
import { participationRange, publicParticipation } from "./participationRoutes";
import {
  absenceTypeLabel, attendanceWindow, dateRangeLabel, DAY_MS, daysFrom, familyAccess, fullName, klDayKey, learnerName, learnerNameSelect,
  shortDate, todayUtc, toExamResults, toFamilyFees, toStudyDays, toTeacherRoster, toTimetableSlots, utcDay,
} from "./lib/familyPortal";
import { addDaysToKey, closesClass, closureOn, occursOnDateKey, toDateKey } from "./shared/timetableCalendar";

type SessionUser = { userId: string; role: string };

const ABSENCE_EMAIL_HOLD_MS = 30 * 60 * 1000;
const APP_URL = (process.env.APP_URL || "http://localhost:8000").replace(/\/$/, "");
const STAFF_ROLES = ["ADMIN", "STAFF"];

// ── Input schemas ────────────────────────────────────────────────────────

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuid = z.string().uuid();
const messageInput = z.object({
  studentId: uuid,
  topic: z.enum(["ATTENDANCE", "LEARNING", "FEES", "WELLBEING", "OTHER"]),
  body: z.string().trim().min(5).max(2000),
});
const version = z.string().datetime().transform(value => new Date(value)).nullable();
const replyInput = z.object({ reply: z.string().trim().min(2).max(2000), expectedRepliedAt: version.optional() });
const readInput = z.object({
  studentId: uuid,
  replies: z.array(z.object({ id: uuid, repliedAt: version })).min(1).max(200),
});
const absenceInput = z.object({
  studentId: uuid,
  type: z.enum(["ILLNESS", "MEDICAL", "FAMILY", "TRAVEL", "HOME_VISIT", "OTHER"]),
  startDate: isoDate,
  endDate: isoDate,
  reason: z.string().trim().min(3).max(1000),
});
const acknowledgeInput = z.object({ staffNote: z.string().trim().max(1000).optional(), markExcused: z.boolean().optional() });
const consentInput = z.object({
  scopes: z.array(z.enum(["LEARNING", "ATTENDANCE", "FEES"])).max(3),
  note: z.string().trim().min(3).max(500),
  expectedConsentAt: version.optional(),
});
const preferenceInput = z.object({ emailEnabled: z.boolean() });

// ── Request plumbing ─────────────────────────────────────────────────────

/** Thrown inside a handler to answer with a specific status and message. */
class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, message);
  return result.data;
}

/**
 * Wrap a handler so HttpErrors become their response, a missing Prisma record
 * becomes 404 when `notFound` is given, and anything else is logged as a 500.
 */
function handle(failure: { log: string; message: string; notFound?: string }, handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (error: any) {
      if (error instanceof HttpError) { res.status(error.status).json({ error: error.message }); return; }
      if (failure.notFound && error?.code === "P2025") { res.status(404).json({ error: failure.notFound }); return; }
      console.error(failure.log, error);
      res.status(500).json({ error: failure.message });
    }
  };
}

const sessionUser = (req: Request) => (req as any).user as SessionUser;

// ── Absence alerts (called when attendance is saved) ─────────────────────

/**
 * Alert families when today's attendance marks their learner absent, and
 * withdraw an alert that is still queued if the mark is corrected. Email is
 * held briefly so a quick correction never reaches the family.
 */
export async function notifyFamiliesOfAbsences(prisma: PrismaClient, records: { studentId: string; status: string }[], dateKey: string) {
  if (!records.length || dateKey !== klDayKey(new Date())) return;
  const day = utcDay(dateKey);
  if (!day) return;
  const sourceId = (studentId: string) => `family-absence:${studentId}:${dateKey}`;
  const absentIds = [...new Set(records.filter((rec) => rec.status === "ABSENT").map((rec) => rec.studentId))];
  const otherIds = [...new Set(records.filter((rec) => rec.status !== "ABSENT").map((rec) => rec.studentId))].filter((id) => !absentIds.includes(id));

  if (otherIds.length) await retractAbsenceAlerts(prisma, otherIds, day, sourceId);
  if (!absentIds.length) return;

  const links = await prisma.guardianStudentLink.findMany({
    where: { studentId: { in: absentIds } },
    select: {
      guardianUserId: true, studentId: true, learnerConsentScopes: true, learnerConsentAt: true,
      student: { select: { dateOfBirth: true, ...learnerNameSelect } },
    },
  });
  if (!links.length) return;
  const covered = await prisma.familyAbsenceNotice.findMany({
    where: { studentId: { in: absentIds }, status: { not: "CANCELLED" }, startDate: { lte: day }, endDate: { gte: day } },
    select: { studentId: true },
  });
  const explained = new Set(covered.map((row) => row.studentId));
  const service = notificationService(prisma as any, APP_URL);
  for (const link of links) {
    if (explained.has(link.studentId)) continue;
    if (!familyAccess(link.student.dateOfBirth, link).scopes.includes("ATTENDANCE")) continue;
    const name = learnerName(link.student);
    const notification = await service.ensure({
      userId: link.guardianUserId, type: "FAMILY_ABSENCE_RECORDED",
      title: `${name} was marked absent today`,
      message: `Attendance for ${shortDate(day)} shows ${name} as absent. If you know the reason, report it in the Family Portal.`,
      href: `/family?student=${link.studentId}&view=attendance`,
      sourceId: sourceId(link.studentId),
    });
    if (notification) {
      await prisma.emailOutbox.updateMany({
        where: { dedupeKey: `notification:${notification.id}`, status: "QUEUED", attempts: 0 },
        data: { nextAttemptAt: new Date(Date.now() + ABSENCE_EMAIL_HOLD_MS) },
      });
    }
  }
}

async function retractAbsenceAlerts(prisma: Prisma.TransactionClient, studentIds: string[], day: Date, sourceId: (studentId: string) => string) {
  const stillAbsent = await prisma.attendance.findMany({
    where: { studentId: { in: studentIds }, status: "ABSENT", date: attendanceWindow(day) },
    select: { studentId: true },
  });
  const keep = new Set(stillAbsent.map((row) => row.studentId));
  const retract = studentIds.filter((id) => !keep.has(id)).map(sourceId);
  if (!retract.length) return;
  const sent = await prisma.notification.findMany({ where: { sourceId: { in: retract } }, select: { id: true } });
  if (!sent.length) return;
  await prisma.emailOutbox.deleteMany({ where: { status: "QUEUED", dedupeKey: { in: sent.map((row) => `notification:${row.id}`) } } });
  await prisma.notification.deleteMany({ where: { id: { in: sent.map((row) => row.id) } } });
}

// ── Routes ───────────────────────────────────────────────────────────────

export function registerFamilyRoutes(app: Express, prisma: PrismaClient, authMiddleware: RequestHandler) {
  const notify = () => notificationService(prisma as any, APP_URL);

  /** Recheck the live account, not just the token, before any family data leaves the server. */
  const requireAccount = (roles: string[], text: { wrongRole: string; unavailable: string; log: string; failure: string }): RequestHandler =>
    async (req, res, next) => {
      const jwtUser = sessionUser(req);
      if (!roles.includes(jwtUser.role)) {
        res.status(403).json({ error: text.wrongRole });
        return;
      }
      try {
        const user = await prisma.user.findUnique({ where: { id: jwtUser.userId }, select: { role: true, isActive: true } });
        if (!user?.isActive || !roles.includes(user.role)) {
          res.status(403).json({ error: text.unavailable });
          return;
        }
        next();
      } catch (error) {
        console.error(text.log, error);
        res.status(500).json({ error: text.failure });
      }
    };

  const guardian = [authMiddleware, requireAccount(["GUARDIAN"], {
    wrongRole: "Family Portal access only", unavailable: "Guardian account is unavailable",
    log: "Family account verification failed", failure: "Unable to verify family account",
  })];
  const staff = [authMiddleware, requireAccount(STAFF_ROLES, {
    wrongRole: "School staff access only", unavailable: "School staff access only",
    log: "Family inbox verification failed", failure: "Unable to verify staff account",
  })];

  const staffName = async (userId: string) => {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true } });
    return fullName(user) || "MRLC staff";
  };

  /** The learner, only if this guardian is linked to them; otherwise a 404 that reveals nothing. */
  const linkedStudent = async (guardianUserId: string, studentId: string) => {
    if (!uuid.safeParse(studentId).success) throw new HttpError(404, "Linked learner not found");
    const link = await prisma.guardianStudentLink.findUnique({
      where: { guardianUserId_studentId: { guardianUserId, studentId } },
      select: {
        learnerConsentScopes: true, learnerConsentAt: true,
        student: {
          select: {
            id: true, userId: true, studentCode: true, preferredName: true, classId: true, dateOfBirth: true,
            profilePhotoUrl: true, status: true, boardingType: true,
            user: { select: { firstName: true, lastName: true } },
            class: { select: { name: true, level: true } },
          },
        },
      },
    });
    if (!link) throw new HttpError(404, "Linked learner not found");
    return { ...link.student, access: familyAccess(link.student.dateOfBirth, link) };
  };
  type LinkedStudent = Awaited<ReturnType<typeof linkedStudent>>;

  const canSeeClass = async (user: SessionUser, classId: string) => {
    if (STAFF_ROLES.includes(user.role)) return true;
    if (user.role !== "TEACHER") return false;
    const teacher = await prisma.teacher.findUnique({ where: { userId: user.userId }, select: { id: true } });
    if (!teacher) return false;
    const [assigned, scheduled] = await Promise.all([
      prisma.classTeacher.count({ where: { classId, teacherId: teacher.id } }),
      prisma.timetableEntry.count({ where: { classId, OR: [{ teacherId: teacher.id }, { substituteTeacherId: teacher.id }] } }),
    ]);
    return assigned + scheduled > 0;
  };

  /** Run the query only when the learner shares that scope; otherwise an empty list. */
  const when = <T>(allowed: boolean, query: () => Promise<T[]>): Promise<T[]> => (allowed ? query() : Promise.resolve([]));

  /** Everything the portal shows for one learner, limited to what the learner shares. */
  async function loadOverview(student: LinkedStudent, guardianUserId: string) {
    const { scopes } = student.access;
    const learning = scopes.includes("LEARNING");
    const attendanceOk = scopes.includes("ATTENDANCE");
    const feesOk = scopes.includes("FEES");
    const { classId, userId } = student;
    const now = new Date();
    const today = todayUtc();
    const activitySince = daysFrom(now, -14);

    const [
      attendance, homework, grades, feePayments, openAssignments, announcements, unreadReplies, schoolProfile,
      readiness, attempts, timetable, events, classTeachers, xpEvents, videoEvents, submissions, absences, preference, account, calendarEntries,
    ] = await Promise.all([
      when(attendanceOk, () => prisma.attendance.findMany({
        where: { studentId: student.id, timetableEntryId: null, date: { gte: daysFrom(now, -92) } },
        select: { id: true, date: true, status: true, remarks: true },
        orderBy: { date: "desc" }, take: 200,
      })),
      when(learning && !!classId, () => prisma.homework.findMany({
        where: { classId: classId!, dueDate: { gte: daysFrom(now, -30) } },
        select: {
          id: true, title: true, dueDate: true, status: true,
          subject: { select: { name: true } },
          submissions: { where: { studentId: student.id }, select: { status: true, score: true, feedback: true, markedAt: true }, take: 1 },
        },
        orderBy: { dueDate: "asc" }, take: 40,
      })),
      when(learning, () => prisma.grade.findMany({
        where: { studentId: student.id, marks: { not: null } },
        select: {
          id: true, marks: true, comment: true, createdAt: true,
          gradeItem: { select: { title: true, maxMarks: true, date: true, subject: { select: { name: true } } } },
        },
        orderBy: { createdAt: "desc" }, take: 12,
      })),
      when(feesOk, () => prisma.feePayment.findMany({
        where: { studentId: student.id },
        select: { id: true, description: true, amount: true, paidAmount: true, status: true, dueDate: true, paidDate: true, receiptNumber: true, currency: true },
        orderBy: { dueDate: "desc" },
      })),
      when(feesOk, () => prisma.feeAssignment.findMany({
        where: { studentId: student.id, feePayment: null, status: { notIn: ["PAID", "WAIVED"] } },
        select: { id: true, totalAmount: true, outstandingAmount: true, status: true, dueDate: true, feeItem: { select: { name: true, currency: true } } },
        orderBy: { dueDate: "asc" },
      })),
      prisma.announcement.findMany({
        where: {
          status: "ACTIVE",
          OR: [{ expiresAt: null }, { expiresAt: { gte: now } }],
          AND: [{ OR: [{ audience: "ALL" }, ...(classId ? [{ audience: "CLASS", classId }] : [])] }],
        },
        select: { id: true, title: true, body: true, pinned: true, createdAt: true, audience: true, className: true },
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], take: 10,
      }),
      prisma.familyMessage.count({ where: { guardianUserId, studentId: student.id, status: "ANSWERED", guardianReadAt: null } }),
      prisma.schoolProfile.findFirst({ select: { currency: true } }),
      when(learning, () => prisma.gedReadiness.findMany({
        where: { studentId: student.id },
        select: { subject: true, status: true, note: true, updatedAt: true },
      })),
      when(learning, () => prisma.examAttempt.findMany({
        where: { studentId: student.id, isCompleted: true, score: { not: null } },
        select: {
          id: true, score: true, state: true, isCompleted: true, completedAt: true, submittedAt: true,
          gradingStatus: true, invalidatedAt: true, frozenContent: true,
          exam: {
            select: {
              title: true, type: true, totalMarks: true, passMark: true,
              subject: { select: { name: true } },
              resultPolicy: { select: { releaseMode: true, releaseAt: true, showScore: true, showPassFail: true } },
            },
          },
        },
        orderBy: { completedAt: "desc" }, take: 30,
      })),
      when(!!classId, () => prisma.timetableEntry.findMany({
        where: {
          classId: classId!, scheduleType: "CLASS", status: { not: "CANCELLED" },
          OR: [
            // Weekly classes for the timetable, plus any one-time class held today.
            { eventDate: null, OR: [{ effectiveUntil: null }, { effectiveUntil: { gte: today } }] },
            { eventDate: { gte: today, lt: daysFrom(today, 1) } },
          ],
        },
        select: {
          id: true, dayOfWeek: true, startTime: true, endTime: true, subjectName: true, teacherName: true, substituteTeacherName: true, room: true, status: true,
          classId: true, scheduleType: true, recurrence: true, eventDate: true, effectiveFrom: true, effectiveUntil: true,
        },
        orderBy: [{ startTime: "asc" }], take: 80,
      })),
      prisma.academicCalendarEvent.findMany({
        where: {
          audience: { in: ["ALL", "STUDENTS"] },
          OR: [{ startDate: { gte: today, lte: daysFrom(today, 60) } }, { startDate: { lt: today }, endDate: { gte: today } }],
        },
        select: { id: true, title: true, eventType: true, startDate: true, endDate: true, location: true, notes: true },
        orderBy: { startDate: "asc" }, take: 12,
      }),
      when(!!classId, () => prisma.classTeacher.findMany({
        where: { classId: classId! },
        select: { teacher: { select: { id: true, specialization: true, user: { select: { firstName: true, lastName: true, isActive: true } } } } },
      })),
      when(learning && !!userId, () => prisma.languageQuestXpEvent.findMany({
        where: { userId: userId!, occurredAt: { gte: activitySince } },
        select: { occurredAt: true }, take: 500,
      })),
      when(learning && !!userId, () => prisma.videoProgress.findMany({
        where: { userId: userId!, lastWatchedAt: { gte: activitySince } },
        select: { lastWatchedAt: true }, take: 200,
      })),
      when(learning, () => prisma.homeworkSubmission.findMany({
        where: { studentId: student.id, submittedAt: { gte: activitySince } },
        select: { submittedAt: true }, take: 200,
      })),
      prisma.familyAbsenceNotice.findMany({
        where: { guardianUserId, studentId: student.id, endDate: { gte: daysFrom(today, -60) } },
        orderBy: { startDate: "desc" }, take: 20,
      }),
      prisma.notificationPreference.findUnique({ where: { userId: guardianUserId }, select: { emailEnabled: true } }),
      prisma.user.findUnique({ where: { id: guardianUserId }, select: { email: true } }),
      prisma.timetableEntry.findMany({
        where: {
          status: { not: "CANCELLED" },
          scheduleType: { in: ["HOLIDAY", "SPECIAL_EVENT", "EXAM"] },
          OR: [{ classId: null }, ...(classId ? [{ classId }] : [])],
          AND: [{ OR: [{ eventDate: null }, { eventDate: { gte: today, lte: daysFrom(today, 60) } }] }],
        },
        select: {
          id: true, classId: true, scheduleType: true, status: true, dayOfWeek: true, startTime: true, recurrence: true,
          eventDate: true, effectiveFrom: true, effectiveUntil: true, notes: true, subjectName: true, room: true,
        },
        take: 200,
      }),
    ]);
    const todayKey = klDayKey(now);
    const closedToday = closureOn(calendarEntries, todayKey, classId);
    const horizonKey = addDaysToKey(todayKey, 60);
    const timetableEvents = calendarEntries.flatMap((entry) => {
      const key = toDateKey(entry.eventDate);
      if (!key || key < todayKey || key > horizonKey) return [];
      const title = entry.scheduleType === "HOLIDAY" ? entry.notes?.trim() || "School holiday"
        : entry.scheduleType === "EXAM" ? `${entry.subjectName || "Class"} exam`
        : entry.notes?.trim() || "Special event";
      return [{
        id: `timetable-${entry.id}`, title,
        eventType: entry.scheduleType === "HOLIDAY" ? "HOLIDAY" : entry.scheduleType === "EXAM" ? "EXAM" : "SCHOOL",
        startDate: new Date(`${key}T00:00:00.000Z`), endDate: null, location: entry.room,
        notes: entry.scheduleType === "EXAM" ? entry.notes : null,
      }];
    });
    const schoolDates = [...events, ...timetableEvents]
      .sort((first, second) => new Date(first.startDate).getTime() - new Date(second.startDate).getTime())
      .slice(0, 12);

    const participationWindow = participationRange({});
    const participation = learning
      ? publicParticipation(await buildStudentParticipation(prisma, student.id, participationWindow.from, participationWindow.to))
      : null;
    return {
      student: {
        id: student.id,
        name: learnerName(student),
        studentCode: student.studentCode,
        className: student.class?.name ?? null, level: student.class?.level ?? null,
        boarding: student.boardingType === "BOARDING",
        hasLmsAccount: Boolean(userId),
      },
      access: { basis: student.access.basis, scopes, adultFrom: student.access.adultFrom },
      alerts: { emailEnabled: Boolean(preference?.emailEnabled), email: account?.email ?? null },
      asOf: now.toISOString(),
      today: klDayKey(now),
      attendance,
      homework: homework.map((item) => ({
        id: item.id, title: item.title, dueDate: item.dueDate, status: item.status,
        subject: item.subject?.name ?? null, submission: item.submissions[0] ?? null,
      })),
      grades: grades.map((grade) => ({
        id: grade.id, title: grade.gradeItem.title, subject: grade.gradeItem.subject?.name ?? null,
        marks: grade.marks, maxMarks: grade.gradeItem.maxMarks, comment: grade.comment,
        date: grade.gradeItem.date,
      })),
      readiness,
      examResults: toExamResults(attempts, now.getTime()),
      timetable: toTimetableSlots(timetable).map((slot, index) => {
        const entry = timetable[index];
        // A holiday closes weekly classes; a one-time class set for that day still runs.
        const closed = Boolean(closedToday) && closesClass(entry);
        return { ...slot, oneTime: Boolean(toDateKey(entry.eventDate)), runsToday: !closed && occursOnDateKey(entry, todayKey) };
      }),
      closedToday: closedToday ? closedToday.notes?.trim() || "School holiday" : null,
      events: schoolDates,
      teachers: toTeacherRoster(classTeachers, timetable.filter((entry) => !toDateKey(entry.eventDate))),
      studyDays: toStudyDays({
        lessons: xpEvents.map((event) => event.occurredAt),
        videos: videoEvents.map((event) => event.lastWatchedAt),
        homework: submissions.map((submission) => submission.submittedAt),
      }),
      absences,
      participation,
      fees: toFamilyFees(feePayments, openAssignments, schoolProfile?.currency || "MYR"),
      announcements,
      unreadReplies,
    };
  }

  // Guardian: learners and overview

  app.get("/api/family/students", ...guardian, handle({ log: "Family learners failed", message: "Unable to load linked learners" }, async (req, res) => {
    const guardianUserId = sessionUser(req).userId;
    const [links, unread] = await Promise.all([
      prisma.guardianStudentLink.findMany({
        where: { guardianUserId },
        select: { student: { select: { id: true, profilePhotoUrl: true, class: { select: { name: true, level: true } }, ...learnerNameSelect } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.familyMessage.groupBy({
        by: ["studentId"],
        where: { guardianUserId, status: "ANSWERED", guardianReadAt: null },
        _count: { _all: true },
      }),
    ]);
    const unreadBy = new Map(unread.map((row) => [row.studentId, row._count._all]));
    res.json(links.map(({ student }) => ({
      id: student.id,
      name: learnerName(student),
      className: student.class?.name ?? null,
      level: student.class?.level ?? null,
      profilePhotoUrl: student.profilePhotoUrl,
      unreadReplies: unreadBy.get(student.id) ?? 0,
    })));
  }));

  app.get("/api/family/students/:studentId/overview", ...guardian, handle({ log: "Family overview failed", message: "Unable to load family overview" }, async (req, res) => {
    const guardianUserId = sessionUser(req).userId;
    const student = await linkedStudent(guardianUserId, req.params.studentId);
    res.json(await loadOverview(student, guardianUserId));
  }));

  app.put("/api/family/preferences", ...guardian, handle({ log: "Family preferences failed", message: "Unable to save alert settings" }, async (req, res) => {
    const { emailEnabled } = parse(preferenceInput, req.body, "Choose whether to receive email alerts");
    const userId = sessionUser(req).userId;
    res.json(await prisma.notificationPreference.upsert({
      where: { userId },
      update: { emailEnabled, inAppEnabled: true },
      create: { userId, emailEnabled, inAppEnabled: true },
      select: { emailEnabled: true },
    }));
  }));

  // Guardian: messages

  app.get("/api/family/messages", ...guardian, handle({ log: "Family messages failed", message: "Unable to load messages" }, async (req, res) => {
    const guardianUserId = sessionUser(req).userId;
    const studentId = String(req.query.studentId || "");
    await linkedStudent(guardianUserId, studentId);
    const where = { guardianUserId, studentId };
    const recent = await prisma.familyMessage.findMany({ where, orderBy: { createdAt: "desc" }, take: 100 });
    const olderUnread = recent.length < 100 ? [] : await prisma.familyMessage.findMany({
      where: { ...where, status: "ANSWERED", guardianReadAt: null, id: { notIn: recent.map(item => item.id) } },
      orderBy: { repliedAt: "desc" }, take: 100,
    });
    res.json([...olderUnread, ...recent]);
  }));

  app.post("/api/family/messages", ...guardian, handle({ log: "Family message send failed", message: "Unable to send message" }, async (req, res) => {
    const input = parse(messageInput, req.body, "Choose a topic and enter a message of 5 to 2000 characters");
    const guardianUserId = sessionUser(req).userId;
    await linkedStudent(guardianUserId, input.studentId);
    res.status(201).json(await prisma.familyMessage.create({ data: { ...input, guardianUserId } }));
  }));

  app.post("/api/family/messages/read", ...guardian, handle({ log: "Family message read failed", message: "Unable to update messages" }, async (req, res) => {
    const { studentId, replies } = parse(readInput, req.body, "Choose a learner and the replies you received");
    const guardianUserId = sessionUser(req).userId;
    const student = await linkedStudent(guardianUserId, studentId);
    const unread = { guardianUserId, studentId: student.id, status: "ANSWERED", guardianReadAt: null };
    const result = await prisma.familyMessage.updateMany({
      where: { ...unread, OR: replies },
      data: { guardianReadAt: new Date() },
    });
    res.json({ updated: result.count, remaining: await prisma.familyMessage.count({ where: unread }) });
  }));

  // Guardian: absence notices

  app.post("/api/family/absences", ...guardian, handle({ log: "Family absence notice failed", message: "Unable to send absence notice" }, async (req, res) => {
    const input = parse(absenceInput, req.body, "Choose a reason, the first and last day, and add a short note");
    const startDate = utcDay(input.startDate);
    const endDate = utcDay(input.endDate);
    const today = todayUtc();
    if (!startDate || !endDate) throw new HttpError(400, "Enter valid dates");
    if (endDate < startDate) throw new HttpError(400, "The last day must be on or after the first day");
    if (startDate < daysFrom(today, -14)) throw new HttpError(400, "Absences older than 14 days must be explained to the office directly");
    if (startDate > daysFrom(today, 120) || endDate.getTime() - startDate.getTime() >= 60 * DAY_MS) {
      throw new HttpError(400, "Notices can cover up to 60 days and start within the next 4 months");
    }

    const guardianUserId = sessionUser(req).userId;
    const student = await linkedStudent(guardianUserId, input.studentId);
    const notice = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Student" WHERE id = ${student.id} FOR UPDATE`;
      const overlap = await tx.familyAbsenceNotice.findFirst({
        where: { studentId: student.id, status: { not: "CANCELLED" }, startDate: { lte: endDate }, endDate: { gte: startDate } },
        select: { id: true },
      });
      if (overlap) throw new HttpError(409, "A notice already covers some of these days. Cancel it first or message the office.");
      return tx.familyAbsenceNotice.create({
        data: { guardianUserId, studentId: student.id, type: input.type, startDate, endDate, reason: input.reason },
      });
    });
    if (student.classId) {
      const teachers = await prisma.classTeacher.findMany({ where: { classId: student.classId }, select: { teacher: { select: { userId: true } } } });
      const name = learnerName(student);
      for (const userId of new Set(teachers.map((row) => row.teacher.userId).filter((id): id is string => !!id))) {
        await notify().ensure({
          userId, type: "CLASS_FAMILY_NOTICE",
          title: `Absence notice: ${name}`,
          message: `${name} (${student.class?.name || "your class"}) will be away ${dateRangeLabel(startDate, endDate)} for ${absenceTypeLabel[notice.type]}. It shows next to their name when you take attendance.`,
          href: "/teacher/attendance", sourceId: `family-notice:${notice.id}`,
        }).catch((error) => console.error("Teacher notice alert failed", error));
      }
    }
    res.status(201).json(notice);
  }));

  app.post("/api/family/absences/:id/cancel", ...guardian, handle({ log: "Family absence cancel failed", message: "Unable to cancel notice" }, async (req, res) => {
    const notice = await prisma.familyAbsenceNotice.findFirst({ where: { id: String(req.params.id), guardianUserId: sessionUser(req).userId } });
    if (!notice) throw new HttpError(404, "Notice not found");
    await linkedStudent(notice.guardianUserId, notice.studentId);
    const [cancelled] = await prisma.familyAbsenceNotice.updateManyAndReturn({
      where: { id: notice.id, status: "SUBMITTED", startDate: { gte: todayUtc() } }, data: { status: "CANCELLED" },
    });
    if (!cancelled) throw new HttpError(409, "This notice can no longer be cancelled here. Please message the office.");
    res.json(cancelled);
  }));

  // Teachers and staff: notices for a class register

  app.get("/api/family/absences/for-class", authMiddleware, handle({ log: "Class absence notices failed", message: "Unable to load family notices" }, async (req, res) => {
    const classId = String(req.query.classId || "");
    const day = utcDay(String(req.query.date || ""));
    if (!uuid.safeParse(classId).success || !day) throw new HttpError(400, "classId and date are required");
    if (!(await canSeeClass(sessionUser(req), classId))) throw new HttpError(403, "Not your class");
    res.json(await prisma.familyAbsenceNotice.findMany({
      where: { student: { classId }, status: { not: "CANCELLED" }, startDate: { lte: day }, endDate: { gte: day } },
      select: { id: true, studentId: true, type: true, startDate: true, endDate: true, status: true },
    }));
  }));

  // Staff: family inbox

  const guardianContact = { select: { firstName: true, lastName: true, email: true } } as const;
  const inboxInclude = { guardian: guardianContact, student: { select: learnerNameSelect } } as const;

  const activeRecipient = (guardianUserId: string) => ({
    guardianUserId,
    guardian: { isActive: true, role: "GUARDIAN" as const },
    student: { guardianLinks: { some: { guardianUserId } } },
  });

  app.get("/api/family/inbox", ...staff, handle({ log: "Family inbox failed", message: "Unable to load family inbox" }, async (_req, res) => {
    const [pending, answered] = await prisma.$transaction([
      prisma.familyMessage.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "asc" }, include: inboxInclude }),
      prisma.familyMessage.findMany({ where: { status: "ANSWERED" }, orderBy: { repliedAt: "desc" }, take: 200, include: inboxInclude }),
    ], { isolationLevel: "RepeatableRead" });
    res.json([...pending, ...answered]);
  }));

  app.patch("/api/family/inbox/:id", ...staff, handle({ log: "Family reply failed", message: "Unable to send reply", notFound: "Message not found" }, async (req, res) => {
    const { reply, expectedRepliedAt } = parse(replyInput, req.body, "Reply must be 2 to 2000 characters");
    const current = await prisma.familyMessage.findUnique({
      where: { id: String(req.params.id) },
      select: { id: true, guardianUserId: true },
    });
    if (!current) throw new HttpError(404, "Message not found");
    const [message] = await prisma.familyMessage.updateManyAndReturn({
      where: { id: current.id, repliedAt: expectedRepliedAt ?? null, ...activeRecipient(current.guardianUserId) },
      data: { reply, status: "ANSWERED", repliedAt: new Date(), guardianReadAt: null, repliedByName: await staffName(sessionUser(req).userId) },
      include: { student: { select: learnerNameSelect } },
    });
    if (!message) throw new HttpError(409, "The reply or guardian link has changed. Refresh and check the current link before sending.");
    await notify().ensure({
      userId: message.guardianUserId, type: "FAMILY_REPLY",
      title: `Reply about ${learnerName(message.student)}`,
      message: reply.length > 280 ? `${reply.slice(0, 277)}…` : reply,
      href: `/family?student=${message.studentId}&view=messages`,
      sourceId: `family-reply:${message.id}:${message.repliedAt?.getTime()}`,
    }).catch((error) => console.error("Family reply alert failed", error));
    res.json(message);
  }));

  app.get("/api/family/absences/inbox", ...staff, handle({ log: "Family absence inbox failed", message: "Unable to load absence notices" }, async (_req, res) => {
    res.json(await prisma.familyAbsenceNotice.findMany({
      where: { OR: [{ status: "SUBMITTED" }, { endDate: { gte: daysFrom(todayUtc(), -30) } }] },
      orderBy: [{ status: "desc" }, { startDate: "asc" }],
      include: { guardian: guardianContact, student: { select: { ...learnerNameSelect, class: { select: { name: true } } } } },
    }));
  }));

  app.patch("/api/family/absences/:id/acknowledge", ...staff, handle({ log: "Family absence acknowledge failed", message: "Unable to acknowledge notice" }, async (req, res) => {
    const { staffNote, markExcused } = parse(acknowledgeInput, req.body ?? {}, "Note must be 1000 characters or fewer");
    const notice = await prisma.familyAbsenceNotice.findUnique({
      where: { id: String(req.params.id) },
      include: { student: { select: learnerNameSelect } },
    });
    if (!notice) throw new HttpError(404, "Notice not found");
    const byName = await staffName(sessionUser(req).userId);
    const result = await prisma.$transaction(async tx => {
      const [updated] = await tx.familyAbsenceNotice.updateManyAndReturn({
        where: { id: notice.id, status: "SUBMITTED", ...activeRecipient(notice.guardianUserId) },
        data: { status: "ACKNOWLEDGED", staffNote: staffNote || null, acknowledgedAt: new Date(), acknowledgedByName: byName },
      });
      if (!updated) throw new HttpError(409, "This notice or guardian link has changed. Refresh before acknowledging it.");
      const excused = markExcused === false ? { count: 0 } : await tx.attendance.updateMany({
        where: { studentId: notice.studentId, status: "ABSENT", date: attendanceWindow(notice.startDate, notice.endDate) },
        data: { status: "EXCUSED" },
      });
      const today = todayUtc();
      if (excused.count && notice.startDate <= today && notice.endDate >= today) {
        const dateKey = today.toISOString().slice(0, 10);
        await retractAbsenceAlerts(tx, [notice.studentId], today, id => `family-absence:${id}:${dateKey}`);
      }
      return { ...updated, excusedRecords: excused.count };
    });
    await notify().ensure({
      userId: notice.guardianUserId, type: "FAMILY_NOTICE_ACK",
      title: `Absence notice received for ${learnerName(notice.student)}`,
      message: staffNote ? `${byName}: ${staffNote}` : `${byName} at the MRLC office has received your notice for ${dateRangeLabel(notice.startDate, notice.endDate)}.`,
      href: `/family?student=${notice.studentId}&view=attendance`,
      sourceId: `family-notice-ack:${notice.id}`,
    }).catch((error) => console.error("Family notice alert failed", error));
    res.json(result);
  }));

  // Staff: family links and adult learner consent

  app.get("/api/family/links", ...staff, handle({ log: "Family links failed", message: "Unable to load family links" }, async (_req, res) => {
    const links = await prisma.guardianStudentLink.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true, learnerConsentScopes: true, learnerConsentAt: true, learnerConsentByName: true, learnerConsentNote: true,
        guardian: { select: { firstName: true, lastName: true, email: true, isActive: true } },
        student: { select: { id: true, dateOfBirth: true, class: { select: { name: true } }, ...learnerNameSelect } },
      },
    });
    res.json(links.map((link) => {
      const access = familyAccess(link.student.dateOfBirth, link);
      return {
        id: link.id,
        guardian: { name: fullName(link.guardian), email: link.guardian.email, active: link.guardian.isActive },
        student: { id: link.student.id, name: learnerName(link.student), code: link.student.studentCode, className: link.student.class?.name ?? null },
        age: access.age, adultFrom: access.adultFrom, basis: access.basis, scopes: access.scopes,
        consent: { scopes: link.learnerConsentScopes, at: link.learnerConsentAt, byName: link.learnerConsentByName, note: link.learnerConsentNote },
      };
    }));
  }));

  app.put("/api/family/links/:id/consent", ...staff, handle({ log: "Family consent failed", message: "Unable to save the learner's choice", notFound: "Family link not found" }, async (req, res) => {
    const { scopes, note, expectedConsentAt } = parse(consentInput, req.body, "Choose what the learner agrees to share and note how they agreed");
    const link = await prisma.guardianStudentLink.findUnique({
      where: { id: String(req.params.id) },
      select: { id: true, learnerConsentScopes: true, learnerConsentAt: true, student: { select: { dateOfBirth: true } } },
    });
    if (!link) throw new HttpError(404, "Family link not found");
    const { basis } = familyAccess(link.student.dateOfBirth, link);
    if (basis === "AGE_UNKNOWN" || basis === "MINOR") throw new HttpError(409, "Only learners aged 18 or older can set sharing permissions.");
    const byName = await staffName(sessionUser(req).userId);
    const [saved] = await prisma.guardianStudentLink.updateManyAndReturn({
      where: { id: link.id, learnerConsentAt: expectedConsentAt ?? null, student: { dateOfBirth: link.student.dateOfBirth } },
      data: { learnerConsentScopes: [...new Set(scopes)], learnerConsentAt: new Date(), learnerConsentByName: byName, learnerConsentNote: note },
      select: { id: true, learnerConsentScopes: true, learnerConsentAt: true },
    });
    if (!saved) throw new HttpError(409, "This learner's sharing choices have changed. Refresh before recording another choice.");
    res.json(saved);
  }));
}
