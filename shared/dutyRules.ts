/** Pure rules for the individual student duty system (rosters, assignments, auto-assign). */

/** Day key (YYYY-MM-DD) for a stored UTC-midnight duty date or a date string. */
export const dutyDayKey = (value: string | Date) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);

/** Parse YYYY-MM-DD to UTC midnight, rejecting other formats and impossible dates. */
export function parseDutyDate(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

// ── Statuses ─────────────────────────────────────────────────────────────

const STUDENT_OPEN_STATUSES = ["ASSIGNED", "IN_PROGRESS"];
const STUDENT_SETTABLE_STATUSES = ["ASSIGNED", "IN_PROGRESS", "COMPLETED"];

/**
 * A student may only move their own open duty forward. Once a duty is
 * completed, skipped, excused or failed, only a duty manager can change it.
 */
export function studentDutyStatusChange(current: string, next: string, dutyDay: string, today: string): string | null {
  if (!STUDENT_SETTABLE_STATUSES.includes(next)) return "Students can only mark a duty in progress or completed";
  if (!STUDENT_OPEN_STATUSES.includes(current)) return "This duty has already been reviewed. Ask a duty manager to change it";
  if (next !== "ASSIGNED" && dutyDay > today) return "Future duties cannot be started or completed yet";
  return null;
}

/** Students only see rosters that have been published. */
export const rosterVisibleToStudents = (status: string) => status !== "DRAFT";

const ROSTER_ORDER = ["DRAFT", "PUBLISHED", "ACTIVE", "COMPLETED", "ARCHIVED"];

/**
 * Roster status only moves forward. Publishing goes through the publish route,
 * which checks the roster has assignments, so DRAFT cannot be left here.
 */
export function rosterStatusChange(current: string, next: string): string | null {
  if (current === next) return null;
  if (current === "DRAFT") return "Publish the roster to make it visible to students";
  if (next === "DRAFT") return "A published roster cannot return to draft";
  if (ROSTER_ORDER.indexOf(next) < ROSTER_ORDER.indexOf(current)) return `A ${current.toLowerCase()} roster cannot move back to ${next.toLowerCase()}`;
  return null;
}

/** Points and completion time belong to a COMPLETED duty only. */
export function completionFields(next: string, pointsAwarded: number) {
  return next === "COMPLETED"
    ? { completedAt: new Date(), pointsEarned: pointsAwarded }
    : { completedAt: null, pointsEarned: null };
}

// ── Auto-assign ──────────────────────────────────────────────────────────

type AutoAssignInput = {
  dates: string[];
  startDate: string;
  maxWeeklyDuties: number;
  definitions: { id: string; requiredStudents: number }[];
  students: { id: string; studentCode: string }[];
  /** Assignments already in the roster; they fill slots and count toward each student's load. */
  existing: { studentId: string; dutyDefinitionId: string; date: string }[];
};

const weekIndex = (date: string, start: string) =>
  Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / (7 * 86_400_000));

/**
 * Greedy fair rotation that tops up a roster without double-booking:
 * never two duties for one student on a day, never more than the weekly cap,
 * never more students than a duty needs. Students with the fewest duties go
 * first; ties fall back to student code so the result is reproducible.
 */
export function planAutoAssign(input: AutoAssignInput) {
  const total = new Map(input.students.map((student) => [student.id, 0]));
  const weekly = new Map<string, number>();
  const busy = new Set<string>();
  const filled = new Map<string, number>();

  for (const row of input.existing) {
    busy.add(`${row.studentId}|${row.date}`);
    const weekKey = `${row.studentId}|${weekIndex(row.date, input.startDate)}`;
    weekly.set(weekKey, (weekly.get(weekKey) || 0) + 1);
    if (total.has(row.studentId)) total.set(row.studentId, total.get(row.studentId)! + 1);
    const slot = `${row.dutyDefinitionId}|${row.date}`;
    filled.set(slot, (filled.get(slot) || 0) + 1);
  }

  const toCreate: { dutyDefinitionId: string; studentId: string; date: string }[] = [];
  const unfilled: { dutyDefinitionId: string; date: string; missing: number }[] = [];

  for (const date of input.dates) {
    const week = weekIndex(date, input.startDate);
    for (const definition of input.definitions) {
      let needed = definition.requiredStudents - (filled.get(`${definition.id}|${date}`) || 0);
      if (needed <= 0) continue;
      const ranked = [...input.students].sort((a, b) =>
        total.get(a.id)! - total.get(b.id)! || a.studentCode.localeCompare(b.studentCode) || a.id.localeCompare(b.id));
      for (const student of ranked) {
        if (needed <= 0) break;
        const weekKey = `${student.id}|${week}`;
        if (busy.has(`${student.id}|${date}`) || (weekly.get(weekKey) || 0) >= input.maxWeeklyDuties) continue;
        toCreate.push({ dutyDefinitionId: definition.id, studentId: student.id, date });
        busy.add(`${student.id}|${date}`);
        weekly.set(weekKey, (weekly.get(weekKey) || 0) + 1);
        total.set(student.id, total.get(student.id)! + 1);
        needed -= 1;
      }
      if (needed > 0) unfilled.push({ dutyDefinitionId: definition.id, date, missing: needed });
    }
  }
  return { toCreate, unfilled, assignmentsPerStudent: Object.fromEntries(total) };
}
