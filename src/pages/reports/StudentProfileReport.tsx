import { classFilter, ReportPage } from './ReportPage';

interface StudentRow {
  code: string;
  name: string;
  className: string;
  gender: string;
  dob: string;
  guardianName: string;
  guardianPhone: string;
}

function buildReport({ rows }: { rows: StudentRow[] }) {
  return {
    empty: rows.length ? undefined : 'No students found. Try another class.',
    sections: [
      {
        heading: 'Students',
        columns: ['Student', 'ID', 'Class', 'Gender', 'Date of birth', 'Guardian', 'Guardian phone'],
        rows: rows.map((row) => [
          row.name,
          row.code,
          row.className,
          row.gender,
          row.dob,
          row.guardianName,
          row.guardianPhone,
        ]),
      },
    ],
  };
}

export default function StudentProfileReport() {
  return (
    <ReportPage title="Student Profile Report" endpoint="students" filters={[classFilter]} build={buildReport} />
  );
}
