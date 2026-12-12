import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Ellipsis, Pencil, Trash2, User, UserMinus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { apiSend } from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import { type DirectoryStudent, studentName } from './studentDirectory';

type Action = 'drop' | 'delete';

export function StudentActions({
  student,
  profile = false,
  onSaved,
}: {
  student: DirectoryStudent;
  profile?: boolean;
  onSaved: (action: Action) => void;
}) {
  const { state } = useLocation();
  const [action, setAction] = useState<Action | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const removing = action === 'delete';
  const name = studentName(student);
  const link = '/students/' + student.id;
  const canConfirm = !busy && (!removing || Boolean(student.studentCode && student.studentCode === typed));
  function close() {
    setAction(null);
    setTyped('');
    setError('');
  }
  async function confirm() {
    if (!action || !canConfirm) return;
    setBusy(true);
    setError('');
    try {
      if (removing) await apiSend('/api' + link, 'DELETE', { studentCode: typed });
      else await apiSend('/api' + link, 'PUT', { status: 'DROPPED' });
      toast.success(name + (removing ? ' permanently deleted.' : ' marked as dropped.'));
      close();
      onSaved(action);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          nativeButton
          render={
            <Button
              type="button"
              variant={profile ? 'outline' : 'ghost'}
              size="icon"
              aria-label={'Actions for ' + name}
            />
          }
        >
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!profile && (
            <>
              <DropdownMenuItem render={<Link to={link} state={state} />}>
                <User />
                View profile
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link to={link + '/edit'} state={state} />}>
                <Pencil />
                Edit details
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {student.status !== 'DROPPED' && (
            <DropdownMenuItem onClick={() => setAction('drop')}>
              <UserMinus />
              Mark as left
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className="text-destructive" onClick={() => setAction('delete')}>
            <Trash2 />
            Delete permanently
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open && !busy) close();
        }}
      >
        <DialogContent className="sm:max-w-md [overflow-wrap:anywhere]" showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>
              {removing ? 'Permanently delete ' + name + '?' : 'Mark ' + name + ' as left?'}
            </DialogTitle>
            <DialogDescription>
              {removing
                ? 'This deletes the login, conversations they created, grades, attendance, exams, payments and case notes. This cannot be undone. To keep the records, mark the student as left instead.'
                : 'This sets the status to Dropped and keeps the class, grades, attendance and other records. You can restore the status in Edit details.'}
            </DialogDescription>
          </DialogHeader>
          {removing && (
            <label className="grid gap-2">
              <span>
                Type <strong>{student.studentCode}</strong> to confirm
              </span>
              <Input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                disabled={busy}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={close}>
              Cancel
            </Button>
            <Button variant={removing ? 'destructive' : 'default'} disabled={!canConfirm} onClick={confirm}>
              {busy ? 'Saving…' : removing ? 'Delete permanently' : 'Mark as left'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
