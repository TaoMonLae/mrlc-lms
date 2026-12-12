import { useFinanceRecord } from '../../hooks/useFinanceRecord';
import { RegisterResults, RegisterSummary } from '../../components/financial/RegisterTools';
import { useFinanceFilters } from '../../hooks/useFinanceFilters';
import { useState, useMemo } from 'react';
import { LoadError } from '../../components/ui/load-error';
import { Link } from 'react-router';
import { Search, DollarSign, ArrowUpRight, CheckCircle2, AlertCircle, Download, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { usePermissions } from '../../lib/permissions';
import { format } from 'date-fns';
import { exportReportToCsv } from '../../lib/exportReport';
import { formatMoney } from '../../lib/locale';
import { useSettings } from '../../providers/SettingsProvider';
import { feeMonthLabel, feeMonthOptions } from '../../../shared/feePeriods';

type FeeRow = {
  id: string;
  studentId: string;
  student: {
    user?: { firstName: string; lastName: string };
    preferredName?: string;
    studentCode: string;
    class?: { name: string };
  };
  currency: string;
  amount: number;
  totalPaid: number;
  balance: number;
  status: string;
  paidDate: string | null;
};

export default function FeesDashboard() {
  const { hasPermission } = usePermissions();
  const { systemSettings } = useSettings();
  const { filter, change, reset } = useFinanceFilters();
  const [searchTerm, setSearchTerm] = useState('');
  const clearFilters = reset || searchTerm ? () => { setSearchTerm(''); reset?.(); } : undefined;
  const statusFilter = filter('status');
  const setStatusFilter = change('status');
  const classFilter = filter('class');
  const setClassFilter = change('class');
  const monthFilter = filter('month');
  const setMonthFilter = change('month', 'year', 'class', 'basis');
  const year = filter('year', '');
  const byDueDate = Boolean(year) && filter('basis') === 'due';
  const monthOptions = useMemo(() => feeMonthOptions(new Date(), 36, 12), []);
  const query = year
    ? `?year=${encodeURIComponent(year)}${byDueDate ? '&basis=due' : ''}`
    : monthFilter === 'ALL' ? '' : `?month=${encodeURIComponent(monthFilter)}`;
  const { record, loading, error, reload } = useFinanceRecord<FeeRow[]>(`/api/fees${query}`);
  const fees = (loading ? [] : record ?? []).map(row => ({
    ...row,
    studentName: [row.student.user?.firstName, row.student.user?.lastName].join(' ').trim() || row.student.preferredName || row.student.studentCode,
    studentIdNumber: row.student.studentCode,
    class: row.student.class?.name ?? '—',
    totalDue: row.amount,
    lastPaymentDate: row.paidDate,
  }));

  const currencies = [...new Set([systemSettings.currency || 'MYR', ...fees.map(f => f.currency).filter(Boolean)])];
  const currency = currencies.includes(filter('currency')) ? filter('currency') : currencies[0];
  const baseFilteredFees = fees.filter(f => {
    const matchesSearch = f.studentName.toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
                          f.studentIdNumber.toLowerCase().includes(searchTerm.trim().toLowerCase());
    const matchesClass = classFilter === 'ALL' || f.class === classFilter;
    return matchesSearch && matchesClass && (!f.currency || f.currency === currency);
  });
  const filteredFees = baseFilteredFees.filter((f) => statusFilter === 'ALL' || (statusFilter === 'OPEN' ? f.balance > 0 : f.status === statusFilter));

  const totalCollected = filteredFees.reduce((sum, f) => sum + (f.totalPaid ?? 0), 0);
  const totalOutstanding = filteredFees.reduce((sum, f) => sum + (f.balance ?? 0), 0);
  const collectionRate = totalCollected + totalOutstanding > 0
    ? Math.round((totalCollected / (totalCollected + totalOutstanding)) * 100)
    : 0;
  const classOptions = Array.from(new Set(fees.map((f) => f.class).filter((className) => className && className !== '—')));


  // Paid / partial / unpaid student counts (respect the active filters so the
  // breakdown matches what's shown in the table).
  const paidCount = baseFilteredFees.filter((f) => f.status === 'PAID').length;
  const partialCount = baseFilteredFees.filter((f) => f.status === 'PARTIAL').length;
  const unpaidCount = baseFilteredFees.filter((f) => f.status === 'UNPAID').length;
  if (error) return <LoadError title="Fees & Payments" message={error} onRetry={reload} />;
  const periodLabel = year ? `${byDueDate ? "Due in" : "Year"} ${year}` : monthFilter === 'ALL' ? 'All months' : feeMonthLabel(monthFilter);

  // Export the currently-filtered rows to CSV (client-side, no server round-trip).
  const exportCsv = () => {
    if (filteredFees.length === 0) return;
    const headers = ['Student', 'Student ID', 'Class', 'Status', 'Currency', 'Total Due', 'Paid', 'Balance', 'Last Payment'];
    const rows = filteredFees.map((f) => [
      f.studentName, f.studentIdNumber, f.class, f.status, currency,
      f.totalDue ?? 0, f.totalPaid ?? 0, f.balance ?? 0,
      f.lastPaymentDate ? format(new Date(f.lastPaymentDate), 'yyyy-MM-dd') : '',
    ]);
    const periodSlug = year || (monthFilter === 'ALL' ? 'all-months' : monthFilter);
    exportReportToCsv(`fees-${periodSlug}-${currency}-${new Date().toISOString().slice(0, 10)}`, { columns: headers, rows });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Fees & Payments</h1>
          <p className="text-sm text-muted-foreground mt-1">Manage student fees and track payments · {periodLabel}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
          {hasPermission('manage_fees') && (
            <>
              <Button variant="outline" render={<Link to="/reports/fees" />} nativeButton={false}>Fee report</Button>
              <Button variant="outline" onClick={exportCsv} disabled={filteredFees.length === 0}>
                <Download className="mr-2 h-4 w-4" /> Export CSV
              </Button>
              <Button className="col-span-2 w-full sm:w-auto" render={<Link to="/fees/payments/new" />} nativeButton={false}>
                <DollarSign className="mr-2 h-4 w-4" /> Record Payment
              </Button>
            </>
          )}
        </div>
      </div>

      <RegisterSummary loading={loading} items={[
        ['Total due', formatMoney(totalCollected + totalOutstanding, currency)],
        ['Collected', formatMoney(totalCollected, currency)],
        ['Outstanding', formatMoney(totalOutstanding, currency)],
        ['Collection rate', totalCollected + totalOutstanding ? `${collectionRate}%` : '—'],
      ]} />
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'ALL', label: 'All', count: baseFilteredFees.length, cls: 'bg-muted text-foreground' },
          { key: 'OPEN', label: 'Open balances', count: partialCount + unpaidCount, cls: 'bg-muted text-foreground' },
          { key: 'PAID', label: 'Paid', count: paidCount, cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400' },
          { key: 'PARTIAL', label: 'Partial', count: partialCount, cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400' },
          { key: 'UNPAID', label: 'Unpaid', count: unpaidCount, cls: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400' },
        ].map((s) => (
          <button
            key={s.key}
            aria-pressed={statusFilter === s.key}
            onClick={() => setStatusFilter(s.key)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition ${s.cls} ${statusFilter === s.key ? 'ring-2 ring-offset-1 ring-input dark:ring-offset-canvas' : 'opacity-90 hover:opacity-100'}`}
          >
            {s.label}
            <span className="rounded-full bg-white/60 px-1.5 dark:bg-black/20">{s.count}</span>
          </button>
        ))}
      </div>

      <RegisterResults count={filteredFees.length} loading={loading} reset={clearFilters} scope={`${periodLabel} · ${currency}`} />
      <div className="bg-card rounded-lg border border-border overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col lg:flex-row gap-3 items-center bg-muted/30">
          <div className="relative flex-1 w-full md:w-auto">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search fees" placeholder="Search by student name or ID..."
              className="pl-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex w-full flex-wrap gap-3 lg:w-auto">
            {currencies.length > 1 && <Select value={currency} onValueChange={change('currency')}>
              <SelectTrigger aria-label="Currency"><SelectValue /></SelectTrigger>
              <SelectContent>{currencies.map(code => <SelectItem key={code} value={code}>{code}</SelectItem>)}</SelectContent>
            </Select>}
            <Select value={year || monthFilter} onValueChange={setMonthFilter}>
              <SelectTrigger aria-label="Billing period" className="flex-1 lg:min-w-44">
                <CalendarDays className="h-4 w-4 text-muted-foreground" />
                <SelectValue placeholder="Billing month" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Months</SelectItem>
                {year && <SelectItem value={year}>{periodLabel}</SelectItem>}
                {monthOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={classFilter} onValueChange={setClassFilter}>
              <SelectTrigger aria-label="Class" className="flex-1 lg:min-w-32">
                <SelectValue placeholder="Class" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Classes</SelectItem>
                {classOptions.map((className) => (
                  <SelectItem key={className} value={className}>{className}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="finance-register text-sm text-left">
            <thead className="text-xs text-muted-foreground bg-muted/50 uppercase">
              <tr>
                <th className="px-6 py-4 font-medium">Student</th>
                <th className="px-6 py-4 font-medium">Class</th>
                <th className="px-6 py-4 font-medium">Status</th>
                <th className="px-6 py-4 font-medium text-right">Total Due</th>
                <th className="px-6 py-4 font-medium text-right">Balance</th>
                <th className="px-6 py-4 font-medium">Last Payment</th>
                <th className="px-6 py-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-muted-foreground">
                    Loading fee records...
                  </td>
                </tr>
              )}
              {!loading && filteredFees.map((fee) => (
                <tr key={fee.id} className="hover:bg-muted/50 transition-colors">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center text-blue-700 dark:text-blue-300 font-semibold text-xs">
                        {fee.studentName.charAt(0)}
                      </div>
                      <div>
                        <div className="font-medium text-foreground">{fee.studentName}</div>
                        <div className="text-xs text-muted-foreground">{fee.studentIdNumber}</div>
                      </div>
                    </div>
                  </td>
                  <td data-label="Class" className="px-6 py-4 text-muted-foreground">
                    {fee.class}
                  </td>
                  <td data-label="Status" className="px-6 py-4">
                    {fee.status === 'PAID' && <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-0 dark:bg-emerald-900/30 dark:text-emerald-400 py-0.5"><CheckCircle2 className="h-3 w-3 mr-1"/> Paid</Badge>}
                    {fee.status === 'PARTIAL' && <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-0 dark:bg-amber-900/30 dark:text-amber-400 py-0.5">Partial</Badge>}
                    {fee.status === 'UNPAID' && <Badge className="bg-red-100 text-red-800 hover:bg-red-100 border-0 dark:bg-red-900/30 dark:text-red-400 py-0.5"><AlertCircle className="h-3 w-3 mr-1"/> Unpaid</Badge>}
                  </td>
                  <td data-label="Total due" className="px-6 py-4 font-medium text-foreground text-right">
                    {formatMoney(fee.totalDue, fee.currency || currency)}
                  </td>
                  <td data-label="Balance" className="px-6 py-4 font-medium text-foreground text-right">
                    {formatMoney(fee.balance, fee.currency || currency)}
                  </td>
                  <td data-label="Last payment" className="px-6 py-4 text-muted-foreground">
                    {fee.lastPaymentDate ? format(new Date(fee.lastPaymentDate), 'MMM d, yyyy') : '-'}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Button aria-label={`View fees for ${fee.studentName}`} variant="ghost" size="sm" render={<Link to={`/fees/students/${fee.studentId}`} />} nativeButton={false}>
                       View <ArrowUpRight className="ml-1 h-3 w-3" />
                    </Button>
                  </td>
                </tr>
              ))}
              
              {!loading && filteredFees.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-muted-foreground">
                    No fee records found for {periodLabel.toLowerCase()} matching your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
