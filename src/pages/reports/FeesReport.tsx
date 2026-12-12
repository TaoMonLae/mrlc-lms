import { formatMoney } from '../../lib/locale';
import { classFilter, monthFilter, ReportPage } from './ReportPage';

const statuses = { PAID: 'Fully paid', PARTIAL: 'Partial payment', UNPAID: 'Unpaid' };

interface FeesData {
  rows: {
    studentName: string;
    studentCode: string;
    className: string;
    expected: number;
    paid: number;
    balance: number;
    status: keyof typeof statuses;
  }[];
  totalExpected: number;
  totalCollected: number;
  outstanding: number;
  currency: string;
}

function buildReport({ rows, currency, totalExpected, totalCollected, outstanding }: FeesData) {
  const money = (amount: number) => formatMoney(amount, currency);
  return {
    empty: rows.length
      ? undefined
      : 'No fee records match these filters. Try another billing month or payment status.',
    summary: [
      { label: 'Total expected', value: money(totalExpected) },
      { label: 'Total collected', value: money(totalCollected) },
      { label: 'Outstanding', value: money(outstanding) },
    ],
    sections: [
      {
        heading: 'Student balances',
        columns: [
          'Student',
          'ID',
          'Class',
          'Status',
          'Expected (' + currency + ')',
          'Paid (' + currency + ')',
          'Balance (' + currency + ')',
        ],
        numericFrom: 4,
        formatNumber: money,
        rows: rows.map((row) => [
          row.studentName,
          row.studentCode,
          row.className,
          statuses[row.status] ?? row.status,
          row.expected,
          row.paid,
          row.balance,
        ]),
      },
    ],
  };
}

export default function FeesReport() {
  const statusFilter = {
    name: 'status',
    label: 'Payment status',
    options: [
      { value: 'all', label: 'All statuses' },
      ...Object.entries(statuses).map(([value, label]) => ({ value, label })),
    ],
  };
  return (
    <ReportPage
      title="Fee Summary Report"
      endpoint="fees"
      filters={[monthFilter('billing'), classFilter, statusFilter]}
      build={buildReport}
    />
  );
}
