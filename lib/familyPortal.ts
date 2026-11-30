/** Pure Family Portal rules: dates, adult-learner access and overview shaping. No database access. */

export type Scope = "LEARNING" | "ATTENDANCE" | "FEES";
export type AccessBasis = "MINOR" | "AGE_UNKNOWN" | "ADULT_CONSENT" | "ADULT_NO_CONSENT";

export const DAY_MS = 24 * 60 * 60 * 1000;
export const ADULT_AGE = 18;
export const ALL_SCOPES: Scope[] = ["LEARNING", "ATTENDANCE", "FEES"];

const HOUR_MS = 60 * 60 * 1000;
const KL_TIME_ZONE = "Asia/Kuala_Lumpur";

// ── Dates ────────────────────────────────────────────────────────────────

/** Calendar day (YYYY-MM-DD) in Kuala Lumpur, where the school runs. */
export const klDayKey = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: KL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

/** Parse YYYY-MM-DD to UTC midnight, rejecting impossible dates such as 2026-02-30. */
export const utcDay = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
};

export const todayUtc = () => utcDay(klDayKey(new Date()))!;
export const daysFrom = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

export const shortDate = (date: Date) => new Intl.DateTimeFormat("en-MY", { timeZone: "UTC", day: "numeric", month: "short" }).format(date);
export const dateRangeLabel = (start: Date, end: Date) =>
  start.getTime() === end.getTime() ? shortDate(start) : `${shortDate(start)} to ${shortDate(end)}`;

/**
 * Attendance rows are stored at varying times around local midnight, so a UTC
 * calendar day is widened by 12h before and 12h after to catch every row for it.
 */
export const attendanceWindow = (start: Date, end: Date = start) => ({
  gte: new Date(start.getTime() - 12 * HOUR_MS),
  lt: new Date(end.getTime() + 36 * HOUR_MS),
});

export const absenceTypeLabel: Record<string, string> = {
  ILLNESS: "illness", MEDICAL: "medical appointment", FAMILY: "family matter", TRAVEL: "travel", HOME_VISIT: "home visit", OTHER: "other reason",
};

// ── People ───────────────────────────────────────────────────────────────

type PersonName = { firstName: string; lastName: string } | null | undefined;
type NamedLearner = { preferredName: string | null; studentCode: string; user: PersonName };

export const fullName = (person: PersonName) => [person?.firstName, person?.lastName].filter(Boolean).join(" ");
export const learnerName = (student: NamedLearner) => student.preferredName || fullName(student.user) || student.studentCode;

/** Prisma select for everything `learnerName` needs. */
export const learnerNameSelect = {
  preferredName: true, studentCode: true, user: { select: { firstName: true, lastName: true } },
} as const;

// ── Access ───────────────────────────────────────────────────────────────

export function ageOn(dateOfBirth: Date | null | undefined, onKey = klDayKey(new Date())) {
  if (!dateOfBirth) return null;
  const [by, bm, bd] = dateOfBirth.toISOString().slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = onKey.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/**
 * Families see everything for minors (and when the date of birth is missing).
 * Adult learners decide: nothing is shared until staff record their consent.
 */
export function familyAccess(dateOfBirth: Date | null | undefined, link: { learnerConsentScopes: string[]; learnerConsentAt: Date | null }) {
  const age = ageOn(dateOfBirth);
  const adultFrom = dateOfBirth ? new Date(Date.UTC(dateOfBirth.getUTCFullYear() + ADULT_AGE, dateOfBirth.getUTCMonth(), dateOfBirth.getUTCDate())) : null;
  let basis: AccessBasis;
  let scopes: Scope[];
  if (age == null) { basis = "AGE_UNKNOWN"; scopes = ALL_SCOPES; }
  else if (age < ADULT_AGE) { basis = "MINOR"; scopes = ALL_SCOPES; }
  else if (link.learnerConsentAt) { basis = "ADULT_CONSENT"; scopes = ALL_SCOPES.filter((scope) => link.learnerConsentScopes.includes(scope)); }
  else { basis = "ADULT_NO_CONSENT"; scopes = []; }
  return { basis, scopes, age, adultFrom };
}

// ── Overview shaping ─────────────────────────────────────────────────────

type ResultPolicy = { releaseMode: string; releaseAt: Date | null; showScore?: boolean; showPassFail?: boolean } | null;

export function isResultReleased(attempt: { state: string; isCompleted: boolean }, policy: ResultPolicy, now = Date.now()) {
  const mode = policy?.releaseMode || "IMMEDIATE";
  if (mode === "IMMEDIATE") return ["SUBMITTED", "AUTO_SUBMITTED", "FINALIZED", "RELEASED"].includes(attempt.state);
  if (mode === "SCHEDULED") return !!(policy?.releaseAt && attempt.isCompleted && now >= new Date(policy.releaseAt).getTime());
  if (mode === "AFTER_GRADING") return ["FINALIZED", "RELEASED"].includes(attempt.state);
  return false;
}

type FeePaymentRow = {
  id: string; description: string | null; amount: number; paidAmount: number; status: string;
  dueDate: Date; paidDate: Date | null; receiptNumber: string | null; currency: string;
};
type FeeAssignmentRow = { id: string; totalAmount: number; outstandingAmount: number; status: string; dueDate: Date; feeItem: { name: string } };

/** Recorded payments plus fee assignments that have no payment yet, as one list. */
export function toFamilyFees(payments: FeePaymentRow[], openAssignments: FeeAssignmentRow[], schoolCurrency = "MYR") {
  return [
    ...payments.map((fee) => {
      const waived = fee.status === "WAIVED";
      return {
        id: fee.id, description: fee.description || "School fee", amount: fee.amount,
        paidAmount: waived ? 0 : fee.paidAmount,
        balance: waived ? 0 : Math.max(0, fee.amount - fee.paidAmount),
        status: fee.status, dueDate: fee.dueDate, paidDate: fee.paidDate,
        receiptNumber: fee.receiptNumber, currency: fee.currency,
      };
    }),
    ...openAssignments.map((fee) => ({
      id: `assignment-${fee.id}`, description: fee.feeItem.name, amount: fee.totalAmount,
      paidAmount: fee.totalAmount - fee.outstandingAmount, balance: fee.outstandingAmount,
      status: fee.status, dueDate: fee.dueDate, paidDate: null as Date | null,
      receiptNumber: null as string | null, currency: schoolCurrency,
    })),
  ];
}

type ExamAttemptRow = {
  id: string; score: number | null; state: string; isCompleted: boolean; completedAt: Date | null; submittedAt: Date | null;
  exam: { title: string; type: string; totalMarks: number | null; passMark: number | null; subject: { name: string } | null; resultPolicy: ResultPolicy };
};

/** Only results the exam's release policy allows families to see, newest 12. */
export function toExamResults(attempts: ExamAttemptRow[], now = Date.now()) {
  return attempts
    .filter((attempt) => isResultReleased(attempt, attempt.exam.resultPolicy, now) && attempt.exam.resultPolicy?.showScore !== false)
    .slice(0, 12)
    .map((attempt) => {
      const total = attempt.exam.totalMarks || 100;
      const score = attempt.score || 0;
      const showPassFail = attempt.exam.resultPolicy?.showPassFail !== false && attempt.exam.passMark != null;
      return {
        id: attempt.id, title: attempt.exam.title, type: attempt.exam.type,
        subject: attempt.exam.subject?.name ?? null,
        score: attempt.score, totalMarks: total, percent: Math.round((score / total) * 1000) / 10,
        passed: showPassFail ? score >= (attempt.exam.passMark as number) : null,
        completedAt: attempt.completedAt || attempt.submittedAt,
      };
    });
}

/** Count study activity per Kuala Lumpur day, oldest first. */
export function toStudyDays(activity: { lessons: (Date | null)[]; videos: (Date | null)[]; homework: (Date | null)[] }) {
  const days = new Map<string, { lessons: number; videos: number; homework: number }>();
  (Object.keys(activity) as (keyof typeof activity)[]).forEach((kind) => {
    activity[kind].forEach((date) => {
      if (!date) return;
      const day = klDayKey(date);
      const entry = days.get(day) || { lessons: 0, videos: 0, homework: 0 };
      entry[kind] += 1;
      days.set(day, entry);
    });
  });
  return [...days.entries()].map(([day, counts]) => ({ day, ...counts })).sort((a, b) => a.day.localeCompare(b.day));
}

type ClassTeacherRow = { teacher: { id: string; specialization: string | null; user: { firstName: string; lastName: string; isActive: boolean } | null } };
type TimetableRow = {
  id: string; dayOfWeek: string; startTime: string; endTime: string; subjectName: string | null;
  teacherName: string | null; substituteTeacherName: string | null; room: string | null; status: string;
};

/** Active class teachers merged with timetable teachers, keyed by display name. */
export function toTeacherRoster(classTeachers: ClassTeacherRow[], timetable: TimetableRow[]) {
  const roster = new Map<string, { id: string; name: string; subjects: Set<string> }>();
  classTeachers.forEach(({ teacher }) => {
    if (teacher.user && teacher.user.isActive === false) return;
    const name = fullName(teacher.user);
    if (!name) return;
    roster.set(name, { id: teacher.id, name, subjects: new Set(teacher.specialization ? [teacher.specialization] : []) });
  });
  timetable.forEach((entry) => {
    const name = entry.teacherName;
    if (!name) return;
    const existing = roster.get(name) || { id: name, name, subjects: new Set<string>() };
    if (entry.subjectName) existing.subjects.add(entry.subjectName);
    roster.set(name, existing);
  });
  return [...roster.values()].map((teacher) => ({ id: teacher.id, name: teacher.name, subjects: [...teacher.subjects] }));
}

export function toTimetableSlots(timetable: TimetableRow[]) {
  return timetable.map((entry) => {
    const substituted = entry.status === "SUBSTITUTED";
    return {
      id: entry.id, day: entry.dayOfWeek, start: entry.startTime, end: entry.endTime,
      subject: entry.subjectName, teacher: substituted && entry.substituteTeacherName ? entry.substituteTeacherName : entry.teacherName,
      substituted, room: entry.room,
    };
  });
}
