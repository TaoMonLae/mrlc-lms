import { useSearchParams, Link } from 'react-router';
import { FileText, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { feeAmounts, feeTotals } from '@/shared/feeStatement';
import { useRequest } from '../../hooks/useRequest';
import { LoadError } from '../../components/ui/load-error';
import { useSettings } from '../../providers/SettingsProvider';
import { useAuth } from '../../providers/AuthProvider';
import { displayDeadline, useSchoolToday } from '../../lib/workDeadlines';
import { formatMoney } from '../../lib/locale';
import '../../components/financial/finance.css';
import './student-statement.css';

interface FeeRecord {
  id: string;
  amount: number;
  discountAmount?: number;
  paidAmount?: number;
  balance?: number;
  currency?: string;
  status: 'PAID' | 'PENDING' | 'OVERDUE' | 'WAIVED' | 'PARTIAL';
  description?: string;
  paymentMethod?: string;
  paidDate?: string;
  dueDate?: string;
  createdAt?: string;
  receiptNumber?: string;
}

function statementRow(fee: FeeRecord, fallbackCurrency: string, today: string) {
  const { paidAmount, balance } = feeAmounts(fee);
  const due = fee.dueDate?.slice(0, 10);
  const overdue = balance > 0 && (due ? due < today : fee.status === 'OVERDUE');
  const status = fee.status === 'WAIVED' ? 'Voided' : !balance ? 'Paid' : paidAmount ? 'Part paid' : 'Unpaid';
  return { ...fee, currency: fee.currency || fallbackCurrency, paidAmount, balance, due, overdue, status };
}

export default function StudentFees() {
  const { schoolProfile, systemSettings } = useSettings();
  const { user } = useAuth();
  const today = useSchoolToday();
  const [params, setParams] = useSearchParams();
  const { data, error, retry } = useRequest<FeeRecord[]>('/api/fees');
  const show = params.get('show');
  const filter = show === 'open' || show === 'receipts' ? show : 'all';
  const records = Array.isArray(data) ? data : [];
  const rows = records
    .map(fee => statementRow(fee, systemSettings.currency || 'MYR', today))
    .sort((a, b) => (b.paidDate || b.createdAt || b.due || '').localeCompare(a.paidDate || a.createdAt || a.due || ''));
  const totals = feeTotals(records, systemSettings.currency);
  const open = rows.filter(row => row.balance > 0).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const visible = filter === 'open' ? open : filter === 'receipts' ? rows.filter(row => row.receiptNumber) : rows;
  const selected = new Set(visible.map(row => row.id));
  const changeFilter = (value: string) => setParams(value === 'all' ? {} : { show: value }, { replace: true });
  const money = (amount: number, code: string) => formatMoney(amount, code, { code: totals.length > 1 });

  return (
    <div className="student-statement finance-workspace space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Fees &amp; Payments</h1>
        {rows.length > 0 && <Button variant="outline" onClick={() => window.print()} className="print:hidden">
          <Printer aria-hidden />Print full statement
        </Button>}
      </div>
      <p className="hidden print:block">{schoolProfile.name} · {user?.name} · {displayDeadline(today)}</p>
      {error || (data !== undefined && !Array.isArray(data)) ? (
        <LoadError message="Could not load your fee statement. Check your connection and try again." onRetry={retry} />
      ) : !data ? <p role="status">Loading your statement…</p> : !rows.length ? (
        <p className="rounded-lg border border-border bg-card p-5">No charges or payments on file.</p>
      ) : <>
        <section aria-label="Account totals" className="divide-y divide-border rounded-lg border border-border bg-card">
          {totals.map(({ currency, balance, paid, billed }) => {
            const first = open.find(row => row.currency === currency);
            return <dl key={currency} className="grid grid-cols-2 gap-4 p-4 text-sm tabular-nums @3xl:grid-cols-[2fr_2fr_1fr_1fr] sm:p-5">
              <div className="col-span-2 @3xl:col-span-1">
                <dt className="text-muted-foreground">Outstanding balance</dt>
                <dd className="mt-1 text-2xl font-semibold wrap-anywhere">{money(balance, currency)}</dd>
              </div>
              <div className="col-span-2 @3xl:col-span-1">
                <dt className="text-muted-foreground">Earliest outstanding fee</dt>
                <dd className="mt-1 wrap-anywhere">
                  {!first ? 'Nothing due' : <>
                    <span className={first.overdue ? 'font-semibold text-destructive' : 'font-semibold'}>
                      {first.overdue ? 'Overdue' : 'Due'} {first.due ? displayDeadline(first.due) : 'date unavailable'}
                    </span>
                    <span className="block">{first.description || 'School fee'} · {money(first.balance, currency)}</span>
                  </>}
                </dd>
              </div>
              {([['Billed', billed], ['Paid', paid]] as const).map(([label, amount]) =>
                <div key={label}><dt className="text-muted-foreground">{label}</dt>
                  <dd className="mt-1 text-base font-semibold wrap-anywhere">{money(amount, currency)}</dd>
                </div>)}
            </dl>;
          })}
        </section>
        {open.length > 0 && <p className="text-sm leading-relaxed wrap-anywhere print:hidden">
          Pay at the school accounts office. For bank transfer details, contact the school.
          {schoolProfile.email && <> <a className="font-medium text-primary underline" href={'mailto:' + schoolProfile.email}>{schoolProfile.email}</a></>}
          {schoolProfile.phone && <> <a className="font-medium text-primary underline" href={'tel:' + schoolProfile.phone}>{schoolProfile.phone}</a></>}
        </p>}
        <section aria-labelledby="statement-title" className="rounded-lg border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
            <h2 id="statement-title" className="text-lg font-semibold">Fee history</h2>
            <select aria-label="Filter fee history" value={filter} onChange={event => changeFilter(event.target.value)}
              className="h-11 rounded-sm border border-input bg-card px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring print:hidden">
              <option value="all">All records</option>
              <option value="open">Outstanding only</option>
              <option value="receipts">With receipts</option>
            </select>
          </div>
          {!visible.length && <div role="status" className="flex flex-wrap items-center gap-3 p-4 text-sm print:hidden">
            {filter === 'open' ? 'No outstanding fees.' : 'No receipts available.'}
            <Button variant="outline" onClick={() => changeFilter('all')}>Show all records</Button>
          </div>}
          <table className="finance-register text-left" aria-labelledby="statement-title">
            <thead className={visible.length ? '' : 'hidden print:table-header-group'}>
              <tr><th>Fee</th><th>Status</th><th className="text-right">Billed</th><th className="text-right">Paid</th>
                <th className="text-right">Balance</th><th>Receipt</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(row => (
                <tr key={row.id} className={selected.has(row.id) ? '' : 'filtered-fee'}>
                  <td>
                    <div className="space-y-1">
                      <p className="font-semibold">{row.description || 'School fee'}</p>
                      {row.due && <p className="text-sm text-muted-foreground">Due {displayDeadline(row.due)}</p>}
                      {row.paidAmount > 0 && <p className="text-sm text-muted-foreground">
                        {[row.paidDate && 'Paid ' + displayDeadline(row.paidDate), row.paymentMethod?.replaceAll('_', ' ')].filter(Boolean).join(' · ')}
                      </p>}
                      {row.discountAmount > 0 && <p className="text-sm text-success">Discount applied {money(row.discountAmount, row.currency)}</p>}
                    </div>
                  </td>
                  <td data-label="Status"><span className={row.overdue ? 'text-destructive' : row.status === 'Paid' ? 'text-success' : ''}>
                    {row.overdue ? (row.paidAmount ? 'Part paid · Overdue' : 'Overdue') : row.status}
                  </span></td>
                  <td data-label="Billed" className="text-right">{money(row.status === 'Voided' ? 0 : row.amount, row.currency)}</td>
                  <td data-label="Paid" className="text-right">{money(row.paidAmount, row.currency)}</td>
                  <td data-label="Balance" className="text-right font-semibold">{money(row.balance, row.currency)}</td>
                  <td>{row.receiptNumber ? <>
                    <Link to={'/student/fees/receipts/' + encodeURIComponent(row.id)}
                      className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline print:hidden">
                      <FileText className="size-4 shrink-0" aria-hidden />Receipt {row.receiptNumber}
                    </Link>
                    <span className="hidden print:inline">{row.receiptNumber}</span>
                  </> : <span className="text-muted-foreground">No receipt</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <details className="text-sm print:hidden">
          <summary className="cursor-pointer font-semibold text-primary">Fee Policy</summary>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            Late payments incur a 5% surcharge after the 25th of the month. Results and transcripts will be withheld for students with outstanding balances exceeding {formatMoney(500, systemSettings.currency, { decimals: false })}.
          </p>
        </details>
      </>}
    </div>
  );
}
