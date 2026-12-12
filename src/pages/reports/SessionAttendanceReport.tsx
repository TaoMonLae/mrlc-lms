import { classFilter, monthFilter, ReportPage } from './ReportPage';

interface SessionData {
  rows: {
    studentName: string;
    studentCode: string;
    className: string;
    subjectName: string;
    total: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    rate: number;
  }[];
  subjectStats: {
    subjectName: string;
    totalStudents: number;
    totalSessions: number;
    totalRecords: number;
    avgRate: number;
  }[];
  overall: {
    totalRecords: number;
    overallRate: number;
    perfectCount: number;
    atRiskCount: number;
  };
}

function buildReport({ rows, subjectStats, overall }: SessionData) {
  return {
    empty: rows.length ? undefined : 'No session attendance records. Try another month, class or subject.',
    summary: [
      { label: 'Attendance rate', value: overall.overallRate + '%' },
      { label: 'Records', value: String(overall.totalRecords) },
      { label: 'Perfect attendance', value: String(overall.perfectCount) },
      { label: 'Below 80%', value: String(overall.atRiskCount) },
    ],
    sections: [
      {
        heading: 'Attendance by student and subject',
        columns: [
          'Student',
          'Code',
          'Class',
          'Subject',
          'Sessions',
          'Present',
          'Absent',
          'Late',
          'Excused',
          'Rate (%)',
        ],
        numericFrom: 4,
        rows: rows.map((row) => [
          row.studentName,
          row.studentCode,
          row.className,
          row.subjectName,
          row.total,
          row.present,
          row.absent,
          row.late,
          row.excused,
          row.rate,
        ]),
      },
      {
        heading: 'Subject summary',
        columns: ['Subject', 'Students', 'Sessions', 'Records', 'Rate (%)'],
        numericFrom: 1,
        rows: subjectStats.map((row) => [
          row.subjectName,
          row.totalStudents,
          row.totalSessions,
          row.totalRecords,
          row.avgRate,
        ]),
      },
    ],
    note: 'The attendance rate counts present and late sessions out of all recorded sessions. Each row covers one student in one class and subject.',
  };
}

export default function SessionAttendanceReport() {
  const subjectFilter = {
    name: 'subjectId',
    label: 'Subject',
    options: [{ value: 'all', label: 'All subjects' }],
    source: '/api/subjects',
  };
  return (
    <ReportPage
      title="Session Attendance Report"
      endpoint="session-attendance"
      filters={[
        monthFilter('session'),
        { ...classFilter, source: '/api/reports/class-options?sessions=1' },
        subjectFilter,
      ]}
      instant
      csv
      build={buildReport}
    />
  );
}
