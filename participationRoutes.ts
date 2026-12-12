import type { Express, Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { buildParticipationSheet, buildStudentParticipation, loadRubric } from "./lib/participation";
import { schoolDateKey } from "./shared/schoolTime";
import { PARTICIPATION_CRITERIA, isMonthKey, monthLabel, monthsBetween, shiftMonth } from "./shared/participation";
import type { JwtPayload, authMiddleware, createAuditLog, logger } from "./server";

export type ParticipationRoutesContext = {
  authMiddleware: typeof authMiddleware;
  createAuditLog: typeof createAuditLog;
  logger: typeof logger;
  prisma: PrismaClient;
  getTeacherClassIds: (userId: string) => Promise<string[]>;
};

const RATER_ROLES = ["ADMIN", "STAFF", "TEACHER"];
const score = z.number().int().min(1).max(5).nullable();
const ratingInput = z.object({
  english: score,
  presence: score,
  extracurricular: score,
  respect: score,
  cookingOverride: score,
  cleaningOverride: score,
  overrideReason: z.string().trim().max(300).nullable().optional(),
  comment: z.string().trim().max(600).nullable().optional(),
});
const descriptorText = z.string().trim().min(3, "Each level needs a description").max(300);
const rubricInput = z.object({
  criterion: z.enum(PARTICIPATION_CRITERIA),
  guidance: z.string().trim().max(400),
  descriptors: z.object({ "1": descriptorText, "2": descriptorText, "3": descriptorText, "4": descriptorText, "5": descriptorText }),
});

export const currentSchoolMonth = () => schoolDateKey().slice(0, 7);

export function participationRange(query: { from?: unknown; to?: unknown }, defaultMonths = 6) {
  const latest = currentSchoolMonth();
  const to = isMonthKey(query.to) && query.to <= latest ? query.to : latest;
  const from = isMonthKey(query.from) && query.from <= to ? query.from : shiftMonth(to, -(defaultMonths - 1));
  const months = monthsBetween(from, to);
  return { from: months[0] ?? to, to: months[months.length - 1] ?? to };
}

export function publicParticipation(summary: Awaited<ReturnType<typeof buildStudentParticipation>>) {
  return {
    ...summary,
    detail: summary.detail.map(({ month, duty }) => ({ month, duty, overrideReason: null, ratedByName: null, updatedAt: null })),
  };
}

export function registerParticipationRoutes(app: Express, ctx: ParticipationRoutesContext) {
  const { authMiddleware, createAuditLog, logger, prisma, getTeacherClassIds } = ctx;
  const user = (req: Request) => (req as any).user as JwtPayload;

  const fail = (res: Response, log: string, error: unknown) => {
    logger.error(log, error);
    if (!res.headersSent) res.status(500).json({ error: "Something went wrong. Try again." });
  };

  const canRateClass = async (jwtUser: JwtPayload, classId: string | null) => {
    if (jwtUser.role === "ADMIN" || jwtUser.role === "STAFF") return true;
    if (jwtUser.role !== "TEACHER" || !classId) return false;
    return (await getTeacherClassIds(jwtUser.userId)).includes(classId);
  };

  app.get("/api/participation/rubric", authMiddleware, async (_req, res) => {
    try {
      res.json(await loadRubric(prisma));
    } catch (error) { fail(res, "Error loading participation rubric:", error); }
  });

  app.put("/api/participation/rubric", authMiddleware, async (req, res) => {
    const jwtUser = user(req);
    if (jwtUser.role !== "ADMIN") { res.status(403).json({ error: "Only administrators can change the scoring guide" }); return; }
    const parsed = rubricInput.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message || "Check the scoring guide text" }); return; }
    try {
      const { criterion, guidance, descriptors } = parsed.data;
      await prisma.participationRubric.upsert({
        where: { criterion },
        update: { guidance, descriptors, updatedById: jwtUser.userId, updatedByName: jwtUser.email },
        create: { criterion, guidance, descriptors, updatedById: jwtUser.userId, updatedByName: jwtUser.email },
      });
      await createAuditLog(jwtUser.userId, jwtUser.email, "UPDATE", "PARTICIPATION_RUBRIC", criterion,
        `Updated the participation scoring guide for ${criterion}.`, req.ip, req.headers["user-agent"] || null);
      res.json(await loadRubric(prisma));
    } catch (error) { fail(res, "Error saving participation rubric:", error); }
  });

  app.get("/api/participation/classes", authMiddleware, async (req, res) => {
    const jwtUser = user(req);
    if (!RATER_ROLES.includes(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const where: Record<string, unknown> = { status: { not: "ARCHIVED" } };
      if (jwtUser.role === "TEACHER") where.id = { in: await getTeacherClassIds(jwtUser.userId) };
      const classes = await prisma.class.findMany({
        where,
        select: { id: true, name: true, level: true, _count: { select: { students: true } } },
        orderBy: { name: "asc" },
      });
      res.json({ currentMonth: currentSchoolMonth(), classes: classes.map((item) => ({ id: item.id, name: item.name, level: item.level, students: item._count.students })) });
    } catch (error) { fail(res, "Error loading participation classes:", error); }
  });

  app.get("/api/participation/sheet", authMiddleware, async (req, res) => {
    const jwtUser = user(req);
    const classId = typeof req.query.classId === "string" ? req.query.classId : "";
    const month = req.query.month;
    if (!classId || !isMonthKey(month)) { res.status(400).json({ error: "Choose a class and a month" }); return; }
    if (month > currentSchoolMonth()) { res.status(400).json({ error: "Future months cannot be scored yet" }); return; }
    try {
      if (!(await canRateClass(jwtUser, classId))) { res.status(403).json({ error: "You can only score classes you teach" }); return; }
      res.json({ month, monthLabel: monthLabel(month), rows: await buildParticipationSheet(prisma, classId, month) });
    } catch (error) { fail(res, "Error loading participation sheet:", error); }
  });

  app.put("/api/participation/ratings/:studentId/:month", authMiddleware, async (req, res) => {
    const jwtUser = user(req);
    const { studentId, month } = req.params;
    if (!RATER_ROLES.includes(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    if (!isMonthKey(month) || month > currentSchoolMonth()) { res.status(400).json({ error: "Choose this month or an earlier one" }); return; }
    const parsed = ratingInput.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Scores must be whole numbers from 1 to 5, or Not rated" }); return; }
    const data = parsed.data;
    const overrideReason = data.overrideReason?.trim() || null;
    if ((data.cookingOverride !== null || data.cleaningOverride !== null) && !overrideReason) {
      res.status(400).json({ error: "Give a reason when you change a duty score" });
      return;
    }
    try {
      const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true, classId: true, studentCode: true } });
      if (!student) { res.status(404).json({ error: "Student not found" }); return; }
      if (!(await canRateClass(jwtUser, student.classId))) { res.status(403).json({ error: "You can only score students in classes you teach" }); return; }
      const comment = data.comment?.trim() || null;
      const empty = [data.english, data.presence, data.extracurricular, data.respect, data.cookingOverride, data.cleaningOverride].every((value) => value === null) && !comment;
      const ratedByName = await prisma.user.findUnique({ where: { id: jwtUser.userId }, select: { firstName: true, lastName: true } })
        .then((row) => [row?.firstName, row?.lastName].filter(Boolean).join(" ") || jwtUser.email);
      if (empty) {
        await prisma.participationRating.deleteMany({ where: { studentId, month } });
      } else {
        const values = {
          english: data.english, presence: data.presence, extracurricular: data.extracurricular, respect: data.respect,
          cookingOverride: data.cookingOverride, cleaningOverride: data.cleaningOverride,
          overrideReason: data.cookingOverride !== null || data.cleaningOverride !== null ? overrideReason : null,
          comment, ratedById: jwtUser.userId, ratedByName,
        };
        await prisma.participationRating.upsert({
          where: { studentId_month: { studentId, month } },
          update: values,
          create: { studentId, month, ...values },
        });
      }
      await createAuditLog(jwtUser.userId, jwtUser.email, empty ? "DELETE" : "UPDATE", "PARTICIPATION", studentId,
        `${empty ? "Cleared" : "Saved"} out-of-class participation for ${student.studentCode}, ${monthLabel(month)}.`, req.ip, req.headers["user-agent"] || null);
      const rows = student.classId ? await buildParticipationSheet(prisma, student.classId, month, studentId) : [];
      res.json(rows.find((row) => row.studentId === studentId) ?? null);
    } catch (error) { fail(res, "Error saving participation rating:", error); }
  });

  app.get("/api/participation/students/:studentId", authMiddleware, async (req, res) => {
    const jwtUser = user(req);
    if (!RATER_ROLES.includes(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const student = await prisma.student.findUnique({
        where: { id: req.params.studentId },
        select: { id: true, classId: true, studentCode: true, preferredName: true, user: { select: { firstName: true, lastName: true } }, class: { select: { name: true } } },
      });
      if (!student) { res.status(404).json({ error: "Student not found" }); return; }
      if (!(await canRateClass(jwtUser, student.classId))) { res.status(403).json({ error: "You can only view students in classes you teach" }); return; }
      const { from, to } = participationRange(req.query);
      res.json({
        student: {
          id: student.id,
          name: student.preferredName || [student.user?.firstName, student.user?.lastName].filter(Boolean).join(" ") || student.studentCode,
          studentCode: student.studentCode,
          className: student.class?.name ?? null,
        },
        summary: await buildStudentParticipation(prisma, student.id, from, to),
      });
    } catch (error) { fail(res, "Error loading student participation:", error); }
  });

  app.get("/api/student/participation", authMiddleware, async (req, res) => {
    const jwtUser = user(req);
    if (jwtUser.role !== "STUDENT") { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const student = await prisma.student.findUnique({ where: { userId: jwtUser.userId }, select: { id: true } });
      if (!student) { res.status(404).json({ error: "Student profile not found" }); return; }
      const { from, to } = participationRange(req.query);
      res.json({ summary: publicParticipation(await buildStudentParticipation(prisma, student.id, from, to)) });
    } catch (error) { fail(res, "Error loading own participation:", error); }
  });
}
