import { useApiList } from '../../hooks/useApiList';
import { LoadError } from '../../components/ui/load-error';
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { DollarSign, Calendar, User, CheckCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { usePermissions } from '../../lib/permissions';
import { formatMoney } from '../../lib/locale';
import { useSettings } from '../../providers/SettingsProvider';
import { RegisterSummary } from '../../components/financial/RegisterTools';
import { PayBalanceDialog } from '../../components/financial/PayBalanceDialog';

export default function FeeAssignmentsPage() {
  const [target, setTarget] = useState<any>(null);
  const { hasPermission } = usePermissions();
  const { systemSettings } = useSettings();
  const { data: assignments, loading, error, reload } = useApiList<any>('/api/fee-assignments');
  const [filter, setFilter] = useState('ALL');

  const currency = systemSettings.currency || 'MYR';



  const isOpen = (row: any) => !['PAID', 'WAIVED'].includes(row.status) && row.outstandingAmount > 0;
  const open = assignments.filter(isOpen);
  const outstanding = open.filter(row => row.feeItem.currency === currency).reduce((sum, row) => sum + row.outstandingAmount, 0);
  const filteredAssignments = assignments.filter(row => filter === 'ALL' || (filter === 'OPEN' ? isOpen(row) : row.status === filter));

  if (error) return <LoadError title="Fee Assignments" message={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <div className="flex justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Fee Assignments</h1>
          <p className="text-sm text-muted-foreground">View and manage student fee assignments</p>
        </div>
      </div>

      <RegisterSummary loading={loading} items={[
        ['Assignments', assignments.length], ['Open', open.length],
        ['Paid', assignments.filter(row => row.status === 'PAID').length],
        [`Outstanding (${currency})`, formatMoney(outstanding, currency)],
      ]} />
      <div className="flex flex-wrap gap-2">
        {['ALL', 'OPEN', 'PAID'].map(option => <Button key={option} aria-pressed={filter === option}
          variant={filter === option ? 'default' : 'outline'} size="sm" onClick={() => setFilter(option)}>
          {option === 'ALL' ? 'All' : option === 'OPEN' ? 'Open balances' : 'Paid'}
        </Button>)}
      </div>
      {target && <PayBalanceDialog
        payment={{ assignmentId: target.id, balance: target.outstandingAmount, description: `${target.student.studentCode} · ${target.feeItem.name}` }}
        currency={target.feeItem.currency} onClose={() => setTarget(null)} onPaid={() => { setTarget(null); reload(); }} />}

      {loading ? (
        <div className="flex justify-center items-center h-64">Loading...</div>
      ) : (
        <Card className="py-0">
          <CardContent className="overflow-x-auto p-0">
            {filteredAssignments.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No assignments found</div>
            ) : (
              <table className="finance-register">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Student</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Fee Item</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Balance</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Due Date</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Status</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredAssignments.map(assignment => (
                    <tr key={assignment.id} className="hover:bg-muted/50">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <User className="h-4 w-4 text-muted-foreground" />
                          <span className="font-medium text-foreground">
                            {assignment.student?.preferredName || assignment.student?.studentCode}
                          </span>
                        </div>
                      </td>
                      <td data-label="Fee item" className="px-6 py-4 text-sm text-muted-foreground">{assignment.feeItem?.name}</td>
                      <td data-label="Balance" className="px-6 py-4">
                        <div className="font-semibold">{formatMoney(assignment.outstandingAmount, assignment.feeItem.currency)}</div>
                      </td>
                      <td data-label="Due date" className="px-6 py-4 text-sm text-muted-foreground">
                        <div className="flex items-center gap-2">
                          <Calendar className="h-4 w-4" />
                          {new Date(assignment.dueDate).toLocaleDateString()}
                        </div>
                      </td>
                      <td data-label="Status" className="px-6 py-4">
                        <Badge className={
                          assignment.status === 'PAID' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'
                        } variant="outline">
                          {assignment.status}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {assignment.feePaymentId && <Button variant="ghost" size="sm" render={<Link to={`/fees/receipts/${assignment.feePaymentId}`} />} nativeButton={false}>Receipt</Button>}
                        {hasPermission('manage_fee_structures') && isOpen(assignment) && (
                          <Button variant="outline" size="sm" onClick={() => setTarget(assignment)}>
                            <CheckCircle className="h-4 w-4 mr-2" />
                            Record Payment
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
