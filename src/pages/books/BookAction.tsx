import { useState, type FormEvent } from 'react';
import { BookUp, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { defaultDueDate } from '@/shared/bookCatalog';
import { schoolDateKey } from '@/shared/schoolTime';
import { apiSend, ApiError } from '@/src/lib/api';
import { bookDate, type BookLabel, type Loan } from './catalog';

type Props = { book: BookLabel; onRefresh: () => void } & (
  | { action: 'checkout'; disabled: boolean }
  | { action: 'return'; loan: Loan }
  | { action: 'delete'; onDelete: () => void; disabled: boolean }
);

function CheckoutFields() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="borrowerName">Borrower name</Label>
        <Input
          id="borrowerName"
          name="borrowerName"
          autoComplete="off"
          required
          pattern=".*\S.*"
          title="Enter a name."
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="borrowerType">Borrower type</Label>
          <select
            id="borrowerType"
            name="borrowerType"
            className="h-10 w-full rounded-sm border border-input bg-card px-3 text-foreground focus-visible:outline-ring"
          >
            <option value="STUDENT">Student</option>
            <option value="TEACHER">Teacher</option>
            <option value="STAFF">Staff</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="dueDate">Due date</Label>
          <Input
            id="dueDate"
            name="dueDate"
            type="date"
            min={schoolDateKey()}
            defaultValue={defaultDueDate()}
            required
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="notes">Loan notes (optional)</Label>
        <Textarea id="notes" name="notes" rows={2} />
      </div>
    </div>
  );
}

export default function BookAction(props: Props) {
  const { book, action, onRefresh } = props;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();
  const stale = error instanceof ApiError && [404, 409].includes(error.status);
  const destructive = action === 'delete';
  const label = action === 'checkout' ? 'Check out' : destructive ? 'Delete book' : 'Return';
  const close = (value: boolean) => {
    if (pending) return;
    setOpen(value);
    setError(undefined);
    if (!value && stale) onRefresh();
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || stale) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(undefined);
    try {
      if (action === 'delete') {
        await apiSend('/api/books/' + book.id, 'DELETE');
        toast.success('Book deleted.');
        props.onDelete();
        return;
      }
      if (action === 'checkout') {
        await apiSend('/api/books/' + book.id + '/loans', 'POST', values);
        toast.success('Book checked out.');
      } else {
        await apiSend('/api/book-loans/' + props.loan.id + '/return', 'POST');
        toast.success('Copy returned.');
      }
      setOpen(false);
      onRefresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason : new Error('Couldn’t save the change. Please try again.'));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogTrigger
        disabled={action !== 'return' && props.disabled}
        render={<Button variant={action === 'checkout' ? 'default' : destructive ? 'destructive' : 'outline'} />}
        aria-label={action === 'return' ? 'Return copy from ' + props.loan.borrowerName : undefined}
      >
        {action === 'checkout' && <BookUp aria-hidden />}
        {destructive && <Trash2 aria-hidden />}
        {label}
      </DialogTrigger>
      <DialogContent showCloseButton={!pending} className="sm:max-w-md shadow-none">
        <DialogHeader>
          <DialogTitle>
            {action === 'return' ? 'Return this copy?' : destructive ? 'Delete this book?' : 'Check out a copy'}
          </DialogTitle>
          <DialogDescription className="break-words [overflow-wrap:anywhere]">
            {action === 'return' ? (
              <>
                Confirm that <strong>{props.loan.borrowerName}</strong> returned <strong>{book.title}</strong> (due{' '}
                {bookDate(props.loan.dueDate)}).
              </>
            ) : destructive ? (
              <>
                This permanently removes <strong>{book.title}</strong> and its entire loan history.
              </>
            ) : (
              <>
                Lending <strong>{book.title}</strong>. Due dates use Kuala Lumpur time.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {action === 'checkout' && (
            <fieldset disabled={pending || stale}>
              <CheckoutFields />
            </fieldset>
          )}
          {error && (
            <p role="alert" className="text-destructive">
              {error.message}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => close(false)}>
              {stale ? 'Refresh records' : 'Cancel'}
            </Button>
            {!stale && (
              <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={pending}>
                {pending ? 'Saving…' : action === 'return' ? 'Confirm return' : label}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
