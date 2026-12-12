import { formatMoney } from '../../lib/locale';
import { monthFilter, ReportPage } from './ReportPage';

interface MonthlyData {
  activeStudents: number;
  activeTeachers: number;
  avgAttendance: number | null;
  openCases: number;
  feeCollection: number;
  currency: string;
  casesByCategory: { category: string; newCases: number; resolved: number; open: number }[];
}

function buildReport(data: MonthlyData) {
  return {
    summary: [
      { label: 'Daily attendance', value: data.avgAttendance == null ? 'No records' : data.avgAttendance + '%' },
      { label: 'Fees collected', value: formatMoney(data.feeCollection, data.currency) },
      { label: 'Cases still open', value: String(data.openCases) },
      { label: 'Active students today', value: String(data.activeStudents) },
      { label: 'Active teachers today', value: String(data.activeTeachers) },
    ],
    sections: [
      {
        heading: 'Cases by category',
        columns: ['Category', 'New cases', 'Resolved', 'Still open'],
        numericFrom: 1,
        rows: data.casesByCategory.map((row) => [row.category, row.newCases, row.resolved, row.open]),
        empty: 'No cases opened this month.',
      },
    ],
    note: 'Case counts reflect the current status of cases opened in the selected month. Fees include payments received that month.',
  };
}

export default function MonthlySummaryReport() {
  return (
    <ReportPage
      title="Monthly School Summary"
      endpoint="monthly-summary"
      filters={[monthFilter()]}
      build={buildReport}
    />
  );
}
