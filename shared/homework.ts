import {
  MAX_GRADE_ITEM_MARKS,
  parseGradeItemMaxMarks,
} from "./gradebook";
import { schoolDateKey } from "./schoolTime";

export const HOMEWORK_MAX_MARKS = MAX_GRADE_ITEM_MARKS;

/**
 * Homework may be check-off only, but scored homework must remain compatible
 * with the gradebook it can later be synced into.
 */
export function parseHomeworkMaxMarks(
  value: unknown,
): number | null | undefined {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  return parseGradeItemMaxMarks(value) ?? undefined;
}

export function parseHomeworkScore(value: unknown): number | null | undefined {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const score = Number(value);
  return Number.isFinite(score) && score >= 0 ? score : undefined;
}

export function homeworkMarksConflict(maxMarks: number | null, highestScore: number | null, linked: boolean) {
  if (maxMarks === null) {
    if (linked) return "Max marks cannot be removed after this homework has been synced to the gradebook";
    if (highestScore !== null) return "Max marks cannot be removed while this homework has scored submissions";
  } else if (highestScore !== null && highestScore > maxMarks) {
    return `Max marks cannot be lower than the current highest score (${highestScore})`;
  }
  return null;
}

export function homeworkSubmissionMatches(expected: unknown, submission: { updatedAt: Date } | null) {
  return expected === undefined || expected === (submission?.updatedAt.toISOString() ?? null);
}

export function homeworkReviewConflict(
  status: "MARKED" | "REDO",
  homeworkStatus: string,
  submission: { updatedAt: Date } | null,
  expectedSubmissionUpdatedAt: unknown,
) {
  if (!homeworkSubmissionMatches(expectedSubmissionUpdatedAt, submission)) {
    return "This submission changed. Refresh and review the latest work before saving.";
  }
  if (status === "REDO" && !submission) return "There is no submission to return for changes";
  if (status === "REDO" && homeworkStatus !== "OPEN") return "Reopen the homework before requesting changes";
  return null;
}

export function homeworkDueDay(now: Date = new Date()): Date {
  return new Date(`${schoolDateKey(now)}T00:00:00.000Z`);
}

export function homeworkOnTime(submittedAt: Date, dueDate: Date): boolean {
  return homeworkDueDay(submittedAt) <= dueDate;
}

export function studentHomeworkHref(id: string) {
  return `/student/homework?assignment=${encodeURIComponent(id)}`;
}
