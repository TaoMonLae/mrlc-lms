import { classFilter, monthFilter, ReportPage } from './ReportPage';

interface AttendanceData {
  rows: {
    studentId: string;
    name: string;
    code: string;
    className: string;
    total: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    rate: number;
  }[];
  classAverage: number;
  perfectCount: number;
  atRiskCount: number;
}

function buildReport({ rows, classAverage, perfectCount, atRiskCount }: AttendanceData) {
  return {
    empty: rows.length ? undefined : 'No daily attendance records. Try another month or class.',
    summary: [
      { label: 'Attendance rate', value: classAverage + '%' },
      { label: 'Perfect attendance', value: String(perfectCount) },
      { label: 'Below 80%', value: String(atRiskCount) },
    ],
    sections: [
      {
        heading: 'Daily attendance',
        rowLinks: rows.map((row) =>
          row.studentId ? `/students/${encodeURIComponent(row.studentId)}` : undefined,
        ),
        columns: ['Student', 'ID', 'Class', 'Days', 'Present', 'Absent', 'Late', 'Excused', 'Rate (%)'],
        numericFrom: 3,
        rows: rows.map((row) => [
          row.name,
          row.code,
          row.className,
          row.total,
          row.present,
          row.absent,
          row.late,
          row.excused,
          row.rate,
        ]),
      },
    ],
    note: 'The attendance rate counts present and late days out of all recorded days. Each row covers one student in one class.',
  };
}

export default function AttendanceReport() {
  return (
    <ReportPage
      title="Attendance Report"
      endpoint="attendance"
      filters={[classFilter, monthFilter()]}
      build={buildReport}
    />
  );
}
