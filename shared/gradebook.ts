import { examAttemptTotal, isExamScoreVisible } from './examResults';
import { isDateOnlyKey, schoolDateKey } from './schoolTime';

export const GRADE_CATEGORIES = ['ASSIGNMENT', 'QUIZ', 'MIDTERM', 'FINAL', 'MOCK_GED'] as const;

export type GradeCategory = (typeof GRADE_CATEGORIES)[number];

export const MAX_GRADE_ITEM_MARKS = 10_000;
export const MAX_GRADE_ITEM_TITLE_LENGTH = 120;

export function isGradeCategory(value: unknown): value is GradeCategory {
  return typeof value === 'string' && (GRADE_CATEGORIES as readonly string[]).includes(value);
}

export function normalizeGradeItemTitle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const title = value.trim();
  if (!title || title.length > MAX_GRADE_ITEM_TITLE_LENGTH) return null;
  return title;
}

function decimalValue(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || !/^(?:\d+\.?\d*|\.\d+)$/.test(value.trim())) return NaN;
  return Number(value);
}

export function parseGradeItemMaxMarks(value: unknown): number | null {
  const marks = decimalValue(value);
  if (!Number.isFinite(marks) || marks <= 0 || marks > MAX_GRADE_ITEM_MARKS) return null;
  return marks;
}

export function parseCategoryWeight(value: unknown): number | null {
  const weight = decimalValue(value);
  if (!Number.isInteger(weight) || weight < 0 || weight > 100) return null;
  return weight;
}

export function parseGradeMarks(value: unknown, maxMarks: number): number | null | undefined {
  if (value == null || (typeof value === 'string' && !value.trim())) return null;
  const marks = decimalValue(value);
  if (!Number.isFinite(maxMarks) || maxMarks <= 0 || !Number.isFinite(marks) || marks < 0 || marks > maxMarks) return undefined;
  return marks;
}

export function parseGradeItemDate(value: unknown, now = new Date()): Date | null {
  if (value == null || value === '') return new Date(schoolDateKey(now));
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? new Date(value) : null;
  if (typeof value !== 'string' || !isDateOnlyKey(value.slice(0, 10))) return null;
  if (value.length > 10 && value[10] !== 'T') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

type StoredGrade = { studentId: string; marks: number | null; comment: string | null; updatedAt: Date };
type GradeChange = Omit<StoredGrade, 'updatedAt'> & { previousMarks: number | null };

export function planGradeChanges(
  entries: unknown[],
  maxMarks: number,
  studentIds: ReadonlySet<string>,
  existing: StoredGrade[],
): { changes: GradeChange[] } | { status: 400 | 409; error: string } {
  const previous = new Map(existing.map(grade => [grade.studentId, grade]));
  const seen = new Set<string>();
  const changes: GradeChange[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || !('studentId' in entry) || !('marks' in entry) || entry.marks === undefined) {
      return { status: 400, error: 'Each grade needs a student and a mark. Use null to clear a mark.' };
    }
    const { studentId } = entry;
    if (typeof studentId !== 'string' || !studentIds.has(studentId)) {
      return { status: 400, error: 'A student is not enrolled in this class. Refresh the roster and try again.' };
    }
    if (seen.has(studentId)) return { status: 400, error: 'A student can appear only once per grade item.' };
    seen.add(studentId);
    const marks = parseGradeMarks(entry.marks, maxMarks);
    if (marks === undefined) return { status: 400, error: `Marks must be between 0 and ${maxMarks}` };
    const prev = previous.get(studentId);
    if ('expectedUpdatedAt' in entry && entry.expectedUpdatedAt !== (prev?.updatedAt.toISOString() ?? null)) {
      return { status: 409, error: 'A grade changed since you opened this item. Refresh and check the latest marks before saving.' };
    }
    const comment = 'comment' in entry ? entry.comment : prev?.comment;
    if (comment != null && typeof comment !== 'string') return { status: 400, error: 'Comments must be text.' };
    const nextComment = typeof comment === 'string' && comment ? comment : null;
    const previousMarks = prev?.marks ?? null;
    if (marks !== previousMarks || nextComment !== (prev?.comment || null)) {
      changes.push({ studentId, marks, comment: nextComment, previousMarks });
    }
  }
  return { changes };
}

export function computeOverall(
  items: { id: string; category: string; maxMarks: number }[],
  gradesByItem: Record<string, { marks: number | null }>,
  weights: Record<string, number>,
) {
  const totals = new Map<string, { earned: number; max: number }>();
  for (const item of items) {
    const marks = gradesByItem[item.id]?.marks;
    if (marks == null || item.maxMarks <= 0) continue;
    const total = totals.get(item.category) ?? { earned: 0, max: 0 };
    total.earned += marks;
    total.max += item.maxMarks;
    totals.set(item.category, total);
  }
  const categoryAverages: Record<string, number> = {};
  let weightedSum = 0;
  let weightTotal = 0;
  for (const [category, { earned, max }] of totals) {
    const percent = earned / max * 100;
    categoryAverages[category] = Math.round(percent * 10) / 10;
    const weight = weights[category] ?? 0;
    weightedSum += percent * weight;
    weightTotal += weight;
  }
  const overall = weightTotal > 0 ? Math.round(weightedSum / weightTotal * 10) / 10 : null;
  return { categoryAverages, overall };
}

export const GED_SUBJECTS = ['RLA', 'MATH', 'SCIENCE', 'SOCIAL_STUDIES'] as const;
type GedSubject = typeof GED_SUBJECTS[number];

const gedPatterns: Record<GedSubject, RegExp> = {
  RLA: /\bRLA\b|READING|LANGUAGE/i,
  MATH: /MATH/i,
  SCIENCE: /\bSCI/i,
  SOCIAL_STUDIES: /\bSOC/i,
};

type GedAttempt = Parameters<typeof isExamScoreVisible>[0] & {
  frozenContent?: unknown;
  exam: {
    totalMarks: number | null;
    subject: { code: string | null; name: string };
    resultPolicy: Parameters<typeof isExamScoreVisible>[1];
  };
};

export function gedExamStats(attempts: GedAttempt[], now = Date.now()) {
  const stats: Record<string, { examAverage: number; attemptCount: number }> = {};
  for (const subject of GED_SUBJECTS) stats[subject] = { examAverage: 0, attemptCount: 0 };
  for (const attempt of attempts) {
    const { exam, score } = attempt;
    if (score == null || !isExamScoreVisible(attempt, exam.resultPolicy, now)) continue;
    const total = examAttemptTotal(attempt, exam.totalMarks);
    if (!total || !Number.isFinite(score) || score < 0 || score > total) continue;
    const { code, name } = exam.subject;
    const subject = GED_SUBJECTS.find(key => gedPatterns[key].test(code || ''))
      ?? GED_SUBJECTS.find(key => gedPatterns[key].test(name));
    if (!subject) continue;
    const row = stats[subject];
    row.attemptCount++;
    row.examAverage += (score / total * 100 - row.examAverage) / row.attemptCount;
  }
  return stats;
}
