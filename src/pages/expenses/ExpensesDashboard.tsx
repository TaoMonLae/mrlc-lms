import { RegisterResults, RegisterSummary } from '../../components/financial/RegisterTools';
import { useFinanceFilters } from '../../hooks/useFinanceFilters';
import React, { useState, useEffect, useMemo } from 'react';
import { LoadError } from '../../components/ui/load-error';
import { Link } from 'react-router';
import { Plus, Search, Receipt, Printer, FileSpreadsheet, Pencil, Trash2, CalendarDays } from 'lucide-react';
import { toast } from 'sonner';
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
import { Card } from '@/components/ui/card';
import { usePermissions } from '../../lib/permissions';
import { formatMoney } from '../../lib/locale';
import { useSettings } from '../../providers/SettingsProvider';
import { exportReportToExcel } from '../../lib/exportReport';
import { PrintLayout } from '../../components/reports/PrintLayout';
import { feeMonthLabel, feeMonthOptions } from '../../../shared/feePeriods';

const expenseGrossAmount = (expense: any) => expense.totalAmount ?? ((expense.amount || 0) + (expense.taxAmount || 0));
const expensePaidAmount = (expense: any) => Array.isArray(expense.payments)
  ? expense.payments.reduce((sum: number, payment: any) => sum + (payment.amount || 0), 0)
  : 0;

export default function ExpensesDashboard() {
  const { hasPermission } = usePermissions();
  const { systemSettings } = useSettings();
  const { filter, change, reset } = useFinanceFilters();
  const [searchTerm, setSearchTerm] = useState('');
  const clearFilters = reset || searchTerm ? () => { setSearchTerm(''); reset?.(); } : undefined;
  const vendorId = filter('vendorId', '');
  const budgetId = filter('budgetId', '');
  const year = filter('year', '');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const statusFilter = filter('status');
  const setStatusFilter = change('status');
  const categoryFilter = filter('category');
  const setCategoryFilter = change('category');
  const sourceFilter = filter('source');
  const setSourceFilter = change('source');
  const monthFilter = filter('month');
  const setMonthFilter = change('month', 'year');
  const [expenses, setExpenses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const monthOptions = useMemo(() => feeMonthOptions(new Date(), 36, 12), []);

  const currencies = [...new Set([systemSettings.currency || 'MYR', ...expenses.map(e => e.currency)])];
  const currency = currencies.includes(filter('currency')) ? filter('currency') : currencies[0];

  useEffect(() => {
    const controller = new AbortController();
    const token = sessionStorage.getItem('auth_token');
    const headers = { Authorization: `Bearer ${token}` };

    const loadExpenses = async () => {
      try {
        setLoading(true);
        setError('');
        const all = [];
        let page = 1;
        let totalPages = 1;
        do {
          const response = await fetch(`/api/expenses?limit=100&page=${page}&summary=false`, { headers, signal: controller.signal });
          const body = await response.json();
          if (!response.ok || !Array.isArray(body.data)) throw new Error(body.error || 'Failed to load expenses');
          all.push(...body.data);
          totalPages = body.pagination?.totalPages || 1;
          page++;
        } while (page <= totalPages);
        if (!controller.signal.aborted) setExpenses(all);
      } catch (error: any) {
        if (error?.name === 'AbortError') return;
        setExpenses([]);
        setError(error?.message || 'Failed to load expenses');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadExpenses();
    return () => controller.abort();
  }, [revision]);

  const filteredExpenses = expenses.filter(e => {
    if (e.currency !== currency || (vendorId && e.vendorId !== vendorId) || (budgetId && e.budgetId !== budgetId)) return false;
    if (year && !e.expenseDate.startsWith(year + '-')) return false;
    const studentName = `${e.student?.user?.firstName || ''} ${e.student?.user?.lastName || ''}`.trim();
    const matchesSearch = e.title.toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
                          (e.vendor?.name && e.vendor.name.toLowerCase().includes(searchTerm.trim().toLowerCase())) ||
                          (e.merchantName && e.merchantName.toLowerCase().includes(searchTerm.trim().toLowerCase())) ||
                          (studentName && studentName.toLowerCase().includes(searchTerm.trim().toLowerCase())) ||
                          (e.student?.preferredName && e.student.preferredName.toLowerCase().includes(searchTerm.trim().toLowerCase())) ||
                          (e.student?.studentCode && e.student.studentCode.toLowerCase().includes(searchTerm.trim().toLowerCase())) ||
                          (e.receiptReference && e.receiptReference.toLowerCase().includes(searchTerm.trim().toLowerCase())) ||
                          (e.vendorInvoiceNo && e.vendorInvoiceNo.toLowerCase().includes(searchTerm.trim().toLowerCase()));
    const matchesStatus = statusFilter === 'ALL' || e.status === statusFilter;
    const matchesCategory = categoryFilter === 'ALL' || e.category === categoryFilter;
    const matchesMonth = monthFilter === 'ALL' || String(e.expenseDate || '').slice(0, 7) === monthFilter;
    const matchesSource = sourceFilter === 'ALL' || e.source === sourceFilter;
    return matchesSearch && matchesStatus && matchesCategory && matchesMonth && matchesSource;
  });

  const trackableExpenses = filteredExpenses.filter((expense) => expense.currency === currency && !['REJECTED', 'CANCELLED'].includes(expense.status));
  const totalAmount = trackableExpenses.reduce((sum, expense) => sum + expenseGrossAmount(expense), 0);
  const paidAmount = trackableExpenses.reduce((sum, expense) => sum + expensePaidAmount(expense), 0);
  const pendingAmount = trackableExpenses.reduce(
    (sum, expense) => sum + Math.max(0, expenseGrossAmount(expense) - expensePaidAmount(expense)),
    0,
  );
  const pendingApproval = filteredExpenses.filter(e => e.status === 'PENDING_APPROVAL').length;

  const categoryOptions = Array.from(new Set(expenses.map((e) => e.category)));

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'PAID': return 'bg-green-100 text-green-800 border-green-200';
      case 'APPROVED': return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'PARTIAL': return 'bg-lavender text-accent-purple border-border';
      case 'PENDING_APPROVAL': return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'REJECTED': return 'bg-red-100 text-red-800 border-red-200';
      case 'CANCELLED': return 'bg-muted text-foreground border-border';
      default: return 'bg-muted text-foreground border-border';
    }
  };

  const getCategoryLabel = (category: string) => {
    const labels: Record<string, string> = {
      OPERATIONAL: 'Operational',
      ACADEMIC: 'Academic',
      STAFF_COSTS: 'Staff Costs',
      FOOD_CATERING: 'Food & Catering',
      TRANSPORTATION: 'Transportation',
      FACILITY: 'Facility',
      TECHNOLOGY: 'Technology',
      EVENT: 'Event',
      ADMINISTRATIVE: 'Administrative',
      OTHER: 'Other',
    };
    return labels[category] || category;
  };

  const handleExportExcel = () => {
    exportReportToExcel({
      title: 'Expenses',
      subtitle: `${filteredExpenses.length} expense${filteredExpenses.length === 1 ? '' : 's'}`,
      filename: monthFilter === 'ALL' ? 'expenses' : `expenses-${monthFilter}`,
      summary: [
        { label: 'Total Expenses', value: formatMoney(totalAmount, currency) },
        { label: 'Paid', value: formatMoney(paidAmount, currency) },
        { label: 'Outstanding', value: formatMoney(pendingAmount, currency) },
        { label: 'Awaiting Approval', value: String(pendingApproval) },
      ],
      sections: [
        {
          heading: 'Expenses',
          columns: ['Title', 'Category', 'Source', 'Payee', 'Date', 'Amount', 'Status'],
          rows: filteredExpenses.map((e) => [
            e.title,
            getCategoryLabel(e.category),
            e.source === 'STUDENT_DUTY' ? 'Student duty' : 'Finance',
            e.vendor?.name || e.merchantName || '-',
            new Date(e.expenseDate).toLocaleDateString(),
            formatMoney(expenseGrossAmount(e), e.currency || currency),
            e.status.replace('_', ' '),
          ]),
        },
      ],
    });
  };

  const handleDelete = async (expense: any) => {
    if (!confirm(`Delete expense "${expense.title}"? This cannot be undone.`)) return;

    const token = sessionStorage.getItem('auth_token');
    try {
      const response = await fetch(`/api/expenses/${expense.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Failed to delete expense');
      }

      setExpenses((prev) => prev.filter((e) => e.id !== expense.id));
      toast.success('Expense deleted successfully');
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete expense');
    }
  };

  if (error) return <LoadError title="Expenses" message={error} onRetry={() => setRevision(value => value + 1)} />;
  const activeFilters: Record<string, string> = { Currency: currency };
  if (vendorId) activeFilters.Vendor = expenses.find(e => e.vendorId === vendorId)?.vendor?.name || 'Selected vendor';
  if (budgetId) activeFilters.Budget = expenses.find(e => e.budgetId === budgetId)?.budget?.name || 'Selected budget';
  if (year) activeFilters.Year = year;
  if (searchTerm) activeFilters['Search'] = searchTerm;
  if (statusFilter !== 'ALL') activeFilters['Status'] = statusFilter.replace('_', ' ');
  if (categoryFilter !== 'ALL') activeFilters['Category'] = getCategoryLabel(categoryFilter);
  if (monthFilter !== 'ALL') activeFilters['Month'] = feeMonthLabel(monthFilter);
  if (sourceFilter !== 'ALL') activeFilters['Source'] = sourceFilter === 'STUDENT_DUTY' ? 'Student duty' : 'Finance';

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Expenses</h1>
          <p className="text-sm text-muted-foreground mt-1">Track and manage school expenses.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button variant="outline" className="w-full sm:w-auto" disabled={!filteredExpenses.length} onClick={handleExportExcel}>
            <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel
          </Button>
          <Button variant="outline" className="w-full sm:w-auto" disabled={!filteredExpenses.length} onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" /> Print / PDF
          </Button>
          {hasPermission('manage_expenses') && (
            <Button className="col-span-2" render={<Link to="/expenses/new" />} nativeButton={false}>
                <Plus className="mr-2 h-4 w-4" /> New Expense
              </Button>
          )}
        </div>
      </div>

      <RegisterSummary loading={loading} items={[
        ['Gross expenses', formatMoney(totalAmount, currency)],
        ['Paid', formatMoney(paidAmount, currency)],
        ['Outstanding', formatMoney(pendingAmount, currency)],
        ['Awaiting approval', pendingApproval],
      ]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:hidden">
        <div className="relative col-span-2 lg:col-span-4">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search expenses" placeholder="Search expenses..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        {currencies.length > 1 && <Select value={currency} onValueChange={change('currency')}>
          <SelectTrigger aria-label="Currency"><SelectValue /></SelectTrigger>
          <SelectContent>{currencies.map(code => <SelectItem key={code} value={code}>{code}</SelectItem>)}</SelectContent>
        </Select>}
        <Select value={monthFilter} onValueChange={setMonthFilter}>
          <SelectTrigger aria-label="Month" className="w-full min-w-0">
            <CalendarDays className="mr-2 h-4 w-4 text-muted-foreground" />
            <SelectValue placeholder="Expense month" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Months</SelectItem>
            {monthOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Status" className="w-full min-w-0">
            <SelectValue placeholder="All Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Status</SelectItem>
            <SelectItem value="DRAFT">Draft</SelectItem>
            <SelectItem value="PENDING_APPROVAL">Pending Approval</SelectItem>
            <SelectItem value="APPROVED">Approved</SelectItem>
            <SelectItem value="PARTIAL">Partially Paid</SelectItem>
            <SelectItem value="PAID">Paid</SelectItem>
            <SelectItem value="REJECTED">Rejected</SelectItem>
            <SelectItem value="CANCELLED">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger aria-label="Category" className="w-full min-w-0">
            <SelectValue placeholder="All Categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Categories</SelectItem>
            {categoryOptions.map(cat => (
              <SelectItem key={cat} value={cat}>{getCategoryLabel(cat)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sourceFilter} onValueChange={setSourceFilter}>
          <SelectTrigger aria-label="Source" className="w-full min-w-0">
            <SelectValue placeholder="All Sources" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Sources</SelectItem>
            <SelectItem value="FINANCE">Finance Office</SelectItem>
            <SelectItem value="STUDENT_DUTY">Student Duty</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Expenses Table */}
      <RegisterResults count={filteredExpenses.length} loading={loading} reset={clearFilters}
        scope={[currency, year, activeFilters.Vendor, activeFilters.Budget].filter(Boolean).join(' · ')} />
      <Card className="py-0 print:hidden">
        <div className="overflow-x-auto">
          <table className="finance-register">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Expense</th>
                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Category</th>
                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Source</th>
                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Payee</th>
                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Date</th>
                <th className="text-right py-3 px-4 text-sm font-medium text-muted-foreground">Amount</th>
                <th className="text-center py-3 px-4 text-sm font-medium text-muted-foreground">Status</th>
                <th className="text-center py-3 px-4 text-sm font-medium text-muted-foreground"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-muted-foreground">Loading...</td>
                </tr>
              ) : filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-muted-foreground">
                    {clearFilters
                      ? 'No expenses found matching your filters.'
                      : 'No expenses yet. Create your first expense to get started.'}
                  </td>
                </tr>
              ) : (
                filteredExpenses.map(expense => (
                  <tr key={expense.id} className="border-b border-border hover:bg-muted/50">
                    <td className="py-3 px-4">
                      <Link className="font-semibold text-primary hover:underline" to={`/expenses/${expense.id}`}>{expense.title}</Link>
                      {expense.vendorInvoiceNo && (
                        <div className="text-xs text-muted-foreground">{expense.vendorInvoiceNo}</div>
                      )}
                    </td>
                    <td data-label="Category" className="py-3 px-4">
                      <Badge variant="outline" className="text-xs">
                        {getCategoryLabel(expense.category)}
                      </Badge>
                    </td>
                    <td data-label="Source" className="py-3 px-4">
                      {expense.source === 'STUDENT_DUTY' ? (
                        <div>
                          <Badge variant="outline" className="border-academic-teal/30 bg-academic-teal/10 text-academic-teal">Student duty</Badge>
                          <p className="mt-1 text-xs text-muted-foreground">{expense.student?.preferredName || `${expense.student?.user?.firstName || ''} ${expense.student?.user?.lastName || ''}`.trim() || expense.student?.studentCode}</p>
                        </div>
                      ) : <span className="text-sm text-muted-foreground">Finance office</span>}
                    </td>
                    <td data-label="Payee" className="py-3 px-4 text-muted-foreground">
                      {expense.vendor?.name || expense.merchantName || '—'}
                    </td>
                    <td data-label="Date" className="py-3 px-4 text-muted-foreground">
                      {new Date(expense.expenseDate).toLocaleDateString()}
                    </td>
                    <td data-label="Amount" className="py-3 px-4 text-right font-medium text-foreground">
                      {formatMoney(expenseGrossAmount(expense), expense.currency || currency)}
                    </td>
                    <td data-label="Status" className="py-3 px-4 text-center">
                      <Badge className={`capitalize ${getStatusColor(expense.status)}`}>
                        {expense.status.toLowerCase().replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Button aria-label="View expense" variant="ghost" size="sm" className="h-8 w-8 p-0" render={<Link to={`/expenses/${expense.id}`} />} nativeButton={false}>
                            <Receipt className="h-4 w-4" />
                          </Button>
                        {hasPermission('manage_expenses') && expense.status === 'DRAFT' && (
                          <>
                            <Button aria-label="Edit" variant="ghost" size="sm" className="h-8 w-8 p-0" render={<Link to={`/expenses/${expense.id}/edit`} />} nativeButton={false}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                            <Button aria-label="Delete"
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-red-600 hover:text-red-700"
                              onClick={() => handleDelete(expense)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Print-only branded view */}
      <div className="hidden print:block">
        <PrintLayout title="Expenses" filters={activeFilters}>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div className="border border-input p-3 rounded text-center">
              <p className="text-xs text-muted-foreground uppercase font-bold">Total Expenses</p>
              <p className="text-lg font-bold mt-1">{formatMoney(totalAmount, currency)}</p>
            </div>
            <div className="border border-input p-3 rounded text-center">
              <p className="text-xs text-muted-foreground uppercase font-bold">Paid</p>
              <p className="text-lg font-bold mt-1">{formatMoney(paidAmount, currency)}</p>
            </div>
            <div className="border border-input p-3 rounded text-center">
              <p className="text-xs text-muted-foreground uppercase font-bold">Outstanding</p>
              <p className="text-lg font-bold mt-1">{formatMoney(pendingAmount, currency)}</p>
            </div>
            <div className="border border-input p-3 rounded text-center">
              <p className="text-xs text-muted-foreground uppercase font-bold">Awaiting Approval</p>
              <p className="text-lg font-bold mt-1">{pendingApproval}</p>
            </div>
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="text-left p-2">Expense</th>
                <th className="text-left p-2">Category</th>
                <th className="text-left p-2">Student / payee</th>
                <th className="text-left p-2">Date</th>
                <th className="text-right p-2">Amount</th>
                <th className="text-left p-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center p-4 text-muted-foreground">No expenses to show.</td>
                </tr>
              ) : (
                filteredExpenses.map((expense) => (
                  <tr key={expense.id}>
                    <td className="p-2">
                      {expense.title}
                      {expense.vendorInvoiceNo && (
                        <span className="text-muted-foreground"> ({expense.vendorInvoiceNo})</span>
                      )}
                    </td>
                    <td className="p-2">{getCategoryLabel(expense.category)}</td>
                    <td className="p-2">{expense.source === 'STUDENT_DUTY' && <div>Student duty · {expense.student?.preferredName || `${expense.student?.user?.firstName || ''} ${expense.student?.user?.lastName || ''}`.trim()} {expense.student?.studentCode}</div>}{expense.merchantName || expense.vendor?.name || '-'}</td>
                    <td className="p-2">{new Date(expense.expenseDate).toLocaleDateString()}</td>
                    <td className="text-right p-2">{formatMoney(expenseGrossAmount(expense), expense.currency || currency)}</td>
                    <td className="p-2">{expense.status.toLowerCase().replace('_', ' ')}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="font-bold">
                <td className="p-2" colSpan={4}>Total</td>
                <td className="text-right p-2">{formatMoney(totalAmount, currency)}</td>
                <td className="p-2"></td>
              </tr>
            </tfoot>
          </table>
        </PrintLayout>
      </div>
    </div>
  );
}
