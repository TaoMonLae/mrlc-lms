// Extracted from server.ts. Route order is preserved: registerDocumentRoutes is called where these routes used to be registered.
import type { Express, Request, Response, NextFunction } from "express";
import { DocumentStatus, DocumentType, type Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { officialDocumentExpiryDate, officialDocumentLabel, officialDocumentParticipationWindow } from "./shared/officialDocuments";
import { attendanceRate } from "./shared/schoolReports";
import { inferStudentCardExpiry } from "./shared/studentCardValidity";
import crypto from "crypto";
import { loadPdfLogo } from "./pdfBranding";
import path from "path";
import fs from "fs";
import sharp from "sharp";
import QRCode from "qrcode";
import { renderStudentCardPdf } from "./studentCardPdf";
import { buildStudentParticipation } from "./lib/participation";
import type { JwtPayload, PROFILE_PHOTO_DIR, authMiddleware, createAuditLog, logger, requirePermission } from "./server";

export type DocumentRoutesContext = {
  PROFILE_PHOTO_DIR: typeof PROFILE_PHOTO_DIR;
  WARNING_THRESHOLD: 60;
  authMiddleware: typeof authMiddleware;
  buildStudentProgress: (studentId: string, viewer: JwtPayload) => Promise<{
    subjects: { subjectId: string; name: string; average: number | null; letter: string | null }[];
    termAverage: number | null;
    letter: string | null;
    warnings: string[];
    comments: { item: string; subject: string; comment: string }[];
    gedReadiness: { subject: string; status: string }[];
  } | null>;
  canAccessTeacherClass: (req: Request, classId: string) => Promise<boolean>;
  createAuditLog: typeof createAuditLog;
  fullName: (u?: { firstName?: string; lastName?: string; }) => string;
  getStudentForReq: (req: Request) => Promise<{ id: string } | null>;
  getTeacherClassIds: (userId: string) => Promise<string[]>;
  logger: typeof logger;
  prisma: PrismaClient;
  reportRole: (roles: string[]) => (req: Request, res: Response, next: NextFunction) => void;
  requirePermission: typeof requirePermission;
  round1: (n: number) => number;
  studentOnly: (req: Request, res: Response, next: NextFunction) => void;
};

export function registerDocumentRoutes(app: Express, ctx: DocumentRoutesContext) {
  const { PROFILE_PHOTO_DIR, WARNING_THRESHOLD, authMiddleware, buildStudentProgress, canAccessTeacherClass, createAuditLog, fullName, getStudentForReq, getTeacherClassIds, logger, prisma, reportRole, requirePermission, studentOnly } = ctx;

  const DOC_PREFIX: Record<DocumentType, string> = {
    REPORT_CARD: "RC", TRANSCRIPT: "TR", ENROLLMENT_CONFIRMATION: "EN",
    COMPLETION_CERTIFICATE: "CC", PROGRESS_REPORT: "PR", STUDENT_ID_CARD: "ID",
  };
  const idInput = z.string().trim().min(1).max(128);
  const filters = z.object({
    type: z.enum(DocumentType).optional(),
    status: z.enum(DocumentStatus).optional(),
    studentId: idInput.optional(),
  });
  const issueInput = z.object({
    type: z.enum(DocumentType),
    term: z.union([z.literal(""), z.string().trim().min(1).max(100)]).nullish(),
    participationFrom: z.string().optional(),
    participationTo: z.string().optional(),
  }).refine(input => input.type !== "REPORT_CARD" || Boolean(officialDocumentParticipationWindow(input.participationFrom, input.participationTo)), {
    message: "Choose up to 24 consecutive months ending no later than the current month.",
  });
  const singleInput = issueInput.safeExtend({ studentId: idInput });
  const bulkInput = issueInput.safeExtend({ classId: idInput });
  const activeStudents: Prisma.StudentWhereInput = { OR: [{ status: "ACTIVE" }, { status: null }] };
  const studentSelect = {
    id: true, studentCode: true, preferredName: true, status: true, enrollmentDate: true,
    classId: true, class: { select: { name: true, academicYear: true, level: true } },
    user: { select: { firstName: true, lastName: true } },
    profilePhotoUrl: true, identityType: true, identityNumber: true,
  } satisfies Prisma.StudentSelect;
  type Student = Prisma.StudentGetPayload<{ select: typeof studentSelect }>;

  const displayName = (student: Pick<Student, "user" | "preferredName" | "studentCode">) =>
    student.user ? fullName(student.user) : student.preferredName || student.studentCode;

  const schoolProfile = () => prisma.schoolProfile.findFirst({
    select: { name: true, address: true, contactEmail: true, contactPhone: true, logoUrl: true },
  });

  const prepareIssue = async (input: z.infer<typeof issueInput>, actor: JwtPayload) => {
    const [school, issuer] = await Promise.all([
      schoolProfile(),
      prisma.user.findUnique({ where: { id: actor.userId }, select: { firstName: true, lastName: true } }),
    ]);
    return {
      actor, type: input.type, term: input.term,
      participation: officialDocumentParticipationWindow(input.participationFrom, input.participationTo),
      issuedByName: (issuer && fullName(issuer).trim()) || actor.email,
      school: school || { name: "School", address: null, contactEmail: null, contactPhone: null, logoUrl: null },
    };
  };
  type Issue = Awaited<ReturnType<typeof prepareIssue>>;

  const attendanceSummary = async (student: Student) => {
    const counts = student.classId ? await prisma.attendance.groupBy({
      by: ["status"],
      where: { studentId: student.id, classId: student.classId, timetableEntryId: null },
      _count: true,
    }) : [];
    const { PRESENT: present = 0, ABSENT: absent = 0, LATE: late = 0, EXCUSED: excused = 0 } =
      Object.fromEntries(counts.map(row => [row.status, row._count]));
    const total = present + absent + late + excused;
    return { total, present, absent, late, excused, rate: attendanceRate(present + late, total) };
  };

  const academicStatus = (termAverage: number | null, warnings: string[]) => {
    if (termAverage == null) return "In Progress";
    if (warnings.length > 0 || termAverage < WARNING_THRESHOLD) return "Academic Warning";
    if (termAverage >= 85) return "Honor Roll";
    return "Good Standing";
  };

  const buildDocumentSnapshot = async (issue: Issue, student: Student, issuedAt: Date, expiryDate: Date | null) => {
    const { type, school } = issue;
    const base = {
      school,
      student: {
        name: displayName(student),
        code: student.studentCode,
        className: student.class?.name || "Unassigned",
        enrollmentDate: student.enrollmentDate.toISOString(),
        status: student.status || "ACTIVE",
        academicYear: student.class?.academicYear || null,
        level: student.class?.level || null,
        ...(type === "STUDENT_ID_CARD" ? {
          photoUrl: student.profilePhotoUrl || null,
          identityType: student.identityType || null,
          identityNumber: student.identityNumber || null,
        } : {}),
      },
      term: issue.term || student.class?.academicYear || null,
    };
    if (expiryDate) {
      return { ...base, validity: { issueDate: issuedAt.toISOString(), expiryDate: expiryDate.toISOString() } };
    }
    if (type === "ENROLLMENT_CONFIRMATION") return base;

    const progress = await buildStudentProgress(student.id, issue.actor);
    if (!progress) throw new Error("Student progress unavailable");
    const { termAverage, letter, warnings, subjects, comments } = progress;
    const gedReadiness = progress.gedReadiness.map(({ subject, status }) => ({ subject, status }));
    if (type === "COMPLETION_CERTIFICATE") {
      const passedSubjects = gedReadiness.filter(g => g.status === "PASSED").map(g => g.subject);
      return { ...base, passedSubjects, termAverage, letter };
    }
    const [attendance, participation] = await Promise.all([
      attendanceSummary(student),
      type === "REPORT_CARD" && issue.participation
        ? buildStudentParticipation(prisma, student.id, issue.participation.from, issue.participation.to)
        : null,
    ]);
    return {
      ...base, subjects, termAverage, letter, warnings, comments, gedReadiness, attendance,
      academicStatus: academicStatus(termAverage, warnings),
      ...(participation ? { participation: { ...participation, detail: undefined } } : {}),
    };
  };

  const makeDocumentNumber = (issue: Issue, now: Date) => {
    const schoolCode = issue.school.name.split(/\s+/).map(w => w[0]).join("").slice(0, 5).toUpperCase() || "SCH";
    const stamp = now.toISOString().replace(/\D/g, "").slice(0, 17);
    const nonce = crypto.randomBytes(3).toString("hex").toUpperCase();
    return `${schoolCode}-${DOC_PREFIX[issue.type]}-${stamp}-${nonce}`;
  };

  const issueDocument = async (issue: Issue, student: Student, reissuedFromId?: string) => {
    const { type, actor, issuedByName } = issue;
    const issueDate = new Date();
    const expiryDate = type === "STUDENT_ID_CARD" ? inferStudentCardExpiry(student.class?.academicYear, issueDate) : null;
    const snapshot = await buildDocumentSnapshot(issue, student, issueDate, expiryDate);
    const { term } = snapshot;
    const studentId = student.id;
    return prisma.$transaction(async tx => {
      const [current] = await tx.$queryRaw<{ classId: string | null; status: string | null }[]>`
        SELECT "classId", "status" FROM "Student" WHERE "id" = ${studentId} FOR UPDATE
      `;
      if (!current || current.classId !== student.classId || (current.status && current.status !== "ACTIVE")) {
        return { error: "Student enrollment has changed. Refresh the list and try again." } as const;
      }
      if (actor.role === "TEACHER" && !(await tx.classTeacher.findFirst({
        where: { classId: current.classId, teacher: { userId: actor.userId } }, select: { classId: true },
      }))) return { error: "Your class assignment has changed. Refresh the list and try again." } as const;

      const existingDocument = await tx.generatedDocument.findFirst({
        where: { studentId, type, status: "ACTIVE", term, ...(reissuedFromId && { id: { not: reissuedFromId } }) },
        select: { id: true, documentNumber: true, type: true },
        orderBy: { createdAt: "desc" },
      });
      if (existingDocument) return { error: "An active document already exists for this period", existingDocument } as const;
      if (reissuedFromId) {
        const retired = await tx.generatedDocument.updateMany({
          where: { id: reissuedFromId, status: "ACTIVE" }, data: { status: "REISSUED" },
        });
        if (!retired.count) return { error: "Only an active document can be reissued" } as const;
      }
      const doc = await tx.generatedDocument.create({
        data: {
          documentNumber: makeDocumentNumber(issue, issueDate), verifyToken: crypto.randomBytes(16).toString("hex"),
          type, studentId, studentName: snapshot.student.name, studentCode: snapshot.student.code,
          className: snapshot.student.className, term, payload: snapshot,
          issuedById: actor.userId, issuedByName, issueDate, expiryDate, reissuedFromId,
        },
      });
      return { doc };
    });
  };

  app.post("/api/documents", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const input = singleInput.safeParse(req.body);
    if (!input.success) { res.status(400).json({ error: input.error.issues[0].message }); return; }
    try {
      const student = await prisma.student.findUnique({ where: { id: input.data.studentId }, select: studentSelect });
      if (!student) { res.status(404).json({ error: "Student not found" }); return; }
      if (jwtUser.role === "TEACHER" && (!student.classId || !(await canAccessTeacherClass(req, student.classId)))) {
        res.status(403).json({ error: "You may only issue documents to students in your assigned classes" });
        return;
      }
      if (student.status && student.status !== "ACTIVE") { res.status(400).json({ error: "Choose an active student" }); return; }
      const result = await issueDocument(await prepareIssue(input.data, jwtUser), student);
      if ("error" in result) { res.status(409).json(result); return; }
      const { doc } = result;
      await createAuditLog(jwtUser.userId, jwtUser.email, "GENERATE", "DOCUMENT", doc.id,
        `${doc.type} ${doc.documentNumber} generated for ${doc.studentName}.`, req.ip, req.headers["user-agent"] || null, "SUCCESS");
      res.status(201).json(doc);
    } catch (err: any) {
      if (err?.code === "P2002") { res.status(409).json({ error: "Another document was generated at the same time" }); return; }
      logger.error("Error generating document:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/documents/eligible-students", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const students = await prisma.student.findMany({
        where: {
          ...activeStudents,
          ...(jwtUser.role === "TEACHER" && { classId: { in: await getTeacherClassIds(jwtUser.userId) } }),
        },
        select: {
          id: true, user: studentSelect.user, preferredName: true, studentCode: true,
          class: { select: { name: true } },
        },
      });
      const options = students.map(s => ({ id: s.id, name: displayName(s), code: s.studentCode, className: s.class?.name ?? null }));
      res.json(options.sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code)));
    } catch (err) {
      logger.error("Error fetching eligible students:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/documents/eligible-classes", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const classes = await prisma.class.findMany({
        where: jwtUser.role === "TEACHER" ? { id: { in: await getTeacherClassIds(jwtUser.userId) } } : {},
        select: { id: true, name: true, _count: { select: { students: { where: activeStudents } } } },
        orderBy: { name: "asc" },
      });
      res.json(classes.map(c => ({ id: c.id, name: c.name, studentCount: c._count.students })));
    } catch (err) {
      logger.error("Error fetching eligible classes:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.post("/api/documents/bulk", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const input = bulkInput.safeParse(req.body);
    if (!input.success) { res.status(400).json({ error: input.error.issues[0].message }); return; }
    const { classId, type, term } = input.data;
    try {
      if (!(await canAccessTeacherClass(req, classId))) {
        res.status(403).json({ error: "You are not assigned to this class" }); return;
      }
      const klass = await prisma.class.findUnique({ where: { id: classId }, select: { name: true, academicYear: true } });
      if (!klass) { res.status(404).json({ error: "Class not found" }); return; }
      const issue = await prepareIssue(input.data, jwtUser);
      const students = await prisma.student.findMany({
        where: { classId, ...activeStudents },
        select: {
          ...studentSelect,
          documents: { where: { type, term: term || klass.academicYear || null, status: "ACTIVE" }, select: { id: true } },
        },
      });
      let generated = 0;
      let skipped = 0;
      const errors: { studentId: string; message: string }[] = [];
      for (const student of students) {
        if (student.documents.length) { skipped++; continue; }
        try {
          const result = await issueDocument(issue, student);
          if ("doc" in result) generated++;
          else if ("existingDocument" in result) skipped++;
          else errors.push({ studentId: student.id, message: result.error });
        } catch (err) {
          logger.error("Error issuing class document:", err);
          errors.push({ studentId: student.id, message: "Generation failed" });
        }
      }
      await createAuditLog(jwtUser.userId, jwtUser.email, "GENERATE", "DOCUMENT", classId,
        `Bulk ${type}: ${generated} generated for class '${klass.name}', ${skipped} skipped, ${errors.length} failed.`,
        req.ip, req.headers["user-agent"] || null, (errors.length || skipped) ? "WARNING" : "SUCCESS");
      res.status(201).json({ generated, skipped, failed: errors.length, total: students.length, className: klass.name, errors });
    } catch (err) {
      logger.error("Error bulk-generating documents:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  const hydrateLegacyStudentCardIdentity = async <T extends { type: string; status: string; studentId: string; payload: unknown }>(docs: T[]): Promise<T[]> => {
    const legacy = docs.filter((doc) => {
      if (doc.type !== "STUDENT_ID_CARD" || doc.status !== "ACTIVE") return false;
      const student = ((doc.payload || {}) as any).student;
      return !student || !("identityNumber" in student);
    });
    if (!legacy.length) return docs;
    const students = await prisma.student.findMany({
      where: { id: { in: [...new Set(legacy.map((doc) => doc.studentId))] } },
      select: { id: true, identityType: true, identityNumber: true },
    });
    const identityByStudent = new Map(students.map((student) => [student.id, student]));
    return docs.map((doc) => {
      const identity = identityByStudent.get(doc.studentId);
      if (doc.type !== "STUDENT_ID_CARD" || !identity) return doc;
      const payload = (doc.payload || {}) as any;
      if (payload.student && "identityNumber" in payload.student) return doc;
      return {
        ...doc,
        payload: {
          ...payload,
          student: {
            ...(payload.student || {}),
            identityType: identity.identityType || null,
            identityNumber: identity.identityNumber || null,
          },
        },
      };
    });
  };

  const listDocuments = async (where: Prisma.GeneratedDocumentWhereInput) => {
    const orderBy = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.GeneratedDocumentOrderByWithRelationInput[];
    if (where.studentId && where.type === "STUDENT_ID_CARD" && where.status === "ACTIVE") {
      const cards = await prisma.generatedDocument.findMany({ where, orderBy });
      return (await hydrateLegacyStudentCardIdentity(cards)).map(card => ({ ...card, expiryDate: officialDocumentExpiryDate(card) }));
    }
    const docs = await prisma.generatedDocument.findMany({
      where, orderBy, omit: { payload: true, cancelledReason: true },
    });
    const missing = docs.filter(d => d.type === "STUDENT_ID_CARD" && !d.expiryDate).map(d => d.id);
    if (!missing.length) return docs;
    const cards = await prisma.generatedDocument.findMany({
      where: { id: { in: missing } },
      select: { id: true, type: true, issueDate: true, expiryDate: true, term: true, payload: true },
    });
    const expiry = new Map(cards.map(card => [card.id, officialDocumentExpiryDate(card)]));
    return docs.map(doc => ({ ...doc, expiryDate: expiry.get(doc.id) ?? doc.expiryDate }));
  };

  app.get("/api/documents", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    const input = filters.safeParse(req.query);
    if (!input.success) { res.status(400).json({ error: "Invalid document filters" }); return; }
    try {
      const jwtUser = (req as any).user as JwtPayload;
      const where: Prisma.GeneratedDocumentWhereInput = input.data;
      if (jwtUser.role === "TEACHER") {
        where.student = { classId: { in: await getTeacherClassIds(jwtUser.userId) } };
      }
      res.json(await listDocuments(where));
    } catch (err) {
      logger.error("Error listing documents:", err);
      res.status(500).json({ error: "Could not load documents" });
    }
  });

  app.get("/api/student/documents", authMiddleware, studentOnly, async (req, res) => {
    const input = filters.safeParse(req.query);
    if (!input.success) { res.status(400).json({ error: "Invalid document filters" }); return; }
    const { type, status } = input.data;
    if (status === "CANCELLED") { res.json([]); return; }
    try {
      const student = await getStudentForReq(req);
      if (!student) { res.status(404).json({ error: "Student profile not found" }); return; }
      res.json(await listDocuments({ studentId: student.id, type, status: status || { not: "CANCELLED" } }));
    } catch (err) {
      logger.error("Error listing own documents:", err);
      res.status(500).json({ error: "Could not load documents" });
    }
  });

  const canReadGeneratedDocument = async (
    req: Request,
    doc: { studentId: string; status: string },
  ): Promise<boolean> => {
    const jwtUser = (req as any).user as JwtPayload;
    if (jwtUser.role === "ADMIN") return true;
    if (jwtUser.role === "STUDENT") {
      const student = await prisma.student.findUnique({ where: { userId: jwtUser.userId }, select: { id: true } });
      return doc.status !== "CANCELLED" && student?.id === doc.studentId;
    }
    if (jwtUser.role === "TEACHER") {
      const student = await prisma.student.findUnique({ where: { id: doc.studentId }, select: { classId: true } });
      return Boolean(student?.classId && await canAccessTeacherClass(req, student.classId));
    }
    return false;
  };

  app.get("/api/documents/:id", authMiddleware, async (req, res) => {
    try {
      const doc = await prisma.generatedDocument.findUnique({ where: { id: req.params.id } });
      if (!doc) { res.status(404).json({ error: "Document not found" }); return; }
      if (!(await canReadGeneratedDocument(req, doc))) { res.status(403).json({ error: "Forbidden" }); return; }
      const [record] = await hydrateLegacyStudentCardIdentity([doc]);
      res.json({ ...record, expiryDate: officialDocumentExpiryDate(record) });
    } catch (err) {
      logger.error("Error fetching document:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/documents/:id/student-card.pdf", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const card = await prisma.generatedDocument.findUnique({ where: { id: req.params.id } });
      if (!card) { res.status(404).json({ error: "Document not found" }); return; }
      if (!(await canReadGeneratedDocument(req, card))) { res.status(403).json({ error: "Forbidden" }); return; }
      if (card.type !== "STUDENT_ID_CARD") { res.status(400).json({ error: "Document is not a student card" }); return; }

      const [record] = await hydrateLegacyStudentCardIdentity([card]);
      const payload = (record.payload || {}) as any;
      const student = payload.student || {};
      const school = payload.school || await schoolProfile() || {};
      const schoolName = school.name || "School";
      const issueDate = card.issueDate;
      const expiryDate = officialDocumentExpiryDate(card);
      const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
      const verifyUrl = `${baseUrl}/verify/${encodeURIComponent(card.verifyToken)}`;
      const logo = await loadPdfLogo(school.logoUrl);

      let photo: Buffer | null = null;
      const photoUrl = typeof student.photoUrl === "string" ? student.photoUrl : "";
      const photoPrefix = "/uploads/profile-photos/";
      if (photoUrl.startsWith(photoPrefix)) {
        const filename = photoUrl.slice(photoPrefix.length).split(/[?#]/, 1)[0];
        if (filename && filename === path.basename(filename)) {
          try {
            const input = await fs.promises.readFile(path.join(PROFILE_PHOTO_DIR, filename));
            photo = await sharp(input, { animated: false, limitInputPixels: 40_000_000 })
              .rotate().resize(600, 760, { fit: "cover" }).jpeg({ quality: 90 }).toBuffer();
          } catch {
            photo = null;
          }
        }
      }

      let qr: Buffer | null = null;
      try { qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 500 }); } catch { qr = null; }
      const pdf = await renderStudentCardPdf({
        documentNumber: card.documentNumber,
        status: card.status === "ACTIVE" && expiryDate.getTime() < Date.now() ? "EXPIRED" : card.status,
        studentName: card.studentName,
        studentCode: card.studentCode,
        identityNumber: typeof student.identityNumber === "string" ? student.identityNumber : null,
        className: card.className,
        academicYear: student.academicYear || card.term || null,
        issueDate,
        expiryDate,
        schoolName,
        schoolPhone: school.contactPhone || null,
        verifyUrl,
        logo,
        photo,
        qr,
      });

      const saved = await prisma.generatedDocument.updateMany({
        where: { id: card.id, status: card.status }, data: { downloadCount: { increment: 1 } },
      });
      if (!saved.count) { res.status(409).json({ error: "This card has changed. Refresh before downloading." }); return; }
      await createAuditLog(jwtUser.userId, jwtUser.email, "DOWNLOAD", "DOCUMENT", card.id,
        `STUDENT_ID_CARD ${card.documentNumber} downloaded as PDF.`, req.ip, req.headers["user-agent"] || null, "INFO");
      const safeStudentCode = card.studentCode.replace(/[^a-zA-Z0-9_-]+/g, "-");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="Student-Card-${safeStudentCode}.pdf"`);
      res.setHeader("Content-Length", pdf.length.toString());
      res.send(pdf);
    } catch (err) {
      logger.error("Error generating student card PDF:", err);
      res.status(500).json({ error: "Failed to generate student card PDF" });
    }
  });

  app.post("/api/documents/:id/download", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const doc = await prisma.generatedDocument.findUnique({ where: { id: req.params.id } });
      if (!doc) { res.status(404).json({ error: "Document not found" }); return; }
      if (!(await canReadGeneratedDocument(req, doc))) { res.status(403).json({ error: "Forbidden" }); return; }
      await prisma.generatedDocument.update({ where: { id: doc.id }, data: { downloadCount: { increment: 1 } } });
      await createAuditLog(jwtUser.userId, jwtUser.email, "DOWNLOAD", "DOCUMENT", doc.id,
        `${doc.type} ${doc.documentNumber} downloaded.`, req.ip, req.headers["user-agent"] || null, "INFO");
      res.json({ success: true });
    } catch (err) {
      logger.error("Error recording download:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  const modificationScope = (user: JwtPayload) =>
    user.role === "ADMIN" ? {} : {
      issuedById: user.userId,
      student: { class: { teachers: { some: { teacher: { userId: user.userId } } } } },
    };

  const canModifyDocument = async (req: Request, res: Response, user: JwtPayload, id: string) => {
    const existing = await prisma.generatedDocument.findUnique({
      where: { id }, select: { studentId: true, status: true, issuedById: true },
    });
    if (!existing) { res.status(404).json({ error: "Document not found" }); return false; }
    if (user.role === "ADMIN") return true;
    if (existing.issuedById === user.userId && await canReadGeneratedDocument(req, existing)) return true;
    res.status(403).json({ error: "Forbidden" });
    return false;
  };

  app.post("/api/documents/:id/cancel", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const input = z.object({ reason: z.string().trim().max(500).nullish() }).safeParse(req.body ?? {});
    if (!input.success) { res.status(400).json({ error: "Use a cancellation reason of 500 characters or fewer" }); return; }
    const { reason } = input.data;
    try {
      const id = req.params.id;
      if (!(await canModifyDocument(req, res, jwtUser, id))) return;
      const doc = await prisma.generatedDocument.update({
        where: { ...modificationScope(jwtUser), id, status: "ACTIVE" },
        data: { status: "CANCELLED", cancelledReason: reason || null },
      });
      await createAuditLog(jwtUser.userId, jwtUser.email, "CANCEL", "DOCUMENT", doc.id,
        `${doc.type} ${doc.documentNumber} cancelled.`, req.ip, req.headers["user-agent"] || null, "WARNING");
      res.json(doc);
    } catch (err: any) {
      if (err?.code === "P2025") { res.status(409).json({ error: "Only active documents can be cancelled" }); return; }
      logger.error("Error cancelling document:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.delete("/api/documents/:id", authMiddleware, reportRole(["ADMIN", "TEACHER"]), async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const id = req.params.id;
      if (!(await canModifyDocument(req, res, jwtUser, id))) return;
      const doc = await prisma.generatedDocument.delete({ where: { ...modificationScope(jwtUser), id } });
      await createAuditLog(jwtUser.userId, jwtUser.email, "DELETE", "DOCUMENT", doc.id,
        `${doc.type} ${doc.documentNumber} deleted.`, req.ip, req.headers["user-agent"] || null, "WARNING");
      res.json({ success: true });
    } catch (err: any) {
      if (err?.code === "P2025") { res.status(404).json({ error: "Document not found" }); return; }
      logger.error("Error deleting document:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.post("/api/documents/:id/reissue", authMiddleware, requirePermission("manage_all"), async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const old = await prisma.generatedDocument.findUnique({
        where: { id: req.params.id }, include: { student: { select: studentSelect } },
      });
      if (!old) { res.status(404).json({ error: "Document not found" }); return; }
      if (old.status !== "ACTIVE") { res.status(409).json({ error: "Only active documents can be reissued" }); return; }
      const previous = (old.payload as any)?.participation;
      const issue = await prepareIssue({
        type: old.type, term: old.term, participationFrom: previous?.from, participationTo: previous?.to,
      }, jwtUser);
      const result = await issueDocument(issue, old.student, old.id);
      if ("error" in result) { res.status(409).json(result); return; }
      const { doc } = result;
      await createAuditLog(jwtUser.userId, jwtUser.email, "REISSUE", "DOCUMENT", doc.id,
        `${old.type} reissued: ${old.documentNumber} → ${doc.documentNumber}.`, req.ip, req.headers["user-agent"] || null, "WARNING");
      res.status(201).json(doc);
    } catch (err) {
      logger.error("Error reissuing document:", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  app.get("/api/verify/:token", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const doc = await prisma.generatedDocument.findUnique({ where: { verifyToken: req.params.token } });
      if (!doc) { res.status(404).json({ valid: false, error: "Document not found" }); return; }
      const school = (doc.payload as any)?.school || await schoolProfile();
      const expiryDate = officialDocumentExpiryDate(doc);
      const expired = Boolean(expiryDate && expiryDate.getTime() < Date.now());
      res.json({
        valid: doc.status === "ACTIVE" && !expired,
        status: expired && doc.status === "ACTIVE" ? "EXPIRED" : doc.status,
        documentNumber: doc.documentNumber,
        documentType: officialDocumentLabel(doc.type),
        studentName: doc.studentName,
        term: doc.term,
        issueDate: doc.issueDate,
        expiryDate,
        school: {
          name: school?.name || "School",
          logoUrl: school?.logoUrl || null,
          contactPhone: school?.contactPhone || null,
        },
      });
    } catch (err) {
      logger.error("Error verifying document:", err);
      res.status(503).json({ valid: false, error: "Verification unavailable" });
    }
  });
}
