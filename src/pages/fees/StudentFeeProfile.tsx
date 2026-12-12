import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { usePermissions } from '../../lib/permissions';
import { ArrowLeft, FileText, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PayBalanceDialog } from '../../components/financial/PayBalanceDialog';
import { RegisterSummary } from '../../components/financial/RegisterTools';
import { LoadError } from '../../components/ui/load-error';
import { format } from 'date-fns';
import { formatMoney } from '../../lib/locale';
import { useSettings } from '../../providers/SettingsProvider';
import { useFinanceRecord } from '../../hooks/useFinanceRecord';

const statusBadge: Record<string, string> = {
  PAID: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  PARTIAL: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  OVERDUE: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  WAIVED: 'bg-muted text-muted-foreground',
};

type FeeRecord = {
  id: string;
  amount: number;
  paidAmount: number;
  balance: number;
  discountAmount: number;
  paidDate?: string;
  createdAt: string;
  receiptNumber?: string;
  feeType?: string;
  description: string;
  currency: string;
  status: string;
  assignmentId?: string;
};

type FeeProfile = {
  rows: FeeRecord[];
  student: { preferredName?: string; studentCode: string; user?: { firstName: string; lastName: string } };
};

export default function StudentFeeProfile() {
  const { id } = useParams();
  const { hasPermission } = usePermissions();
  const { systemSettings } = useSettings();
  const [payTarget, setPayTarget] = useState<FeeRecord | null>(null);
  const currency = systemSettings.currency || 'MYR';
  const canManage = hasPermission('manage_fees');
  const { record, loading, error, reload } = useFinanceRecord<FeeProfile>(`/api/fees?studentId=${id}&profile=1`);
  const student = loading ? null : record?.student;
  const payments = record?.rows ?? [];
  useEffect(() => setPayTarget(null), [id]);

  if (error) return <LoadError title="Fee Profile" message={error} onRetry={reload} />;
  const currencies = [...new Set(payments.map(row => row.currency || currency))];

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-10">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div>
          <Button variant="ghost" size="sm" className="-ml-3 mb-2 text-muted-foreground hover:text-foreground" render={<Link to="/fees" />} nativeButton={false}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Fees Dashboard
          </Button>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Fee Profile</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {student ? `${student.preferredName || [student.user?.firstName, student.user?.lastName].join(' ').trim()} (${student.studentCode})` : 'Loading student…'}
          </p>
        </div>

        {canManage && (
           <Button className="bg-primary hover:bg-primary/90 text-primary-foreground" render={<Link to={`/fees/payments/new?studentId=${id}`} />} nativeButton={false}>
             <Plus className="mr-2 h-4 w-4" /> New charge
           </Button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          <span className="ml-3 text-muted-foreground">Loading fee data...</span>
        </div>
      ) : (
        <>
        {currencies.map(code => {
          const active = payments.filter(p => p.status !== 'WAIVED' && (p.currency || currency) === code);
          const total = active.reduce((sum, row) => sum + row.amount, 0);
          const paid = active.reduce((sum, row) => sum + row.paidAmount, 0);
          return <RegisterSummary key={code} loading={loading} items={[
            ['Total due', formatMoney(total, code)], ['Paid', formatMoney(paid, code)],
            ['Outstanding', formatMoney(Math.max(0, total - paid), code)],
          ]} />;
        })}
      <div className="bg-card rounded-sm border border-border shadow-sm overflow-hidden mt-8">
        <div className="p-6 border-b border-border flex justify-between items-center">
           <h2 className="text-lg font-semibold text-foreground">Payment History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="finance-register text-left">
            <thead className="text-xs text-muted-foreground bg-muted/50 uppercase">
              <tr>
                <th className="px-6 py-4 font-medium">Date</th>
                <th className="px-6 py-4 font-medium">Receipt No</th>
                <th className="px-6 py-4 font-medium">Description</th>
                <th className="px-6 py-4 font-medium">Status</th>
                <th className="px-6 py-4 font-medium text-right">Amount Due</th>
                <th className="px-6 py-4 font-medium text-right">Paid</th>
                <th className="px-6 py-4 font-medium text-right">Balance</th>
                <th className="px-6 py-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {payments.map((payment) => {
                const paid = payment.status === 'WAIVED' ? 0 : (payment.paidAmount ?? (payment.status === 'PAID' ? payment.amount : 0));
                const bal = payment.status === 'WAIVED' ? 0 : (payment.balance ?? Math.max(0, (payment.amount || 0) - paid));
                const isRealCharge = !payment.id.startsWith('assignment-');
                return (
                <tr key={payment.id} className="hover:bg-muted/50 transition-colors">
                  <td data-label="Date" className="px-6 py-4 text-muted-foreground">
                    {(() => { const d = payment.paidDate || payment.createdAt; return d ? format(new Date(d), 'MMM d, yyyy') : 'N/A'; })()}
                  </td>
                  <td data-label="Receipt" className="px-6 py-4 font-medium text-foreground">
                    {payment.receiptNumber || 'N/A'}
                  </td>
                  <td data-label="Description" className="px-6 py-4 text-muted-foreground">
                     {payment.feeType || payment.description || 'Fee Payment'}
                     {payment.discountAmount > 0 && (
                       <span className="block text-xs text-muted-foreground">Discount applied: {formatMoney(payment.discountAmount, payment.currency || currency)}</span>
                     )}
                  </td>
                  <td data-label="Status" className="px-6 py-4">
                    <Badge className={`border-0 ${statusBadge[payment.status] || ''}`} variant="outline">{payment.status === 'WAIVED' ? 'VOIDED' : payment.status}</Badge>
                  </td>
                  <td data-label="Amount due" className="px-6 py-4 font-medium text-foreground text-right">
                    {formatMoney(payment.amount || 0, payment.currency || currency)}
                  </td>
                  <td data-label="Paid" className="px-6 py-4 text-muted-foreground text-right">
                    {formatMoney(paid, payment.currency || currency)}
                  </td>
                  <td data-label="Balance" className={`px-6 py-4 text-right font-medium ${bal > 0 ? 'text-red-600' : 'text-muted-foreground'}`}>
                    {formatMoney(bal, payment.currency || currency)}
                  </td>
                  <td data-label="Actions" className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {payment.receiptNumber && (
                        <Button variant="ghost" size="sm" render={<Link to={`/fees/receipts/${payment.id}`} />} nativeButton={false}>
                             <FileText className="mr-2 h-4 w-4" /> Receipt
                        </Button>
                      )}
                      {canManage && bal > 0 && (
                        <Button variant="outline" size="sm" onClick={() => setPayTarget(isRealCharge ? payment : { ...payment, assignmentId: payment.id.slice('assignment-'.length) })}>
                          Pay Balance
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
              {payments.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-muted-foreground">
                    No payment history found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {payTarget && (
        <PayBalanceDialog
          payment={payTarget}
          currency={payTarget.currency || currency}
          onClose={() => setPayTarget(null)}
          onPaid={() => { setPayTarget(null); reload(); }}
        />
      )}
    </div>
  );
}
