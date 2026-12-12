import { RegisterResults, RegisterSummary } from '../../components/financial/RegisterTools';
import { useFinanceFilters } from '../../hooks/useFinanceFilters';
import { useApiList } from '../../hooks/useApiList';
import { LoadError } from '../../components/ui/load-error';
import React, { useState } from 'react';
import { Link } from 'react-router';
import { Plus, Search, Edit, Trash2, Users, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { usePermissions } from '../../lib/permissions';
import { toast } from 'sonner';

export default function FeeStructuresDashboard() {
  const { hasPermission } = usePermissions();
  const { data: structures, setData: setStructures, loading, error, reload } = useApiList<any>('/api/fee-structures');
  const { filter, change, reset } = useFinanceFilters();
  const [searchTerm, setSearchTerm] = useState('');
  const clearFilters = reset || searchTerm ? () => { setSearchTerm(''); reset?.(); } : undefined;
  const statusFilter = filter('status');
  const setStatusFilter = change('status');
  const yearFilter = filter('year');
  const setYearFilter = change('year');




  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete "${name}"?`)) return;

    const token = sessionStorage.getItem('auth_token');
    try {
      const response = await fetch(`/api/fee-structures/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to delete fee structure');
      }

      toast.success('Fee structure deleted successfully');
      setStructures(structures.filter(s => s.id !== id));
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete fee structure');
    }
  };

  const filteredStructures = structures.filter(structure => {
    const matchesSearch = structure.name.toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
                         (structure.description && structure.description.toLowerCase().includes(searchTerm.trim().toLowerCase()));
    const matchesStatus = statusFilter === 'ALL' || structure.status === statusFilter;
    const matchesYear = yearFilter === 'ALL' || structure.academicYear.toString() === yearFilter;
    return matchesSearch && matchesStatus && matchesYear;
  });

  const stats = {
    total: filteredStructures.length,
    active: filteredStructures.filter(row => row.status === 'ACTIVE').length,
    thisYear: filteredStructures.filter(row => row.academicYear === new Date().getFullYear()).length,
    totalAssignments: filteredStructures.reduce((sum, row) => sum + (row._count?.assignments || 0), 0),
  };

  const yearOptions = [...new Set(structures.map(row => row.academicYear))].sort((a, b) => b - a);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'ACTIVE': return 'bg-green-100 text-green-800 border-green-200';
      case 'DRAFT': return 'bg-muted text-foreground border-border';
      case 'ARCHIVED': return 'bg-amber-100 text-amber-800 border-amber-200';
      default: return 'bg-muted text-foreground border-border';
    }
  };

  if (error) return <LoadError title="Fee Structures" message={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Fee Structures</h1>
          <p className="text-sm text-muted-foreground">Manage fee types and academic year structures</p>
        </div>
        {hasPermission('manage_fee_structures') && (
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button variant="outline" render={<Link to="/fee-assignments" />} nativeButton={false}>Assignments</Button>
            <Button variant="outline" render={<Link to="/fee-discounts" />} nativeButton={false}>Discounts</Button>
            <Button className="col-span-2" render={<Link to="/fee-structures/new" />} nativeButton={false}>
              <Plus className="h-4 w-4 mr-2" />
              New Structure
            </Button>
          </div>
        )}
      </div>

      <RegisterSummary loading={loading} items={[
        ['Structures', stats.total], ['Active', stats.active],
        ['This year', stats.thisYear], ['Assignments', stats.totalAssignments],
      ]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="relative col-span-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search fee structures" placeholder="Search structures..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label="Status" className="w-full">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Status</SelectItem>
                <SelectItem value="DRAFT">Draft</SelectItem>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="ARCHIVED">Archived</SelectItem>
              </SelectContent>
            </Select>
            <Select value={yearFilter} onValueChange={setYearFilter}>
              <SelectTrigger aria-label="Year" className="w-full">
                <SelectValue placeholder="Academic Year" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Years</SelectItem>
                {yearOptions.map(year => (
                  <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                ))}
              </SelectContent>
            </Select>
      </div>
      <RegisterResults count={filteredStructures.length} loading={loading} reset={clearFilters} />
      {loading ? (
        <div className="flex justify-center items-center h-64">Loading...</div>
      ) : (
        <Card className="py-0">
          <CardContent className="overflow-x-auto p-0">
            {filteredStructures.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                {clearFilters ? 'No structures match these filters.' : 'No fee structures yet.'}
              </div>
            ) : (
              <table className="finance-register">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Name</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Academic Year</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Assignments</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Effective Period</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredStructures.map(structure => (
                    <tr key={structure.id} className="hover:bg-muted/50">
                      <td className="px-6 py-4">
                        <div>
                          <Link className="font-semibold text-primary hover:underline" to={`/fee-structures/${structure.id}`}>{structure.name}</Link>
                          {structure.description && (
                            <div className="text-sm text-muted-foreground">{structure.description}</div>
                          )}
                        </div>
                      </td>
                      <td data-label="Academic year" className="px-6 py-4 whitespace-nowrap text-sm text-muted-foreground">
                        {structure.academicYear}
                        {structure.term && ` - ${structure.term}`}
                      </td>
                      <td data-label="Status" className="px-6 py-4 whitespace-nowrap">
                        <Badge className={getStatusColor(structure.status)} variant="outline">
                          {structure.status}
                        </Badge>
                      </td>
                      <td data-label="Assignments" className="px-6 py-4 whitespace-nowrap text-sm text-muted-foreground">
                        <div className="flex items-center gap-2">
                          <Users className="h-4 w-4" />
                          {structure._count?.assignments || 0}
                        </div>
                      </td>
                      <td data-label="Effective dates" className="px-6 py-4 whitespace-nowrap text-sm text-muted-foreground">
                        <div className="flex items-center gap-2">
                          <Calendar className="h-4 w-4" />
                          {new Date(structure.effectiveFromDate).toLocaleDateString()}
                          {structure.effectiveToDate && ` - ${new Date(structure.effectiveToDate).toLocaleDateString()}`}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" size="sm" render={<Link to={`/fee-structures/${structure.id}`} />} nativeButton={false}>View</Button>
                          {hasPermission('manage_fee_structures') && structure.status !== 'ACTIVE' && (
                            <Button aria-label="Edit" variant="ghost" size="sm" render={<Link to={`/fee-structures/${structure.id}/edit`} />} nativeButton={false}>
                                <Edit className="h-4 w-4" />
                              </Button>
                          )}
                          {hasPermission('manage_fee_structures') && structure.status !== 'ACTIVE' && !structure._count?.assignments && (
                            <Button aria-label="Delete" variant="ghost" size="sm" className="text-red-600" onClick={() => handleDelete(structure.id, structure.name)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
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
