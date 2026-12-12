import { ReportPage } from './ReportPage';

interface PerformanceData {
  subjects: string[];
  rows: {
    className: string;
    totalStudents: number;
    subjectAverages: Record<string, number>;
    overall: number | null;
  }[];
  schoolAverages: Record<string, number>;
  schoolOverall: number | null;
}

function buildReport({ subjects, rows, schoolAverages, schoolOverall }: PerformanceData) {
  return {
    empty: rows.length ? undefined : 'No classes available for comparison.',
    sections: [
      {
        heading: 'Class averages',
        columns: ['Class', 'Students', ...subjects, 'Overall (%)'],
        numericFrom: 1,
        rows: rows.map((row) => [
          row.className,
          row.totalStudents,
          ...subjects.map((subject) => row.subjectAverages[subject] ?? '—'),
          row.overall ?? '—',
        ]),
        footer: [
          'Average',
          '',
          ...subjects.map((subject) => schoolAverages[subject] ?? '—'),
          schoolOverall ?? '—',
        ],
      },
    ],
    note: 'Scores are percentages across the classes shown. A dash means no graded result.',
  };
}

export default function ClassPerformanceReport() {
  return <ReportPage title="Class Performance Comparison" endpoint="classes" build={buildReport} />;
}
