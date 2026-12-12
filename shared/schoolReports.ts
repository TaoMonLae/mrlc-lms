import { teacherExamPercentage } from './examResults';
import { isDateOnlyKey, schoolDayStart } from './schoolTime';

export function reportMonthRange(month?: string) {
  if (typeof month !== 'string' || !isDateOnlyKey(month + '-01')) return null;
  const next = new Date(month + '-01T00:00:00Z');
  next.setUTCMonth(next.getUTCMonth() + 1);
  const start = schoolDayStart(month + '-01');
  const end = schoolDayStart(next.toISOString().slice(0, 10));
  return start && end ? { start, end } : null;
}

export function reportDates(month?: string, startDate?: string, endDate?: string) {
  if (month !== undefined && month !== 'all') {
    if (startDate !== undefined || endDate !== undefined) return null;
    const range = reportMonthRange(month);
    return range ? { gte: range.start, lt: range.end } : null;
  }
  if (startDate === undefined && endDate === undefined) return {};
  if (typeof startDate !== 'string' || typeof endDate !== 'string' ||
      !isDateOnlyKey(startDate) || !isDateOnlyKey(endDate) || startDate > endDate) return null;
  const next = new Date(endDate);
  next.setUTCDate(next.getUTCDate() + 1);
  const gte = schoolDayStart(startDate);
  const lt = schoolDayStart(next.toISOString().slice(0, 10));
  return gte && lt ? { gte, lt } : null;
}

export function attendanceRate(attended: number, total: number): number {
  return total ? Math.round(attended / total * 1000) / 10 : 0;
}

type ReportAttempt = Parameters<typeof teacherExamPercentage>[0] & { studentId: string };

export function bestExamPercentages<T extends ReportAttempt>(attempts: T[], totalMarks: number | null) {
  const scores = new Map<string, { attempt: T; percentage: number }>();
  for (const attempt of attempts) {
    const percentage = teacherExamPercentage(attempt, totalMarks);
    if (percentage == null || percentage <= (scores.get(attempt.studentId)?.percentage ?? -1)) continue;
    scores.set(attempt.studentId, { attempt, percentage });
  }
  return scores.values();
}

export function reportAverage(values: number[]) {
  if (!values.length) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10;
}

export function summarizeMarks(marks: { subject: string; percentage: number }[]) {
  const subjects = new Map<string, number[]>();
  for (const { subject, percentage } of marks) {
    const scores = subjects.get(subject) ?? [];
    scores.push(percentage);
    subjects.set(subject, scores);
  }
  return {
    scores: Object.fromEntries(Array.from(subjects, ([subject, scores]) => [subject, reportAverage(scores)!])),
    overall: reportAverage(marks.map(mark => mark.percentage)),
  };
}

type DailyRow = {
  studentId: string;
  present: number;
  late: number;
  absent: number;
  excused: number;
  total: number;
};

export function studentAttendanceSummary(rows: DailyRow[], studentId: string) {
  const summary = { present: 0, late: 0, absent: 0, excused: 0, total: 0 };
  for (const row of rows) {
    if (row.studentId !== studentId) continue;
    summary.present += row.present;
    summary.late += row.late;
    summary.absent += row.absent;
    summary.excused += row.excused;
    summary.total += row.total;
  }
  return summary.total ? { ...summary, rate: attendanceRate(summary.present + summary.late, summary.total) } : null;
}
