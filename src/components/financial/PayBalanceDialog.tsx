import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { apiSend } from '../../lib/api';
import { localToday } from '../../lib/dates';
import { formatMoney } from '../../lib/locale';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

export function PayBalanceDialog({ payment, currency, onClose, onPaid }: { payment: any; currency: string; onClose: () => void; onPaid: () => void }) {
  const balance = Number((payment.balance ?? Math.max(0, payment.amount - payment.paidAmount)).toFixed(2));
  const endpoint = payment.assignmentId
    ? `/api/fee-assignments/${payment.assignmentId}/pay`
    : `/api/fees/${payment.id}/pay`;
  const [amount, setAmount] = useState(String(balance));
  const [paymentMethod, setPaymentMethod] = useState(payment.paymentMethod || 'CASH');
  const [paymentDate, setPaymentDate] = useState(localToday());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    const value = Number(amount);
    if (!value || value <= 0) {
      toast.error('Enter an amount greater than 0');
      return;
    }
    if (value > balance) {
      toast.error('Amount exceeds the outstanding balance');
      return;
    }
    setSubmitting(true);
    try {
      await apiSend(endpoint, 'POST', { amount: value, paymentMethod, paymentDate, notes: notes || undefined });
      toast.success('Payment recorded');
      onPaid();
    } catch (e: any) {
      toast.error(e.message || 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record Payment Toward Balance</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={event => { event.preventDefault(); void submit(); }}>
          {payment.description && <p className="font-medium">{payment.description}</p>}
          <p className="text-sm text-muted-foreground">Outstanding balance: <span className="font-semibold text-foreground">{formatMoney(balance, currency)}</span></p>
          <div className="space-y-2">
            <Label htmlFor="fee-amount">Amount Received ({currency})</Label>
            <Input id="fee-amount" type="number" required min="0.01" step="0.01" max={balance} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fee-method">Payment Method</Label>
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger id="fee-method"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="CASH">Cash</SelectItem>
                <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                <SelectItem value="OTHER">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="fee-date">Payment Date</Label>
            <Input id="fee-date" required type="date" value={paymentDate} max={localToday()} onChange={(e) => setPaymentDate(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fee-notes">Notes (optional)</Label>
            <Textarea id="fee-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Record Payment
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
