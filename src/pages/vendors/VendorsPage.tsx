import { useState } from 'react';
import { Link } from 'react-router';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RegisterResults, RegisterSummary } from '../../components/financial/RegisterTools';
import { LoadError } from '../../components/ui/load-error';
import { useApiList } from '../../hooks/useApiList';
import { useFinanceFilters } from '../../hooks/useFinanceFilters';
import { usePermissions } from '../../lib/permissions';
import { formatMoney } from '../../lib/locale';
import { useSettings } from '../../providers/SettingsProvider';
import { apiSend } from '../../lib/api';

interface Vendor {
  id: string;
  name: string;
  code: string;
  category?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  city?: string;
  isActive: boolean;
  purchaseCurrency: string;
  totalPurchases: number;
  purchaseCount: number;
  _count: { expenses: number };
}

export default function VendorsPage() {
  const { hasPermission } = usePermissions();
  const { systemSettings } = useSettings();
  const canManage = hasPermission('manage_vendors');
  const { data: vendors, setData, loading, error, reload } = useApiList<Vendor>('/api/vendors');
  const [search, setSearch] = useState('');
  const { filter, change, reset } = useFinanceFilters();
  const [target, setTarget] = useState<Vendor | null>(null);
  const [deleting, setDeleting] = useState(false);
  const currency = vendors[0]?.purchaseCurrency || systemSettings.currency || 'MYR';
  const categories = [...new Set(vendors.map(v => v.category).filter(Boolean))].sort();
  const query = search.trim().toLowerCase();
  const rows = vendors.filter(vendor => {
    if (filter('category') !== 'ALL' && vendor.category !== filter('category')) return false;
    if (filter('status') !== 'ALL' && vendor.isActive !== (filter('status') === 'active')) return false;
    return [vendor.name, vendor.code, vendor.email, vendor.contactPerson, vendor.phone, vendor.city]
      .some(value => value?.toLowerCase().includes(query));
  });

  async function deleteVendor() {
    if (!target || deleting) return;
    setDeleting(true);
    try {
      await apiSend(`/api/vendors/${target.id}`, 'DELETE');
      setData(previous => previous.filter(row => row.id !== target.id));
      toast.success(`${target.name} deleted`);
      setTarget(null);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not delete vendor');
    } finally {
      setDeleting(false);
    }
  }

  if (error) return <LoadError title="Vendors" message={error} onRetry={reload} />;

  return <div className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Vendors</h1>
        <p className="mt-1 text-sm text-muted-foreground">Suppliers and service providers. Purchases include approved expenses and tax in {currency}.</p>
      </div>
      {canManage && <Button render={<Link to="/vendors/new" />} nativeButton={false}><Plus />Add Vendor</Button>}
    </header>
    <RegisterSummary loading={loading} items={[
      ['Vendors', rows.length],
      ['Active', rows.filter(v => v.isActive).length],
      ['Approved invoices', rows.reduce((sum, v) => sum + v.purchaseCount, 0)],
      ['Purchases', formatMoney(rows.reduce((sum, v) => sum + v.totalPurchases, 0), currency)],
    ]} />
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="relative col-span-2">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label="Search vendors" placeholder="Search by vendor, code or contact" value={search} onChange={event => setSearch(event.target.value)} className="pl-10" />
      </div>
      <Select value={filter('category')} onValueChange={change('category')}>
        <SelectTrigger aria-label="Category" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">All categories</SelectItem>
          {categories.map(category => <SelectItem key={category} value={category}>{category}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={filter('status')} onValueChange={change('status')}>
        <SelectTrigger aria-label="Vendor status" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">All statuses</SelectItem>
          <SelectItem value="active">Active</SelectItem>
          <SelectItem value="inactive">Inactive</SelectItem>
        </SelectContent>
      </Select>
    </div>
    <RegisterResults count={rows.length} loading={loading} reset={search || reset ? () => { setSearch(''); reset?.(); } : undefined} />
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="finance-register text-left">
        <thead><tr>
          <th>Vendor</th><th>Contact</th><th>Status</th><th className="text-right">Purchases</th>
          <th className="text-right">Expenses</th><th className="text-right">Actions</th>
        </tr></thead>
        <tbody className="divide-y divide-border">
          {!rows.length && <tr><td colSpan={6} className="text-center text-muted-foreground">
            {loading ? 'Loading vendors…' : vendors.length ? 'No vendors match these filters.' : 'No vendors yet.'}
          </td></tr>}
          {rows.map(v => <tr key={v.id} className="hover:bg-muted/40">
            <td><div>
              <Link className="font-semibold text-primary hover:underline" to={`/vendors/${v.id}`}>{v.name}</Link>
              <div className="text-xs text-muted-foreground">{[v.code, v.category, v.city].filter(Boolean).join(' · ')}</div>
            </div></td>
            <td data-label="Contact"><div>
              {v.contactPerson}
              {v.email && <a className="block text-primary hover:underline" href={`mailto:${v.email}`}>{v.email}</a>}
              {v.phone && <a className="block text-muted-foreground hover:underline" href={`tel:${v.phone}`}>{v.phone}</a>}
              {!v.contactPerson && !v.email && !v.phone && '—'}
            </div></td>
            <td data-label="Status"><Badge variant={v.isActive ? 'outline' : 'secondary'}>{v.isActive ? 'Active' : 'Inactive'}</Badge></td>
            <td data-label="Purchases" className="text-right font-medium">{formatMoney(v.totalPurchases, currency)}</td>
            <td data-label="Expenses" className="text-right">
              {v._count.expenses ? <Link className="text-primary underline underline-offset-4" to={`/expenses?vendorId=${v.id}`}>{v._count.expenses} {v._count.expenses === 1 ? 'expense' : 'expenses'}</Link> : '—'}
            </td>
            <td className="text-right"><div className="flex justify-end gap-1">
              <Button variant="ghost" size="sm" render={<Link to={`/vendors/${v.id}`} />} nativeButton={false}>View</Button>
              {canManage && <>
                <Button aria-label={`Edit ${v.name}`} variant="ghost" size="icon-sm" render={<Link to={`/vendors/${v.id}/edit`} />} nativeButton={false}><Pencil /></Button>
                {!v._count.expenses && <Button aria-label={`Delete ${v.name}`} variant="ghost" size="icon-sm" className="text-destructive" onClick={() => setTarget(v)}><Trash2 /></Button>}
              </>}
            </div></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <Dialog open={!!target} onOpenChange={open => { if (!open && !deleting) setTarget(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {target?.name}?</DialogTitle>
          <DialogDescription>This permanently removes the vendor and their contact details.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={deleting} onClick={() => setTarget(null)}>Cancel</Button>
          <Button variant="destructive" disabled={deleting} onClick={deleteVendor}>{deleting ? 'Deleting…' : 'Delete vendor'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
