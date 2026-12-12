import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import QRCode from 'qrcode';
import { ArrowLeft, Link2, Loader2, Printer, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { apiGet } from '../../lib/api';
import { DONATION_CERTIFICATE_TYPE_LABELS, donationCertificatesPath, type DonationCertificateRecord } from '@/shared/donationCertificates';
import { usePermissions } from '../../lib/permissions';
import DonationCertificateSheet from './DonationCertificateSheet';

export default function DonationCertificatePrint() {
  const { id } = useParams();
  const { user } = usePermissions();
  const backPath = donationCertificatesPath(user?.role);
  const [certificate, setCertificate] = useState<DonationCertificateRecord | null>(null);
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState('');
  const pageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setCertificate(null); setQr(''); setError(''); setPrintError('');
    if (!id) { setLoading(false); setError('This certificate link is incomplete.'); return; }
    apiGet<DonationCertificateRecord>(`/api/donation-certificates/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(async record => {
        const dataUrl = await QRCode.toDataURL(record.verifyUrl, { margin: 2, width: 320, errorCorrectionLevel: 'M' });
        if (controller.signal.aborted) return;
        setCertificate(record); setQr(dataUrl);
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load this certificate.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, attempt]);

  useEffect(() => {
    if (!certificate) return;
    const previous = window.document.title;
    window.document.title = [certificate.recipientName, DONATION_CERTIFICATE_TYPE_LABELS[certificate.type], certificate.certificateNumber]
      .join(' - ').replace(/[\\/:*?"<>|]+/g, '-');
    return () => { window.document.title = previous; };
  }, [certificate]);

  const printCertificate = async () => {
    if (printing || !certificate) return;
    setPrinting(true); setPrintError('');
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const images = [...(pageRef.current?.querySelectorAll<HTMLImageElement>('.donation-certificate img') || [])];
      await Promise.race([
        Promise.all([window.document.fonts.ready, ...images.map(async image => {
          try { await image.decode(); } catch {
            if (image.hasAttribute('data-donation-signature') || image.classList.contains('donation-certificate-qr')) {
              throw new Error('A signature or the QR code could not load. Refresh the page before printing.');
            }
          }
        })]),
        new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('The certificate is still loading. Wait a moment, then try again.')), 10000); }),
      ]);
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      window.print();
    } catch (cause) {
      setPrintError(cause instanceof Error ? cause.message : 'Unable to prepare the certificate for printing.');
    } finally { clearTimeout(timeout); setPrinting(false); }
  };

  const copyLink = async () => {
    if (!certificate) return;
    try { await navigator.clipboard.writeText(certificate.verifyUrl); toast.success('Verification link copied'); }
    catch { toast.error('Could not copy the link. Select it on the certificate instead.'); }
  };

  if (loading) return <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground" role="status"><Loader2 className="size-5 animate-spin" />Loading certificate…</div>;
  if (!certificate || error) return (
    <div className="mx-auto max-w-lg space-y-4 px-6 py-24 text-center">
      <h1 className="text-xl font-semibold">Certificate unavailable</h1>
      <p className="text-sm text-muted-foreground" role="alert">{error || 'This certificate could not be found.'}</p>
      <div className="flex justify-center gap-3"><Button variant="outline" onClick={() => setAttempt(n => n + 1)}><RefreshCw className="size-4" />Retry</Button><Link className={buttonVariants()} to={backPath}>Back to certificates</Link></div>
    </div>
  );

  return (
    <main className="donation-print-page" ref={pageRef}>
      <div className="donation-print-toolbar">
        <Link className={buttonVariants({ variant: 'ghost' })} to={backPath}><ArrowLeft className="size-4" />Donation certificates</Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">A4 · Landscape</span>
          <Button variant="outline" onClick={() => void copyLink()}><Link2 className="size-4" />Copy verification link</Button>
          <Button onClick={() => void printCertificate()} disabled={!qr || printing}>{printing ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />}{printing ? 'Preparing…' : 'Print / Save PDF'}</Button>
        </div>
      </div>
      {certificate.status !== 'ACTIVE' && <p className="donation-print-notice" role="alert">This certificate is {certificate.status.toLowerCase()} and no longer valid. Its verification page shows the current status.</p>}
      {certificate.status === 'ACTIVE' && certificate.signingStatus !== 'SIGNED' && <p className="donation-print-notice" role="status">Awaiting signatures. The certificate becomes valid when every assigned signatory has signed with their own account.</p>}
      {printError && <p className="donation-print-notice" role="alert">{printError}</p>}
      <DonationCertificateSheet type={certificate.type} payload={certificate.payload} certificateNumber={certificate.certificateNumber} issueDate={certificate.issueDate} verifyUrl={certificate.verifyUrl} qrDataUrl={qr} status={certificate.status} signatures={certificate.signatures} signingStatus={certificate.signingStatus} />
      <p className="donation-print-help">In the print dialog choose “Save as PDF”, A4 landscape, and turn off browser headers and footers.</p>
    </main>
  );
}
