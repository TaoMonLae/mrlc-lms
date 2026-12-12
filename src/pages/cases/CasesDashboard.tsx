import { useState } from 'react';
import { Link } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { casePriorities, caseStatuses, caseCategories } from '../../../shared/studentCases';
import { useApiList } from '../../hooks/useApiList';
import { apiSend } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';
import { LoadError } from '../../components/ui/load-error';
import {
  dateLabel,
  ListSearch,
  FilterBar,
  studentLabel,
  LifeSelect,
  readable,
} from '../../components/StudentLife';
import type { CaseRecord } from './CaseForm';

const number = (item: CaseRecord) => 'CAS-' + item.id.slice(0, 8).toUpperCase();

export default function CasesDashboard() {
  const { isAdmin } = usePermissions();
  const { data, setData, loading, error, reload } = useApiList<CaseRecord>('/api/cases');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [removing, setRemoving] = useState<CaseRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function remove() {
    if (!removing || deleting) return;
    setDeleting(true);
    try {
      await apiSend('/api/cases/' + removing.id, 'DELETE');
      setData((items) => items.filter((item) => item.id !== removing.id));
      setRemoving(null);
      toast.success('Case deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete this case.');
    } finally {
      setDeleting(false);
    }
  }

  const search = query.trim().toLowerCase();
  const filtered = data.filter(
    (item) =>
      (!priority || item.priority === priority) &&
      (!category || (item.category || 'Uncategorized') === category) &&
      [item.title, number(item), studentLabel(item.student)].some((text) => text.toLowerCase().includes(search)),
  );
  const visible = filtered.filter((item) => !status || item.status === status);
  const categories = Array.from(
    new Set([...caseCategories, ...data.map((item) => item.category || 'Uncategorized')]),
  );
  const reset = () => {
    setQuery('');
    setStatus('');
    setCategory('');
    setPriority('');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Case Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">Track student support and protection cases.</p>
        </div>
        <Button render={<Link to="/cases/new" />} nativeButton={false}>
          <Plus />
          Open New Case
        </Button>
      </header>
      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : loading ? (
        <p role="status">Loading cases…</p>
      ) : (
        <section className="rounded-lg border bg-card" aria-label="Cases">
          <div className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(18rem,40%)] sm:items-end">
            <ListSearch label="Search student, case number or title" value={query} onChange={setQuery} />
            <div className="grid grid-cols-2 gap-3">
              <LifeSelect label="Case type" value={category} onChange={setCategory}>
                <option value="">All types</option>
                {categories.map((value) => (
                  <option key={value} value={value}>
                    {readable(value)}
                  </option>
                ))}
              </LifeSelect>
              <LifeSelect label="Priority" value={priority} onChange={setPriority}>
                <option value="">All priorities</option>
                {casePriorities.map((value) => (
                  <option key={value} value={value}>
                    {readable(value)}
                  </option>
                ))}
              </LifeSelect>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3">
            <FilterBar
              label="Case status"
              value={status}
              onChange={setStatus}
              options={['', ...caseStatuses].map((value) => ({
                value,
                label: value ? readable(value) : 'All',
                count: filtered.filter((item) => !value || item.status === value).length,
              }))}
            />
            {(query || category || priority || status) && (
              <Button variant="ghost" onClick={reset}>
                Clear filters
              </Button>
            )}
          </div>
          <div className="hidden grid-cols-[2fr_1.4fr_1fr_0.9fr_2.5rem] gap-4 border-t bg-muted/50 px-4 py-3 text-xs font-semibold text-muted-foreground lg:grid">
            <span>Case</span>
            <span>Student</span>
            <span>Status</span>
            <span>Opened</span>
          </div>
          {!visible.length && (
            <p role="status" className="border-t px-4 py-10 text-center text-sm text-muted-foreground">
              {data.length ? 'No cases match these filters.' : 'No cases have been opened yet.'}
            </p>
          )}
          <ul>
            {visible.map((item) => {
              const student = studentLabel(item.student);
              return (
                <li
                  key={item.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t p-4 text-sm [overflow-wrap:anywhere] hover:bg-muted/30 lg:grid-cols-[2fr_1.4fr_1fr_0.9fr_2.5rem] lg:gap-4"
                >
                  <div>
                    <Link to={'/cases/' + item.id} className="font-semibold text-primary hover:underline">
                      {item.title}
                    </Link>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {number(item)} · {readable(item.category || 'Uncategorized')}
                    </p>
                  </div>
                  <div className="col-start-1 lg:col-auto">
                    {isAdmin && item.student ? (
                      <Link className="hover:underline" to={'/students/' + item.student.id}>
                        {student}
                      </Link>
                    ) : (
                      student
                    )}
                  </div>
                  <div className="col-start-1 flex flex-wrap gap-x-2 lg:col-auto lg:block">
                    <span className="font-medium">{readable(item.status)}</span>
                    <p
                      className={
                        ['URGENT', 'CRITICAL'].includes(item.priority)
                          ? 'font-semibold text-destructive'
                          : item.priority === 'HIGH'
                            ? 'text-warning'
                            : 'text-muted-foreground'
                      }
                    >
                      {readable(item.priority)} priority
                    </p>
                  </div>
                  <time
                    className="col-start-1 text-xs tabular-nums text-muted-foreground lg:col-auto"
                    dateTime={item.createdAt}
                  >
                    {dateLabel(item.createdAt)}
                  </time>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="col-start-2 row-start-1 text-muted-foreground hover:text-destructive lg:col-auto lg:row-auto"
                    aria-label={'Delete case ' + number(item)}
                    onClick={() => setRemoving(item)}
                  >
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <Dialog
        open={!!removing}
        onOpenChange={(open) => {
          if (!open && !deleting) setRemoving(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete case?</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              This permanently deletes “{removing?.title}” and all its notes.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={remove}>
              {deleting ? 'Deleting…' : 'Delete Case'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
