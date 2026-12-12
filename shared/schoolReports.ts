import { teacherExamPercentage } from './examResults';
import { isDateOnlyKey, schoolDateKey, schoolDayStart } from './schoolTime';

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

type AttendanceTotals = { total: number; present: number; late: number; rate: number };

export function belowAttendanceThreshold(row: AttendanceTotals) {
  return row.rate < 80;
}

export function attendanceRosterSummary(rows: AttendanceTotals[]) {
  let totalRecords = 0;
  let attended = 0;
  let perfectCount = 0;
  let atRiskCount = 0;
  for (const row of rows) {
    totalRecords += row.total;
    attended += row.present + row.late;
    if (row.total && row.present + row.late === row.total) perfectCount++;
    if (belowAttendanceThreshold(row)) atRiskCount++;
  }
  return {
    totalRecords,
    overallRate: attendanceRate(attended, totalRecords),
    studentSubjectPairs: rows.length,
    perfectCount,
    atRiskCount,
  };
}

const statusFields = { PRESENT: 'present', ABSENT: 'absent', LATE: 'late', EXCUSED: 'excused' } as const;

export function attendanceCounts() {
  return { total: 0, present: 0, absent: 0, late: 0, excused: 0 };
}

export function countAttendance(counts: ReturnType<typeof attendanceCounts>, status: keyof typeof statusFields) {
  counts.total++;
  counts[statusFields[status]]++;
}

export function attendanceSummary(records: { status: keyof typeof statusFields }[]) {
  const counts = attendanceCounts();
  for (const record of records) countAttendance(counts, record.status);
  return { ...counts, percentage: attendanceRate(counts.present + counts.late, counts.total) };
}

type SessionSubject = { subjectId: string | null; subjectName: string | null; subjectColor: string | null };

export function sessionSubject(entry: SessionSubject) {
  const name = entry.subjectName?.trim() || 'Unknown';
  return {
    key: entry.subjectId ? 'id:' + entry.subjectId : 'name:' + name,
    subjectId: entry.subjectId,
    subjectName: name,
    subjectColor: entry.subjectColor || 'bg-gray-500',
  };
}

type AttendanceRecord = {
  date: Date;
  status: keyof typeof statusFields;
  studentId: string;
  classId: string;
  class: { name: string };
  timetableEntry: (SessionSubject & {
    teacherId: string | null;
    teacherName: string | null;
    substituteTeacherId: string | null;
    substituteTeacherName: string | null;
  }) | null;
};

function attendanceGroups<T>() {
  const groups = new Map<string, { label: T; counts: ReturnType<typeof attendanceCounts>; students: Set<string> }>();
  return {
    add(key: string, label: T, record: AttendanceRecord) {
      let group = groups.get(key);
      if (!group) {
        group = { label, counts: attendanceCounts(), students: new Set() };
        groups.set(key, group);
      }
      countAttendance(group.counts, record.status);
      group.students.add(record.studentId);
    },
    rows() {
      return Array.from(groups.values(), ({ label, counts, students }) => ({
        ...label, ...counts, uniqueStudents: students.size,
        rate: attendanceRate(counts.present + counts.late, counts.total),
      }));
    },
  };
}

export function attendanceAnalytics(records: AttendanceRecord[], options: { subjects: boolean; teachers: boolean }) {
  const totals = attendanceCounts();
  const students = new Set<string>();
  const days = attendanceGroups<{ date: string }>();
  const classes = attendanceGroups<{ classId: string; className: string }>();
  const subjects = attendanceGroups<Omit<ReturnType<typeof sessionSubject>, 'key'>>();
  const teachers = attendanceGroups<{ teacherId: string | null; teacherName: string }>();
  for (const record of records) {
    countAttendance(totals, record.status);
    students.add(record.studentId);
    const date = schoolDateKey(record.date);
    days.add(date, { date }, record);
    classes.add(record.classId, { classId: record.classId, className: record.class.name }, record);
    const entry = record.timetableEntry;
    if (!entry) continue;
    if (options.subjects) {
      const { key, ...subject } = sessionSubject(entry);
      subjects.add(key, subject, record);
    }
    if (options.teachers) {
      const teacherId = entry.substituteTeacherId ?? entry.teacherId;
      const name = entry.substituteTeacherId ? entry.substituteTeacherName : entry.teacherName;
      const teacherName = name?.trim() || (teacherId ? 'Unknown' : 'Unassigned');
      teachers.add(teacherId ? 'id:' + teacherId : 'name:' + teacherName, { teacherId, teacherName }, record);
    }
  }
  const { total, ...counts } = totals;
  return {
    overall: {
      ...counts, totalRecords: total, uniqueStudents: students.size,
      rate: attendanceRate(counts.present + counts.late, total),
    },
    trend: days.rows().sort((a, b) => a.date.localeCompare(b.date)),
    byClass: classes.rows().sort((a, b) => a.className.localeCompare(b.className)),
    bySubject: options.subjects ? subjects.rows().sort((a, b) => a.subjectName.localeCompare(b.subjectName)) : undefined,
    byTeacher: options.teachers ? teachers.rows().sort((a, b) => a.teacherName.localeCompare(b.teacherName)) : undefined,
  };
}

export type AttendanceAnalyticsData = ReturnType<typeof attendanceAnalytics> & {
  mode: 'daily' | 'session';
  period: { start: string; end: string };
};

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

type DailyRow = ReturnType<typeof attendanceCounts> & { studentId: string };

export function studentAttendanceSummary(rows: DailyRow[], studentId: string) {
  const summary = attendanceCounts();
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
