// Extracted from server.ts. Route order is preserved: registerReportRoutes is called where these routes used to be registered.
import type { registerFinanceRoutes } from "./financeRoutes";
import type { Express } from "express";
import type { Prisma, PrismaClient } from "@prisma/client";
import express from "express";
import { normalizeFeeMonth } from "./shared/feePeriods";
import { schoolDateKey } from "./shared/schoolTime";
import { attendanceRate, bestExamPercentages, reportAverage, reportDates, reportMonthRange as monthRange, summarizeMarks } from "./shared/schoolReports";
import { clockMinutes, closesClass, closureOn, occursOnDateKey } from "./shared/timetableCalendar";
import type { JwtPayload, authMiddleware, logger } from "./server";

export type ReportRoutesContext = {
  authMiddleware: typeof authMiddleware;
  buildStudentFeeOverview: ReturnType<typeof registerFinanceRoutes>["buildStudentFeeOverview"];
  getTeacherClassIds: (userId: string) => Promise<string[]>;
  logger: typeof logger;
  prisma: PrismaClient;
};

export function registerReportRoutes(app: Express, ctx: ReportRoutesContext) {
  const { authMiddleware, buildStudentFeeOverview, getTeacherClassIds, logger, prisma } = ctx;

  // ── Reports API (aggregations) ───────────────────────────────────────────────
  const letterGrade = (pct: number): string => {
    if (pct >= 90) return "A+";
    if (pct >= 80) return "A";
    if (pct >= 70) return "B";
    if (pct >= 60) return "C";
    if (pct >= 50) return "D";
    return "F";
  };
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const fullName = (u?: { firstName?: string | null; lastName?: string | null } | null) =>
    `${u?.firstName ?? ""} ${u?.lastName ?? ""}`.trim() || "Unknown";
  const reportRole = (roles: string[]) =>
    (req: express.Request, res: express.Response, next: express.NextFunction): void => {
      const user = (req as any).user as JwtPayload | undefined;
      if (!user || !roles.includes(user.role)) {
        res.status(403).json({ error: "Forbidden: Insufficient permissions" });
        return;
      }
      next();
    };

  const classScope = async (req: express.Request, res: express.Response) => {
    const { classId } = req.query;
    if (classId != null && (typeof classId !== "string" || !classId.trim())) {
      res.status(400).json({ error: "Select a valid class" });
      return null;
    }
    const requested = typeof classId === "string" && classId !== "all" ? classId : undefined;
    const user = (req as any).user as JwtPayload;
    const allowed = user.role === "TEACHER" ? await getTeacherClassIds(user.userId) : null;
    if (requested && allowed && !allowed.includes(requested)) {
      res.status(403).json({ error: "Forbidden: Not your class" });
      return null;
    }
    return { classId: requested ?? (allowed ? { in: allowed } : undefined) };
  };

  const sessionScope = (user: JwtPayload): Prisma.TimetableEntryWhereInput => ({
    status: { not: "CANCELLED" },
    ...(user.role === "TEACHER" && {
      OR: [{ teacher: { userId: user.userId } }, { substituteTeacher: { userId: user.userId } }],
    }),
  });

  const dailyAttendanceSummary = async (where: Prisma.AttendanceWhereInput) => {
    const counts = await prisma.attendance.groupBy({
      by: ["status"], where: { ...where, timetableEntryId: null }, _count: true,
    });
    let total = 0;
    let attended = 0;
    for (const { status, _count } of counts) {
      total += _count;
      if (status === "PRESENT" || status === "LATE") attended += _count;
    }
    return { total, rate: total ? attendanceRate(attended, total) : null };
  };

  const collectedFees = async (dates: { gte?: Date; lt?: Date }) => {
    const profile = await prisma.schoolProfile.findFirst({ select: { currency: true } });
    const currency = profile?.currency || "MYR";
    const receipts = await prisma.feeCollection.aggregate({
      where: { paymentDate: dates, currency, feePayment: { status: { not: "WAIVED" } } },
      _sum: { amount: true },
    });
    return { currency, feeCollection: receipts._sum.amount ?? 0 };
  };

  app.get("/api/reports/class-options", authMiddleware, reportRole(["ADMIN", "TEACHER", "ACCOUNTANT"]), async (req, res) => {
    try {
      const user = (req as any).user as JwtPayload;
      const where: Prisma.ClassWhereInput = { status: { not: "ARCHIVED" } };
      if (user.role === "TEACHER") {
        if (req.query.sessions === "1") {
          const sessions = await prisma.timetableEntry.findMany({
            where: sessionScope(user), select: { classId: true }, distinct: ["classId"],
          });
          where.id = { in: sessions.map(s => s.classId).filter(id => id != null) };
        } else {
          where.id = { in: await getTeacherClassIds(user.userId) };
        }
      }
      const classes = await prisma.class.findMany({
        where,
        select: { id: true, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      res.json(classes);
    } catch (err) {
      logger.error("Error fetching report classes:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/reports/summary", authMiddleware, reportRole(["ADMIN", "TEACHER", "ACCOUNTANT", "CASE_WORKER"]), async (req, res) => {
    try {
      const { role } = (req as any).user as JwtPayload;
      const academics = role === "ADMIN" || role === "TEACHER";
      const finance = role === "ADMIN" || role === "ACCOUNTANT";
      const cases = role === "ADMIN" || role === "CASE_WORKER";
      const scope = await classScope(req, res);
      if (!scope) return;
      const today = schoolDateKey();
      const date = reportDates(undefined, today, today)!;
      const [students, classes, exams, openCases, attendance, assignments, payments, feePayments, receipts] = await Promise.all([
        academics ? prisma.student.count({ where: scope }) : null,
        academics ? prisma.class.count({ where: { id: scope.classId } }) : null,
        academics ? prisma.exam.count({ where: scope }) : null,
        cases ? prisma.caseRecord.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }) : null,
        academics ? dailyAttendanceSummary({ ...scope, date }) : null,
        finance ? prisma.feeAssignment.aggregate({
          where: { status: { not: "WAIVED" } },
          _sum: { totalAmount: true, paidAmount: true },
        }) : null,
        finance ? prisma.feePayment.aggregate({
          where: { assignmentId: null, status: { not: "WAIVED" } },
          _sum: { amount: true, paidAmount: true },
        }) : null,
        finance ? prisma.feePayment.count({ where: { status: { not: "WAIVED" } } }) : null,
        finance ? collectedFees(date) : null,
      ]);
      const paid = (assignments?._sum.paidAmount ?? 0) + (payments?._sum.paidAmount ?? 0);
      const expected = (assignments?._sum.totalAmount ?? 0) + (payments?._sum.amount ?? 0);
      res.json({
        students, classes, exams, openCases,
        attendanceRecords: attendance?.total ?? null,
        attendanceRate: attendance?.rate ?? null,
        feePayments,
        feeCollectionRate: expected ? Math.round(paid / expected * 100) : null,
        todaysFeeCollection: receipts?.feeCollection ?? null,
      });
    } catch (err) {
      logger.error("Error building report summary:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // Aggregated data for the main School Dashboard
  app.get("/api/dashboard", authMiddleware, reportRole(["ADMIN", "TEACHER", "STAFF", "ACCOUNTANT", "CASE_WORKER"]), async (req, res) => {
    try {
      const role = ((req as any).user as JwtPayload)?.role;
      const canSeeCases = role === "ADMIN" || role === "CASE_WORKER";
      const now = new Date();
      const todayStart = new Date(now);
      todayStart.setHours(0, 0, 0, 0);
      const tomorrowStart = new Date(todayStart);
      tomorrowStart.setDate(tomorrowStart.getDate() + 1);
      const todayKey = schoolDateKey(now);

      const [students, classes, openCases, todayAttendance, announcements, todaySchedule, recentCases] = await Promise.all([
        prisma.student.count(),
        prisma.class.count(),
        prisma.caseRecord.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }),
        prisma.attendance.findMany({ where: { date: { gte: todayStart, lt: tomorrowStart } }, select: { status: true } }),
        prisma.announcement.findMany({
          where: { status: "ACTIVE" },
          orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
          take: 3,
        }),
        prisma.timetableEntry.findMany({ where: { status: { not: "CANCELLED" } }, orderBy: { startTime: "asc" } }),
        canSeeCases
          ? prisma.caseRecord.findMany({
              orderBy: { createdAt: "desc" },
              take: 5,
              include: { student: { include: { user: true } } },
            })
          : Promise.resolve([] as any[]),
      ]);

      const presentCount = todayAttendance.filter(a => a.status === "PRESENT" || a.status === "LATE").length;
      const attendanceRate = todayAttendance.length > 0
        ? Math.round((presentCount / todayAttendance.length) * 100)
        : null;

      res.json({
        stats: { students, classes, openCases, attendanceRate, attendanceRecords: todayAttendance.length },
        announcements: announcements.map(a => ({
          id: a.id, title: a.title, category: a.audience, pinned: a.pinned,
          date: a.createdAt,
        })),
        schedule: todaySchedule
          .filter(t => occursOnDateKey(t, todayKey) && !(closesClass(t) && closureOn(todaySchedule, todayKey, t.classId)))
          .sort((first, second) => clockMinutes(first.startTime) - clockMinutes(second.startTime))
          .map(t => t.scheduleType === "HOLIDAY"
            ? { time: "All day", subject: `School holiday: ${t.notes?.trim() || "No classes"}`, subjectColor: "bg-academic-coral", class: t.className || "Whole school", teacher: "—", room: "—" }
            : {
              time: t.startTime, subject: t.subjectName || t.notes?.trim() || t.scheduleType.replaceAll("_", " ").toLowerCase(), subjectColor: t.subjectColor || "bg-blue-500",
              class: t.className || "—", teacher: t.substituteTeacherName || t.teacherName || "—", room: t.room || "—",
            }),
        recentCases: recentCases.map(c => ({
          id: c.id,
          name: c.student?.user ? `${c.student.user.firstName ?? ""} ${c.student.user.lastName ?? ""}`.trim() : "Unknown",
          detail: c.title,
          status: c.status,
          time: c.createdAt,
        })),
      });
    } catch (err) {
      logger.error("Error building dashboard:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  const studentName = (student: { user: Parameters<typeof fullName>[0]; preferredName: string | null }) =>
    student.user ? fullName(student.user) : student.preferredName?.trim() || "Unknown";
  const studentFields = {
    studentCode: true, preferredName: true,
    user: { select: { firstName: true, lastName: true } },
  } as const;

  const attendanceReport = async (where: Prisma.AttendanceWhereInput) => {
    const records = await prisma.attendance.findMany({
      where,
      select: {
        date: true, classId: true, studentId: true, status: true,
        class: { select: { name: true } },
        student: { select: studentFields },
        timetableEntry: { select: { id: true, subjectId: true, subjectName: true, subjectColor: true } },
      },
      orderBy: [{ date: "desc" }, { id: "asc" }],
    });
    const group = (r: typeof records[number]) => ({
      studentId: r.studentId,
      studentName: studentName(r.student),
      studentCode: r.student.studentCode,
      classId: r.classId,
      className: r.class.name,
      subjectId: r.timetableEntry?.subjectId ?? null,
      subjectName: r.timetableEntry?.subjectName || "Unknown",
      subjectColor: r.timetableEntry?.subjectColor || "bg-gray-500",
      total: 0, present: 0, absent: 0, late: 0, excused: 0,
    });
    const groups = new Map<string, ReturnType<typeof group>>();
    const subjects = new Map<string, {
      subjectId: string | null; subjectName: string; subjectColor: string;
      students: Set<string>; sessions: Set<string>; attended: number; totalRecords: number;
    }>();
    let attended = 0;
    for (const r of records) {
      const entry = r.timetableEntry;
      const subject = entry?.subjectId ?? entry?.subjectName ?? "";
      const key = JSON.stringify([r.studentId, r.classId, subject]);
      const row = groups.get(key) ?? group(r);
      row.total++;
      if (r.status === "PRESENT") row.present++;
      else if (r.status === "LATE") row.late++;
      else if (r.status === "ABSENT") row.absent++;
      else if (r.status === "EXCUSED") row.excused++;
      groups.set(key, row);
      const wasPresent = r.status === "PRESENT" || r.status === "LATE";
      if (wasPresent) attended++;
      if (!entry) continue;
      const stats = subjects.get(subject) ?? {
        subjectId: row.subjectId, subjectName: row.subjectName, subjectColor: row.subjectColor,
        students: new Set<string>(), sessions: new Set<string>(), attended: 0, totalRecords: 0,
      };
      stats.students.add(r.studentId);
      stats.sessions.add(entry.id + "/" + r.date.toISOString().slice(0, 10));
      stats.totalRecords++;
      if (wasPresent) stats.attended++;
      subjects.set(subject, stats);
    }
    const rows = Array.from(groups.values(), row => ({
      ...row, rate: attendanceRate(row.present + row.late, row.total),
    })).sort((a, b) => a.studentName.localeCompare(b.studentName) || a.studentCode.localeCompare(b.studentCode)
      || a.className.localeCompare(b.className) || a.subjectName.localeCompare(b.subjectName));
    const subjectStats = Array.from(subjects.values(), s => ({
      subjectId: s.subjectId, subjectName: s.subjectName, subjectColor: s.subjectColor,
      totalStudents: s.students.size, totalSessions: s.sessions.size, totalRecords: s.totalRecords,
      avgRate: attendanceRate(s.attended, s.totalRecords),
    })).sort((a, b) => a.subjectName.localeCompare(b.subjectName));
    return {
      rows, subjectStats,
      overall: {
        totalRecords: records.length,
        overallRate: attendanceRate(attended, records.length),
        studentSubjectPairs: rows.length,
        perfectCount: rows.filter(r => r.present + r.late === r.total).length,
        atRiskCount: rows.filter(r => r.rate < 80).length,
      },
    };
  };

  app.get("/api/reports/attendance", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    try {
      const date = reportDates(req.query.month as string | undefined);
      if (!date) {
        res.status(400).json({ error: "month must use YYYY-MM format" });
        return;
      }
      const scope = await classScope(req, res);
      if (!scope) return;
      const { rows, overall } = await attendanceReport({ ...scope, date, timetableEntryId: null });
      res.json({
        rows: rows.map(({ studentId, studentName, studentCode, classId, className, total, present, absent, late, excused, rate }) => ({
          studentId, name: studentName, code: studentCode, classId, className, total, present, absent, late, excused, rate,
        })),
        classAverage: overall.overallRate,
        perfectCount: overall.perfectCount,
        atRiskCount: overall.atRiskCount,
      });
    } catch (err) {
      logger.error("Error building attendance report:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/reports/session-attendance", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    const user = (req as any).user as JwtPayload;
    const { classId, subjectId, month, startDate, endDate } = req.query as Record<string, string | undefined>;
    try {
      const date = reportDates(month, startDate, endDate);
      if (!date || [classId, subjectId].some(id => id != null && (typeof id !== "string" || !id.trim()))) {
        res.status(400).json({ error: "Select valid filters and a month or date range" });
        return;
      }
      const timetableEntry = sessionScope(user);
      if (classId && classId !== "all") {
        timetableEntry.classId = classId;
        if (user.role === "TEACHER" && !await prisma.timetableEntry.findFirst({ where: timetableEntry, select: { id: true } })) {
          res.status(403).json({ error: "Forbidden: No sessions for this class" });
          return;
        }
      }
      if (subjectId && subjectId !== "all") timetableEntry.subjectId = subjectId;
      res.json(await attendanceReport({ date, timetableEntry }));
    } catch (err) {
      logger.error("Error building session attendance report:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // Attendance analytics: overall statistics by subject/teacher
  app.get("/api/analytics/attendance", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const { startDate, endDate, groupBy } = req.query as {
      startDate?: string;
      endDate?: string;
      groupBy?: "subject" | "teacher" | "both";
    };

    try {
      const month = startDate == null && endDate == null ? schoolDateKey().slice(0, 7) : undefined;
      const date = reportDates(month, startDate, endDate);
      if (!date) {
        res.status(400).json({ error: "Select a valid date range" });
        return;
      }
      const where: Prisma.AttendanceWhereInput = { date };

      if (jwtUser.role === "TEACHER") where.timetableEntry = sessionScope(jwtUser);
      else where.OR = [{ timetableEntryId: null }, { timetableEntry: sessionScope(jwtUser) }];

      const records = await prisma.attendance.findMany({
        where,
        include: {
          timetableEntry: {
            select: {
              subjectId: true,
              subjectName: true,
              subjectColor: true,
              teacherId: true,
              teacherName: true
            }
          }
        }
      });

      // Build analytics
      const bySubject = new Map<string, any>();
      const byTeacher = new Map<string, any>();

      for (const r of records) {
        // Daily (class-based) attendance has no timetable entry — count it under
        // a pseudo-subject so schools using daily attendance still see analytics.
        const te = r.timetableEntry;

        // By subject
        const subjKey = te ? (te.subjectId || "UNKNOWN") : "DAILY";
        if (!bySubject.has(subjKey)) {
          bySubject.set(subjKey, {
            subjectId: te?.subjectId ?? null,
            subjectName: te ? (te.subjectName || "Unknown") : "Daily Attendance",
            subjectColor: te ? (te.subjectColor || "bg-gray-500") : "bg-slate-500",
            total: 0,
            present: 0,
            absent: 0,
            late: 0,
            excused: 0,
            uniqueStudents: new Set()
          });
        }
        const subj = bySubject.get(subjKey)!;
        subj.total += 1;
        subj.uniqueStudents.add(r.studentId);
        if (r.status === "PRESENT") subj.present += 1;
        else if (r.status === "ABSENT") subj.absent += 1;
        else if (r.status === "LATE") subj.late += 1;
        else if (r.status === "EXCUSED") subj.excused += 1;

        // By teacher (if available and admin is viewing)
        if (jwtUser.role === "ADMIN" && te?.teacherId) {
          const teacherKey = te.teacherId;
          if (!byTeacher.has(teacherKey)) {
            byTeacher.set(teacherKey, {
              teacherId: te.teacherId,
              teacherName: te.teacherName || "Unknown",
              total: 0,
              present: 0,
              absent: 0,
              late: 0,
              excused: 0
            });
          }
          const teach = byTeacher.get(teacherKey)!;
          teach.total += 1;
          if (r.status === "PRESENT") teach.present += 1;
          else if (r.status === "ABSENT") teach.absent += 1;
          else if (r.status === "LATE") teach.late += 1;
          else if (r.status === "EXCUSED") teach.excused += 1;
        }
      }

      // Convert Sets to counts and calculate rates
      const subjectStats = Array.from(bySubject.values()).map(s => ({
        ...s,
        uniqueStudents: s.uniqueStudents.size,
        rate: attendanceRate(s.present + s.late, s.total)
      }));

      const teacherStats = Array.from(byTeacher.values()).map(t => ({
        ...t,
        rate: attendanceRate(t.present + t.late, t.total)
      }));

      // Overall stats
      const totalRecords = records.length;
      const overallPresent = records.filter(r => r.status === "PRESENT").length;
      const overallAbsent = records.filter(r => r.status === "ABSENT").length;
      const overallLate = records.filter(r => r.status === "LATE").length;
      const overallExcused = records.filter(r => r.status === "EXCUSED").length;
      const overallRate = attendanceRate(overallPresent + overallLate, totalRecords);

      res.json({
        period: { start: date.gte, end: date.lt },
        overall: {
          totalRecords,
          present: overallPresent,
          absent: overallAbsent,
          late: overallLate,
          excused: overallExcused,
          rate: overallRate
        },
        bySubject: jwtUser.role === "ADMIN" || groupBy === "subject" || groupBy === "both" ? subjectStats : undefined,
        byTeacher: jwtUser.role === "ADMIN" && (groupBy === "teacher" || groupBy === "both") ? teacherStats : undefined
      });
    } catch (err) {
      logger.error("Error building attendance analytics:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // Fees report: per-student expected/paid/balance + totals
  app.get("/api/reports/fees", authMiddleware, reportRole(["ADMIN", "ACCOUNTANT"]), async (req, res) => {
    const { classId, status, month: requestedMonth } = req.query as { classId?: string; status?: string; month?: string };
    try {
      // Same combined source as GET /api/fees: structured FeeAssignment
      // obligations (which stay unpaid until actually paid) plus ad-hoc
      // FeePayment records with no assignment. This used to only look at
      // FeePayment, which meant an assigned-but-unpaid fee never showed up
      // here at all -- "expected" was silently reconstructed from whatever
      // had already been paid, so this report could never show a real
      // outstanding balance.
      const month = requestedMonth == null || requestedMonth === "all" ? undefined : normalizeFeeMonth(requestedMonth);
      if (requestedMonth != null && requestedMonth !== "all" && !month) {
        res.status(400).json({ error: "month must use YYYY-MM format" });
        return;
      }
      if ((status != null && !["all", "PAID", "PARTIAL", "UNPAID"].includes(status))
        || (classId != null && (typeof classId !== "string" || !classId.trim()))) {
        res.status(400).json({ error: "Select a valid status and class" });
        return;
      }
      const [overview, profile] = await Promise.all([
        buildStudentFeeOverview(month ? { month } : {}),
        prisma.schoolProfile.findFirst({ select: { currency: true } }),
      ]);
      const money = (amount: number) => Math.round(amount * 100) / 100;
      const rows = overview
        .filter((r) => !classId || classId === "all" || r.student.classId === classId)
        .map((r) => ({
          studentId: r.student.id,
          studentCode: r.student.studentCode,
          studentName: studentName(r.student),
          className: r.student.class?.name || "Unassigned",
          expected: money(r.expected),
          paid: money(r.paid),
          balance: money(r.balance),
          status: r.expected > 0 && money(r.balance) === 0 ? "PAID" : r.status,
        }))
        .filter(r => !status || status === "all" || r.status === status)
        .sort((a, b) => a.studentName.localeCompare(b.studentName) || a.studentCode.localeCompare(b.studentCode));

      res.json({
        rows,
        totalExpected: money(rows.reduce((a, r) => a + r.expected, 0)),
        totalCollected: money(rows.reduce((a, r) => a + r.paid, 0)),
        outstanding: money(rows.reduce((a, r) => a + r.balance, 0)),
        currency: profile?.currency || "MYR",
      });
    } catch (err) {
      logger.error("Error building fees report:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  const attemptFields = {
    studentId: true, score: true, frozenContent: true,
    state: true, isCompleted: true, gradingStatus: true, invalidatedAt: true,
  } as const;
  const scoredAttempts = { isCompleted: true, score: { not: null }, invalidatedAt: null };
  const examFields = { totalMarks: true, subject: { select: { name: true } } } as const;
  type Mark = { subject: string; percentage: number };

  app.get("/api/reports/exams", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    try {
      const scope = await classScope(req, res);
      if (!scope) return;
      const exams = await prisma.exam.findMany({
        where: scope,
        select: {
          ...examFields, class: { select: { name: true } },
          attempts: {
            where: scoredAttempts,
            select: { ...attemptFields, student: { select: studentFields } },
          },
        },
      });
      const subjects = new Set<string>();
      const students = new Map<string, { studentName: string; studentCode: string; classes: Set<string>; marks: Mark[] }>();
      for (const exam of exams) {
        const subject = exam.subject?.name || "General";
        for (const { attempt, percentage } of bestExamPercentages(exam.attempts, exam.totalMarks)) {
          const row = students.get(attempt.studentId) ?? {
            studentName: studentName(attempt.student),
            studentCode: attempt.student.studentCode,
            classes: new Set<string>(),
            marks: [],
          };
          subjects.add(subject);
          row.classes.add(exam.class.name);
          row.marks.push({ subject, percentage });
          students.set(attempt.studentId, row);
        }
      }
      const rows = Array.from(students, ([studentId, { studentName, studentCode, classes, marks }]) => {
        const { scores, overall } = summarizeMarks(marks);
        const className = Array.from(classes).sort().join(", ");
        return { studentId, studentCode, studentName, className, scores, average: overall, grade: letterGrade(overall!) };
      }).sort((a, b) => a.studentName.localeCompare(b.studentName) || a.studentCode.localeCompare(b.studentCode));
      res.json({ subjects: Array.from(subjects).sort(), rows });
    } catch (err) {
      logger.error("Error building exam results report:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/reports/classes", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    try {
      const scope = await classScope(req, res);
      if (!scope) return;
      const classes = await prisma.class.findMany({
        where: { id: scope.classId },
        select: {
          id: true, name: true, _count: { select: { students: true } },
          exams: { select: { ...examFields, attempts: { where: scoredAttempts, select: attemptFields } } },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });

      const classMarks: Mark[] = [];
      const rows = classes.map(c => {
        const marks: Mark[] = [];
        for (const exam of c.exams) {
          const subject = exam.subject?.name || "General";
          for (const { percentage } of bestExamPercentages(exam.attempts, exam.totalMarks)) {
            marks.push({ subject, percentage });
          }
        }
        const { scores, overall } = summarizeMarks(marks);
        for (const [subject, percentage] of Object.entries(scores)) classMarks.push({ subject, percentage });
        return {
          classId: c.id, className: c.name, totalStudents: c._count.students,
          subjectAverages: scores, overall,
        };
      });
      const schoolAverages = summarizeMarks(classMarks).scores;
      const schoolOverall = reportAverage(rows.map(row => row.overall).filter(value => value != null));
      res.json({ subjects: Object.keys(schoolAverages).sort(), rows, schoolAverages, schoolOverall });
    } catch (err) {
      logger.error("Error building class performance report:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/reports/monthly-summary", authMiddleware, reportRole(["ADMIN"]), async (req, res) => {
    try {
      const month = req.query.month ?? schoolDateKey().slice(0, 7);
      const range = monthRange(month as string);
      if (!range) {
        res.status(400).json({ error: "month must use YYYY-MM format" });
        return;
      }
      const dates = { gte: range.start, lt: range.end };
      const [activeStudents, activeTeachers, receipts, cases, attendance] = await Promise.all([
        prisma.student.count({ where: { status: "ACTIVE" } }),
        prisma.teacher.count({ where: { OR: [{ userId: null }, { user: { isActive: true } }] } }),
        collectedFees(dates),
        prisma.caseRecord.findMany({ where: { createdAt: dates }, select: { category: true, status: true } }),
        dailyAttendanceSummary({ date: dates }),
      ]);
      const categories = new Map<string, { category: string; newCases: number; resolved: number; open: number }>();
      for (const c of cases) {
        const category = c.category || "General";
        const row = categories.get(category) ?? { category, newCases: 0, resolved: 0, open: 0 };
        row.newCases++;
        if (c.status === "RESOLVED" || c.status === "CLOSED") row.resolved++;
        else row.open++;
        categories.set(category, row);
      }
      const casesByCategory = Array.from(categories.values()).sort((a, b) => a.category.localeCompare(b.category));
      res.json({
        activeStudents,
        activeTeachers,
        avgAttendance: attendance.rate,
        openCases: casesByCategory.reduce((sum, row) => sum + row.open, 0),
        ...receipts,
        casesByCategory,
      });
    } catch (err) {
      logger.error("Error building monthly summary report:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // Student profile export for a class
  app.get("/api/reports/students", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    try {
      const scope = await classScope(req, res);
      if (!scope) return;
      const students = await prisma.student.findMany({
        where: scope,
        select: {
          ...studentFields, gender: true, dateOfBirth: true, guardianName: true,
          guardianPhone: true, class: { select: { name: true } },
        },
      });
      const rows = students.map((s) => ({
        code: s.studentCode,
        name: studentName(s),
        gender: s.gender || "—",
        dob: s.dateOfBirth ? s.dateOfBirth.toISOString().slice(0, 10) : "—",
        guardianName: s.guardianName || "—",
        guardianPhone: s.guardianPhone || "—",
        className: s.class?.name || "Unassigned",
      })).sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code));
      res.json({ rows });
    } catch (err) {
      logger.error("Error building student profile report:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  return { round1, letterGrade, fullName, reportRole, monthRange };
}
