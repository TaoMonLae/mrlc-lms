import type { PrismaClient } from "@prisma/client";
import {
  DUTY_CRITERIA, DUTY_TYPES_FOR, dutyAverage, mergeRubric, monthBounds, monthScores, monthsBetween, scoreTotal, summarisePeriod,
  type DutyAverage, type DutyCriterion, type DutyRecord, type StoredRating,
} from "../shared/participation";

const DUTY_TYPES = [...new Set(Object.values(DUTY_TYPES_FOR).flat())];

const ratingSelect = {
  month: true, english: true, presence: true, extracurricular: true, respect: true,
  cookingOverride: true, cleaningOverride: true, overrideReason: true, comment: true,
  ratedByName: true, updatedAt: true,
} as const;

export async function loadRubric(prisma: PrismaClient) {
  const rows = await prisma.participationRubric.findMany({ select: { criterion: true, guidance: true, descriptors: true } });
  return mergeRubric(rows);
}

async function dutyRecords(prisma: PrismaClient, studentIds: string[], from: string, to: string) {
  if (studentIds.length === 0) return [];
  return prisma.dutyAssignment.findMany({
    where: {
      studentId: { in: studentIds },
      roster: { status: { not: "DRAFT" } },
      scheduledDate: { gte: monthBounds(from).start, lt: monthBounds(to).end },
      dutyDefinition: { type: { in: DUTY_TYPES as any } },
    },
    select: { studentId: true, scheduledDate: true, status: true, rating: true, dutyDefinition: { select: { type: true } } },
  });
}

const monthOf = (date: Date) => date.toISOString().slice(0, 7);

function dutyByStudentMonth(rows: Awaited<ReturnType<typeof dutyRecords>>) {
  const grouped = new Map<string, DutyRecord[]>();
  for (const row of rows) {
    const key = `${row.studentId}:${monthOf(row.scheduledDate)}`;
    const list = grouped.get(key) ?? [];
    list.push({ type: row.dutyDefinition.type, status: row.status, rating: row.rating });
    grouped.set(key, list);
  }
  return (studentId: string, month: string): Record<DutyCriterion, DutyAverage> => {
    const records = grouped.get(`${studentId}:${month}`) ?? [];
    return Object.fromEntries(DUTY_CRITERIA.map((criterion) => [criterion, dutyAverage(records, criterion)])) as Record<DutyCriterion, DutyAverage>;
  };
}

export async function buildStudentParticipation(prisma: PrismaClient, studentId: string, from: string, to: string) {
  const months = monthsBetween(from, to);
  const [ratings, duties] = await Promise.all([
    prisma.participationRating.findMany({ where: { studentId, month: { in: months } }, select: ratingSelect }),
    dutyRecords(prisma, [studentId], from, to),
  ]);
  const dutyFor = dutyByStudentMonth(duties);
  const byMonth = new Map(ratings.map((rating) => [rating.month, rating]));
  const rows = months
    .map((month) => {
      const rating = (byMonth.get(month) ?? null) as StoredRating | null;
      const duty = dutyFor(studentId, month);
      return { month, rating, duty, scores: monthScores(rating, duty) };
    })
    .filter((row) => row.rating || row.duty.cooking.counted || row.duty.cleaning.counted);
  const summary = summarisePeriod(from, to, rows.map((row) => ({
    month: row.month, scores: row.scores, comment: row.rating?.comment ?? null, ratedByName: row.rating?.ratedByName ?? null,
  })));
  return {
    ...summary,
    detail: rows.map((row) => ({
      month: row.month,
      duty: row.duty,
      overrideReason: row.rating?.overrideReason ?? null,
      ratedByName: row.rating?.ratedByName ?? null,
      updatedAt: row.rating?.updatedAt ?? null,
    })),
  };
}

export async function buildParticipationSheet(prisma: PrismaClient, classId: string, month: string, studentId?: string) {
  const students = await prisma.student.findMany({
    where: { classId, ...(studentId ? { id: studentId } : {}), OR: [{ status: "ACTIVE" }, { status: null }] },
    select: { id: true, studentCode: true, preferredName: true, boardingType: true, user: { select: { firstName: true, lastName: true } } },
    orderBy: [{ user: { firstName: "asc" } }, { studentCode: "asc" }],
  });
  const ids = students.map((student) => student.id);
  const [ratings, duties] = await Promise.all([
    prisma.participationRating.findMany({ where: { studentId: { in: ids }, month }, select: { ...ratingSelect, studentId: true } }),
    dutyRecords(prisma, ids, month, month),
  ]);
  const dutyFor = dutyByStudentMonth(duties);
  const byStudent = new Map(ratings.map((rating) => [rating.studentId, rating]));
  return students.map((student) => {
    const rating = byStudent.get(student.id) ?? null;
    const duty = dutyFor(student.id, month);
    const scores = monthScores(rating as StoredRating | null, duty);
    const name = student.preferredName || [student.user?.firstName, student.user?.lastName].filter(Boolean).join(" ") || student.studentCode;
    return {
      studentId: student.id,
      name,
      studentCode: student.studentCode,
      boarding: student.boardingType === "BOARDING",
      rating: rating ? {
        english: rating.english, presence: rating.presence, extracurricular: rating.extracurricular, respect: rating.respect,
        cookingOverride: rating.cookingOverride, cleaningOverride: rating.cleaningOverride,
        overrideReason: rating.overrideReason, comment: rating.comment, ratedByName: rating.ratedByName, updatedAt: rating.updatedAt,
      } : null,
      duty,
      scores,
      total: scoreTotal(scores),
    };
  });
}
