import React, { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router';
import QRCode from 'qrcode';
import { ArrowLeft, Ban, Download, Loader2, Printer, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { usePermissions } from '../../lib/permissions';
import { useSettings } from '../../providers/SettingsProvider';
import { displayDeadline } from '../../lib/workDeadlines';
import { feeAmounts } from '@/shared/feeStatement';
import { useRequest } from '../../hooks/useRequest';
import { LoadError } from '../../components/ui/load-error';
import { toast } from 'sonner';
import { formatMoney } from '../../lib/locale';
import { apiSend } from '../../lib/api';
import { PayBalanceDialog } from '../../components/financial/PayBalanceDialog';

const statusColor: Record<string, string> = {
  PAID: 'bg-emerald-100 text-emerald-800',
  PARTIAL: 'bg-amber-100 text-amber-800',
  PENDING: 'bg-amber-100 text-amber-800',
  OVERDUE: 'bg-red-100 text-red-800',
  WAIVED: 'bg-muted text-muted-foreground',
};

interface Receipt {
  id: string;
  receiptNumber: string;
  currency: string;
  amount: number;
  paidAmount: number;
  balance: number;
  discountAmount: number;
  status: string;
  paymentDate: string;
  paidDate?: string;
  createdAt: string;
  studentName: string;
  studentIdNumber: string;
  class: string;
  paymentMethod?: string;
  description?: string;
  paymentType: string;
  notes?: string;
  recordedBy: string;
  collections?: { id: string; amount: number; paymentMethod?: string; currency: string; paymentDate: string }[];
}

export default function PaymentReceipt() {
  const { id } = useParams();
  const { hasPermission } = usePermissions();
  const { schoolProfile, brandingSettings, systemSettings } = useSettings();
  const { data: payment, error, retry } = useRequest<Receipt>('/api/fees/' + encodeURIComponent(id));
  const [payOpen, setPayOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [qr, setQr] = useState('');
  const verifyUrl = payment?.id ? window.location.origin + '/verify/payment/' + payment.id : '';

  useEffect(() => {
    setQr('');
    if (!verifyUrl) return;
    let active = true;
    QRCode.toDataURL(verifyUrl, { margin: 1, width: 220 })
      .then(data => { if (active) setQr(data); })
      .catch(() => { if (active) setQr(''); });
    return () => { active = false; };
  }, [verifyUrl]);

  const [downloading, setDownloading] = useState(false);

  const handlePrint = () => {
    window.print();
  };

  // Previously this was wired to the same handlePrint() as the Print button —
  // window.print() only opens the browser's print dialog, it never actually
  // saves a file, so "Download PDF" silently did nothing a user would
  // recognize as a download (especially on desktop, where nothing lands in
  // Downloads unless they manually choose "Save as PDF" in that dialog).
  // This now fetches a real, server-generated PDF and saves it, the same way
  // Payroll and the Conduct disciplinary notice already do.
  const handleDownloadPdf = async () => {
    if (!id) return;
    setDownloading(true);
    try {
      const token = sessionStorage.getItem('auth_token');
      const res = await fetch(`/api/fees/${id}/receipt.pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to generate receipt PDF');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Receipt-${payment?.receiptNumber || id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e: any) {
      toast.error(e.message || 'Failed to download receipt PDF');
    } finally {
      setDownloading(false);
    }
  };

  const canManageFees = hasPermission('manage_fees');
  const backPath = canManageFees ? '/fees' : '/student/fees';
  const backLabel = canManageFees ? 'Back to Fees' : 'Back to My Fees';

  if (!error && payment === undefined) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        <span className="ml-3 text-muted-foreground">Loading receipt...</span>
      </div>
    );
  }

  if (!payment?.id || payment.id !== id) {
    return (
      <div className="space-y-6 max-w-3xl mx-auto pb-10">
        <Button variant="ghost" size="sm" className="-ml-3 mb-2 text-muted-foreground hover:text-foreground" render={<Link to={backPath} />} nativeButton={false}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          {backLabel}
        </Button>
        <LoadError title="Receipt unavailable" message={error || 'Could not load the requested receipt.'} onRetry={retry} />
      </div>
    );
  }

  const currency = payment.currency || systemSettings.currency || 'MYR';
  const discount = payment.discountAmount || 0;
  const gross = (payment.amount || 0) + discount;
  const { paidAmount, balance } = feeAmounts(payment);

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-10 print:max-w-none print:m-0 print:p-0">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 print:hidden">
        <div>
          <Button variant="ghost" size="sm" className="-ml-3 mb-2 text-muted-foreground hover:text-foreground" render={<Link to={backPath} />} nativeButton={false}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            {backLabel}
          </Button>
          <h1 className="text-2xl font-bold tracking-tight break-all text-foreground">Receipt {payment.receiptNumber}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageFees && balance > 0 && payment.status !== 'WAIVED' && (
             <Button onClick={() => setPayOpen(true)} className="bg-primary hover:bg-primary/90 text-primary-foreground">
               Record Additional Payment
             </Button>
          )}
          {canManageFees && !paidAmount && payment.status !== 'WAIVED' && (
            <Button variant="destructive" onClick={() => setVoidOpen(true)}>
              <Ban className="mr-2 h-4 w-4" /> Void Payment
            </Button>
          )}
          <Button variant="outline" onClick={handlePrint}>
            <Printer className="mr-2 h-4 w-4" /> Print
          </Button>
          <Button variant="outline" onClick={handleDownloadPdf} disabled={downloading}>
            {downloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />} Download PDF
          </Button>
        </div>
      </div>

      {/* Receipt Paper */}
      <div className="bg-card text-foreground border border-border p-4 sm:p-8 max-w-3xl mx-auto overflow-x-hidden print:border-none print:shadow-none print:p-0">

         {/* Header */}
         <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-border pb-6 mb-6">
            <div className="flex items-center gap-4 min-w-0">
              {brandingSettings.logoUrl ? (
                <img src={brandingSettings.logoUrl} alt={schoolProfile.name} className="h-16 w-16 shrink-0 object-contain" />
              ) : (
                <div className="h-16 w-16 shrink-0 bg-muted flex items-center justify-center rounded-lg font-bold text-muted-foreground text-2xl">
                   {schoolProfile.name.charAt(0)}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-xl font-bold text-foreground">{schoolProfile.name}</h2>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{schoolProfile.address}</p>
                <div className="text-sm text-muted-foreground mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                   {schoolProfile.phone && <span>Phone: {schoolProfile.phone}</span>}
                   {schoolProfile.email && <span className="wrap-anywhere">Email: {schoolProfile.email}</span>}
                </div>
              </div>
            </div>
            <div className="text-left sm:text-right shrink-0">
               <p className="text-2xl sm:text-3xl font-bold text-muted-foreground uppercase tracking-widest">Receipt</p>
               <div className="mt-2 text-sm text-muted-foreground break-all sm:break-normal">
                 <p><span className="font-medium">No:</span> {payment.receiptNumber}</p>
                 <p><span className="font-medium">Date:</span> {displayDeadline(payment.paymentDate || payment.paidDate || payment.createdAt || '')}</p>
               </div>
               <div className="mt-2">
                 <Badge className={`border-0 font-bold uppercase tracking-wide ${statusColor[payment.status] || ''}`}>{payment.status === 'WAIVED' ? 'VOIDED' : payment.status}</Badge>
               </div>
            </div>
         </div>

         {payment.status === 'WAIVED' && (
           <div className="mb-6 rounded border border-border bg-muted/50 px-4 py-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
             This payment has been voided.
           </div>
         )}

         {/* Student Info */}
         <div className="bg-muted/50 p-4 rounded border border-border mb-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
               <div>
                  <p className="text-muted-foreground mb-1">Received From</p>
                  <p className="font-semibold text-foreground text-lg">{payment.studentName || 'Unknown Student'}</p>
               </div>
               <div className="sm:text-right">
                  <p className="text-muted-foreground mb-1">Student Details</p>
                  <p className="font-medium text-foreground">{payment.studentIdNumber || '—'}</p>
                  <p className="text-muted-foreground">{payment.class || '—'}</p>
               </div>
            </div>
         </div>

         {/* Payment Details */}
         <div className="mb-8 overflow-x-auto">
            <table className="w-full text-sm">
               <thead className="bg-muted border-b border-border">
                  <tr>
                     <th className="py-3 px-4 text-left font-semibold text-foreground">Description</th>
                     <th className="py-3 px-4 text-right font-semibold text-foreground">Amount</th>
                  </tr>
               </thead>
               <tbody>
                  <tr className="border-b border-border">
                     <td className="py-4 px-4">{payment.paymentType || payment.description || 'Fee Payment'}</td>
                     <td className="py-4 px-4 text-right">
                       {formatMoney(gross, currency)}
                     </td>
                  </tr>
                  {discount > 0 && (
                    <tr className="border-b border-border text-success">
                       <td className="py-2 px-4">Discount</td>
                       <td className="py-2 px-4 text-right">-{formatMoney(discount, currency)}</td>
                    </tr>
                  )}
                  <tr className="border-b border-border">
                     <td className="py-2 px-4 text-muted-foreground">Amount Due</td>
                     <td className="py-2 px-4 text-right text-foreground">{formatMoney(payment.amount || 0, currency)}</td>
                  </tr>
                  <tr className="border-b border-border text-muted-foreground">
                     <td className="py-2 px-4">Amount Paid</td>
                     <td className="py-2 px-4 text-right">{formatMoney(paidAmount, currency)}</td>
                  </tr>
                  {/* Total/Balance Row */}
                  <tr className="bg-muted/50">
                     <td className="py-4 px-4 text-right font-bold text-foreground">{balance > 0 ? 'Balance Due' : 'Total Paid'}</td>
                     <td className={`py-4 px-4 text-right font-bold text-lg ${balance > 0 ? 'text-destructive' : 'text-foreground'}`}>
                       {formatMoney(balance > 0 ? balance : paidAmount, currency)}
                     </td>
                  </tr>
               </tbody>
            </table>
         </div>

         {payment.collections?.length > 0 && (
           <section className="mb-6 text-sm">
             <h3 className="font-semibold">Recorded payments</h3>
             <ul className="mt-2 divide-y divide-border border-y border-border">
               {payment.collections.map(row => (
                 <li key={row.id} className="flex flex-wrap justify-between gap-2 py-3 tabular-nums">
                   <span>{displayDeadline(row.paymentDate)} · {row.paymentMethod?.replaceAll('_', ' ') || 'Method not recorded'}</span>
                   <span className="font-medium">{formatMoney(row.amount, row.currency)}</span>
                 </li>
               ))}
             </ul>
           </section>
         )}

         <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8 text-sm">
            <div>
               {(!payment.collections?.length || payment.notes) && <h3 className="font-semibold text-foreground mb-2">Payment Info</h3>}
               {!payment.collections?.length && <p className="text-muted-foreground">{paidAmount ? payment.paymentMethod?.replaceAll('_', ' ') || 'Method not recorded' : 'No payment recorded'}</p>}
               {payment.notes && <p className="text-muted-foreground mt-1 whitespace-pre-wrap"><span className="font-medium">Remarks:</span> {payment.notes}</p>}
            </div>

            <div className="flex flex-col sm:flex-row items-center sm:items-end justify-center sm:justify-end gap-4 sm:gap-6">
              <div className="text-center shrink-0">
                {qr && <img src={qr} alt="Payment verification QR" className="h-24 w-24 mx-auto" />}
                {qr && <p className="text-xs text-muted-foreground mt-1 flex items-center justify-center gap-1"><ShieldCheck className="h-3 w-3" /> Scan to verify</p>}
                <a href={verifyUrl} className="mt-2 inline-block text-sm font-medium text-primary underline print:hidden">Verify receipt</a>
                <p className="hidden text-xs break-all max-w-[150px] mx-auto print:block">{verifyUrl}</p>
              </div>
              <div className="w-full max-w-[220px] sm:w-48 border-t border-input pt-2 text-center">
                <p className="font-medium text-foreground">Authorized Signature</p>
                <p className="text-muted-foreground text-xs mt-1">Processed by: {payment.recordedBy || 'Finance Office'}</p>
              </div>
            </div>
         </div>

         <div className="mt-12 text-center text-xs text-muted-foreground border-t border-border pt-4 print:mt-auto block">
            This is a computer-generated receipt. No signature is required.
         </div>
      </div>

      {/* Hide on print */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .print\\:m-0, .print\\:m-0 * {
            visibility: visible;
          }
          .print\\:m-0 {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
          .print\\:hidden {
            display: none !important;
          }
        }
      `}</style>

      {payOpen && (
        <PayBalanceDialog
          payment={payment}
          currency={currency}
          onClose={() => setPayOpen(false)}
          onPaid={() => { setPayOpen(false); retry(); }}
        />
      )}
      {voidOpen && (
        <VoidPaymentDialog
          payment={payment}
          onClose={() => setVoidOpen(false)}
          onVoided={() => { setVoidOpen(false); retry(); }}
        />
      )}
    </div>
  );
}

function VoidPaymentDialog({ payment, onClose, onVoided }: { payment: Receipt; onClose: () => void; onVoided: () => void }) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!reason.trim()) {
      toast.error('Enter a reason for voiding this payment');
      return;
    }
    setSubmitting(true);
    try {
      await apiSend(`/api/fees/${payment.id}/void`, 'POST', { reason: reason.trim() });
      toast.success('Payment voided');
      onVoided();
    } catch (e: any) {
      toast.error(e.message || 'Failed to void payment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Void Payment</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Voiding receipt {payment.receiptNumber || payment.id} removes it from collected and outstanding fee totals while keeping the receipt history visible.
          </p>
          <div className="space-y-2">
            <Label htmlFor="void-reason">Void Reason</Label>
            <Textarea id="void-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Example: Duplicate receipt recorded in error" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" onClick={submit} disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Void Payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
