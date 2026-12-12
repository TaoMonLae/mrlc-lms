import { RegisterResults, RegisterSummary } from '../../components/financial/RegisterTools';
import { useFinanceFilters } from '../../hooks/useFinanceFilters';
import { useApiList } from '../../hooks/useApiList';
import { LoadError } from '../../components/ui/load-error';
import { useState } from 'react';
import { Link } from 'react-router';
import { Plus, Search, ChevronRight } from 'lucide-react';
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

export default function BudgetsPage() {
  const { hasPermission } = usePermissions();
  const { systemSettings } = useSettings();
  const { filter, change, reset } = useFinanceFilters();
  const [searchTerm, setSearchTerm] = useState('');
  const clearFilters = reset || searchTerm ? () => { setSearchTerm(''); reset?.(); } : undefined;
  const yearFilter = filter('year');
  const setYearFilter = change('year');
  const statusFilter = filter('status');
  const setStatusFilter = change('status');
  const { data: budgets, loading, error, reload } = useApiList<any>('/api/budgets');

  const currencies = [...new Set([systemSettings.currency || 'MYR', ...budgets.map(b => b.currency)])];

  const currency = currencies.includes(filter('currency')) ? filter('currency') : currencies[0];
  const filteredBudgets = budgets.filter(b => {
    const matchesSearch = b.name.toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
                          (b.code && b.code.toLowerCase().includes(searchTerm.trim().toLowerCase()));
    const matchesYear = yearFilter === 'ALL' || b.fiscalYear.toString() === yearFilter;
    const matchesStatus = statusFilter === 'ALL' || b.status === statusFilter;
    return matchesSearch && matchesYear && matchesStatus && b.currency === currency;
  });

  const totalAllocated = filteredBudgets.reduce((sum, b) => sum + (b.allocatedAmount || 0), 0);
  const totalSpent = filteredBudgets.reduce((sum, b) => sum + (b.spentAmount || 0), 0);
  const totalRemaining = filteredBudgets.reduce((sum, b) => sum + (b.remainingAmount || 0), 0);
  const years = Array.from(new Set(budgets.map((b) => b.fiscalYear))).sort((a, b) => b - a);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'ACTIVE': return 'bg-green-100 text-green-800 border-green-200';
      case 'EXHAUSTED': return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'EXCEEDED': return 'bg-red-100 text-red-800 border-red-200';
      case 'ARCHIVED': return 'bg-muted text-foreground border-border';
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

  if (error) return <LoadError title="Budgets" message={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Budgets</h1>
          <p className="text-sm text-muted-foreground mt-1">Commitments include tax on approved, partially paid and paid expenses.</p>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          {hasPermission('manage_budgets') && (
            <Button className="bg-primary hover:bg-primary/90 text-primary-foreground w-full sm:w-auto" render={<Link to="/budgets/new" />} nativeButton={false}>
                <Plus className="mr-2 h-4 w-4" /> Create Budget
              </Button>
          )}
        </div>
      </div>

      <RegisterSummary loading={loading} items={[
        ['Allocated', formatMoney(totalAllocated, currency)],
        ['Committed', formatMoney(totalSpent, currency)],
        ['Remaining', formatMoney(totalRemaining, currency)],
        ['Utilization', totalAllocated ? `${(totalSpent * 100 / totalAllocated).toFixed(1)}%` : '—'],
      ]} />
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search budgets" placeholder="Search budgets..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        {currencies.length > 1 && <Select value={currency} onValueChange={change('currency')}>
          <SelectTrigger aria-label="Currency"><SelectValue /></SelectTrigger>
          <SelectContent>{currencies.map(code => <SelectItem key={code} value={code}>{code}</SelectItem>)}</SelectContent>
        </Select>}
        <Select value={yearFilter} onValueChange={setYearFilter}>
          <SelectTrigger aria-label="Year" className="w-full sm:w-[120px]">
            <SelectValue placeholder="All Years" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Years</SelectItem>
            {years.map(year => (
              <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Status" className="w-full sm:w-[140px]">
            <SelectValue placeholder="All Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Status</SelectItem>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="EXHAUSTED">Exhausted</SelectItem>
            <SelectItem value="EXCEEDED">Exceeded</SelectItem>
            <SelectItem value="ARCHIVED">Archived</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <RegisterResults loading={loading} count={filteredBudgets.length} reset={clearFilters} scope={currency} />
      <Card className="py-0">
        <div className="overflow-x-auto">
          <table className="finance-register">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Budget Name</th>
                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Code</th>
                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Fiscal Year</th>
                <th className="text-right py-3 px-4 text-sm font-medium text-muted-foreground">Allocated</th>
                <th className="text-right py-3 px-4 text-sm font-medium text-muted-foreground">Committed</th>
                <th className="text-right py-3 px-4 text-sm font-medium text-muted-foreground">Remaining</th>
                <th className="text-center py-3 px-4 text-sm font-medium text-muted-foreground">Status</th>
                <th className="text-center py-3 px-4 text-sm font-medium text-muted-foreground"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-muted-foreground">Loading...</td>
                </tr>
              ) : filteredBudgets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-muted-foreground">
                    {searchTerm || yearFilter !== 'ALL' || statusFilter !== 'ALL'
                      ? 'No budgets found matching your filters.'
                      : 'No budgets yet. Create your first budget to get started.'}
                  </td>
                </tr>
              ) : (
                filteredBudgets.map(budget => {
                  const percentUsed = budget.allocatedAmount > 0
                    ? (budget.spentAmount / budget.allocatedAmount) * 100
                    : 0;
                  const atThreshold = budget.status === 'ACTIVE' && percentUsed >= budget.alertThreshold * 100;

                  return (
                    <tr key={budget.id} className="border-b border-border hover:bg-muted/50">
                      <td className="py-3 px-4">
                        <Link className="font-semibold text-primary hover:underline" to={`/budgets/${budget.id}`}>{budget.name}</Link>
                        {budget.category && (
                          <Badge variant="outline" className="text-xs mt-1">
                            {getCategoryLabel(budget.category)}
                          </Badge>
                        )}
                      </td>
                      <td data-label="Code" className="py-3 px-4 text-muted-foreground">
                        {budget.code || '—'}
                      </td>
                      <td data-label="Fiscal year" className="py-3 px-4 text-muted-foreground">
                        {budget.fiscalYear}
                      </td>
                      <td data-label="Allocated" className="py-3 px-4 text-right font-medium text-foreground">
                        {formatMoney(budget.allocatedAmount, budget.currency || currency)}
                      </td>
                      <td data-label="Committed" className="py-3 px-4 text-right font-medium text-foreground">
                        <div>{formatMoney(budget.spentAmount, budget.currency || currency)}
                          <span className="block text-xs text-muted-foreground">{percentUsed.toFixed(1)}% used</span>
                        </div>
                      </td>
                      <td data-label="Remaining" className="py-3 px-4 text-right font-medium text-foreground">
                        {formatMoney(budget.remainingAmount, budget.currency || currency)}
                      </td>
                      <td data-label="Status" className="py-3 px-4 text-center">
                        <Badge className={`capitalize ${getStatusColor(atThreshold ? 'EXHAUSTED' : budget.status)}`}>
                          {atThreshold ? 'Near limit' : budget.status.toLowerCase()}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Button aria-label={`View budget ${budget.name ?? ""}`.trim()} variant="ghost" size="sm" className="h-8 w-8 p-0" render={<Link to={`/budgets/${budget.id}`} />} nativeButton={false}>
                            <ChevronRight className="h-4 w-4" />
                          </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
