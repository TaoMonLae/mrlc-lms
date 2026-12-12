import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Ban, Edit, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { SchoolCalendar } from '@/src/components/timetable/SchoolCalendar';
import { usePermissions } from '@/src/lib/permissions';
import { describeRepeat, type Occurrence } from '@/src/lib/calendarModel';
import { timetableEntryTitle, type TimetableEntry } from '../../lib/timetable';

export type { DayOfWeek, TimetableEntry } from '../../lib/timetable';

function authHeaders(json = false): Record<string, string> {
  const token = sessionStorage.getItem('auth_token');
  return { ...(json ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${token}` };
}

export default function TimetablePage() {
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<TimetableEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { isAdmin, hasPermission, isTeacher, isStudent } = usePermissions();
  const canManage = isAdmin || hasPermission('manage_timetable');

  const loadTimetable = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/timetable', { headers: authHeaders() });
      if (!response.ok) throw new Error('Failed to fetch timetable');
      const data: TimetableEntry[] = await response.json();
      setTimetable(Array.isArray(data) ? data : []);
      setError('');
    } catch {
      setError('The timetable could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTimetable();
  }, []);

  const replaceEntry = (updated: TimetableEntry) => {
    setTimetable((current) => current.map((item) => (item.id === updated.id ? updated : item)));
  };

  const changeStatus = async (entry: TimetableEntry, nextStatus: 'CANCELLED' | 'ACTIVE', reason = '') => {
    const response = nextStatus === 'CANCELLED'
      ? await fetch(`/api/timetable/${entry.id}/cancel`, {
        method: 'POST', headers: authHeaders(true),
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      })
      : await fetch(`/api/timetable/${entry.id}`, {
        method: 'PUT', headers: authHeaders(true),
        body: JSON.stringify({ status: entry.substituteTeacherId ? 'SUBSTITUTED' : 'ACTIVE', cancellationReason: null }),
      });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const details = Array.isArray(body.conflicts) ? ` ${body.conflicts.map((conflict: { message: string }) => conflict.message).join('; ')}` : '';
      throw new Error(`${body.error || 'The change could not be saved.'}${details}`);
    }
    const updated: TimetableEntry = { ...entry, ...body };
    replaceEntry(updated);
    if (nextStatus === 'CANCELLED') {
      toast.success(`${timetableEntryTitle(entry)} cancelled`, {
        id: `timetable-status-${entry.id}`,
        action: { label: 'Undo', onClick: () => { void changeStatus(updated, 'ACTIVE').catch((undoError) => toast.error(undoError.message)); } },
      });
    } else {
      toast.success(`${timetableEntryTitle(entry)} restored`, { id: `timetable-status-${entry.id}` });
    }
  };

  const deleteEntry = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/timetable/${deleteTarget.id}`, { method: 'DELETE', headers: authHeaders() });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'The item could not be deleted. Try again.');
      }
      setTimetable((current) => current.filter((entry) => entry.id !== deleteTarget.id));
      toast.success(`${timetableEntryTitle(deleteTarget)} deleted`);
      setDeleteTarget(null);
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : 'The item could not be deleted.');
    } finally {
      setDeleting(false);
    }
  };

  const heading = isStudent ? 'My timetable' : 'Timetable';
  const description = isStudent
    ? 'Your classes, exams, school events and holidays.'
    : 'Classes, exams, meetings, school events and holidays for the whole school.';

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 pb-12 print:max-w-none">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">{heading}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.print()}><Printer /> Print</Button>
          {canManage && <Button render={<Link to="/timetable/new" />} nativeButton={false}><Plus /> Add schedule item</Button>}
        </div>
      </header>

      <SchoolCalendar
        entries={timetable}
        loading={loading}
        error={error}
        onRetry={() => void loadTimetable()}
        canFocus={!isTeacher && !isStudent}
        addHref={canManage ? '/timetable/new' : undefined}
        printTitle={`MRLC ${heading.toLowerCase()}`}
        renderActions={canManage ? (occurrence, close) => (
          <ManageActions
            occurrence={occurrence}
            onChangeStatus={changeStatus}
            onDelete={(entry) => { close(); setDeleteTarget(entry); }}
          />
        ) : undefined}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !deleting) setDeleteTarget(null); }}>
        <DialogContent showCloseButton={!deleting}>
          <DialogHeader>
            <DialogTitle>Delete this schedule item?</DialogTitle>
            <DialogDescription>{deleteTarget ? `${timetableEntryTitle(deleteTarget)} · ${describeRepeat(deleteTarget)}` : ''}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {deleteTarget && !deleteTarget.eventDate ? 'This removes every week of this repeating item. ' : ''}
            Attendance already taken stays in the records. To keep it on the calendar but not running, cancel it instead.
          </p>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" disabled={deleting} />}>Keep item</DialogClose>
            <Button variant="destructive" onClick={() => void deleteEntry()} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete item'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ManageActions({
  occurrence, onChangeStatus, onDelete,
}: {
  occurrence: Occurrence;
  onChangeStatus: (entry: TimetableEntry, status: 'CANCELLED' | 'ACTIVE', reason?: string) => Promise<void>;
  onDelete: (entry: TimetableEntry) => void;
}) {
  const { entry } = occurrence;
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [working, setWorking] = useState(false);
  const recurring = !entry.eventDate;
  const isCancelled = entry.status === 'CANCELLED';

  const run = async (status: 'CANCELLED' | 'ACTIVE') => {
    setWorking(true);
    try {
      await onChangeStatus(entry, status, reason);
      setCancelling(false);
      setReason('');
    } catch (changeError) {
      toast.error(changeError instanceof Error ? changeError.message : 'The change could not be saved.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-border bg-muted/30 px-4 py-3">
      {cancelling ? (
        <div className="space-y-2">
          <label htmlFor="timetable-cancel-reason" className="text-sm font-semibold">Reason for cancelling <span className="font-normal text-muted-foreground">(optional)</span></label>
          <Textarea id="timetable-cancel-reason" value={reason} maxLength={300} rows={2} onChange={(event) => setReason(event.target.value)} placeholder="For example: teacher at a training day" disabled={working} autoFocus />
          <p className="text-xs text-muted-foreground">
            {recurring ? 'This cancels every week of the series. It stays on the calendar, crossed out, and you can restore it.' : 'It stays on the calendar, crossed out, and you can restore it.'}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" disabled={working} onClick={() => setCancelling(false)}>Back</Button>
            <Button variant="destructive" size="sm" disabled={working} onClick={() => void run('CANCELLED')}><Ban />{working ? 'Cancelling…' : 'Cancel item'}</Button>
          </div>
        </div>
      ) : (
        <>
          {recurring && <p className="text-xs leading-5 text-muted-foreground">Changes apply to every week of this series. To skip a single day, add a one-time holiday for that date.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" render={<Link to={`/timetable/${entry.id}/edit`} />} nativeButton={false}><Edit /> Edit</Button>
            {isCancelled ? (
              <Button variant="outline" size="sm" disabled={working} onClick={() => void run('ACTIVE')}><RotateCcw />{working ? 'Restoring…' : 'Restore'}</Button>
            ) : (
              <Button variant="outline" size="sm" disabled={working} onClick={() => setCancelling(true)}><Ban /> Cancel item</Button>
            )}
            <Button variant="ghost" size="sm" className="ml-auto text-destructive hover:text-destructive" disabled={working} onClick={() => onDelete(entry)}><Trash2 /> Delete</Button>
          </div>
        </>
      )}
    </div>
  );
}
