import { classFilter, ReportPage } from './ReportPage';

type ExamResults = {
  subjects: string[];
  rows: {
    studentName: string;
    studentCode: string;
    className: string;
    scores: Record<string, number>;
    average: number;
    grade: string;
  }[];
};

function buildReport({ subjects, rows }: ExamResults) {
  return {
    empty: rows.length ? undefined : 'No graded exams found. Try another class or check back after grading.',
    sections: [
      {
        heading: 'Student results',
        columns: ['Student', 'ID', 'Class', ...subjects, 'Average (%)', 'Grade'],
        numericFrom: 3,
        rows: rows.map((row) => [
          row.studentName,
          row.studentCode,
          row.className,
          ...subjects.map((subject) => row.scores[subject] ?? '—'),
          row.average,
          row.grade,
        ]),
      },
    ],
    note: 'Subject scores are percentages. Each exam counts once using the best graded attempt. A dash means no graded result.',
  };
}

export default function ExamResultsReport() {
  return <ReportPage title="Exam Results Report" endpoint="exams" filters={[classFilter]} build={buildReport} />;
}
