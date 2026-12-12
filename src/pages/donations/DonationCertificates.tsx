import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeft, Award, Ban, CalendarRange, CheckCircle2, ExternalLink, Gift, Link2, Loader2, PenLine, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiGet, apiSend } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';
import {
  buildDonationCertificatePayload, defaultRecipientName, DONATION_CERTIFICATE_TYPE_LABELS, DONATION_DEFAULT_MESSAGE,
  DONATION_DESCRIPTION_LIMIT, DONATION_MESSAGE_LIMIT, DONATION_SIGNER_ROLE_LABELS, DONATION_SIGNER_ROLES, DONATION_TAX_NOTICE, donationGiftDate, formatDonationDate,
  formatDonationMoney, formatDonationPeriod, isDonationIssuerRole, isDonationSignerRole, validateDonationCertificateInput,
  type DonationCertificatePayload, type DonationCertificateRecord, type DonationCertificateSource, type DonationCertificateType,
  type DonationSignatureSlot,
} from '@/shared/donationCertificates';
import { schoolDateKey } from '@/shared/schoolTime';
import { formatVolunteerIssueDate, formatVolunteerSignedAt } from '@/shared/volunteerDocumentDates';
import SignatureCapture from '../documents/SignatureCapture';
import DonationCertificateSheet from './DonationCertificateSheet';

interface DonationOption { id: string; donationNumber: string; amount: number; currency: string; donationType: string; donationDate: string; donor?: { name: string } }
interface DonorOption { id: string; name: string; organization: string | null; donorCode: string }
interface Signatory { id: string; name: string; role: string }
type MroMode = 'NONE' | 'ACCOUNT' | 'UPLOAD';

const selectStyle = 'h-10 w-full rounded-sm border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60';
const linkStyle = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-sm border border-border bg-card px-3 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';
const printPath = (id: string) => `/donations/certificates/${encodeURIComponent(id)}/print`;
const currentYear = Number(schoolDateKey().slice(0, 4));
const YEARS = Array.from({ length: 10 }, (_, index) => currentYear - index);

function statusLabel(certificate: DonationCertificateRecord): string {
  if (certificate.status === 'CANCELLED') return 'Cancelled';
  if (certificate.status === 'REISSUED') return 'Superseded';
  return certificate.signingStatus === 'SIGNED' ? 'Signed' : 'Awaiting signatures';
}

function pendingSlots(certificate: DonationCertificateRecord, userId?: string): DonationSignatureSlot[] {
  if (!userId || certificate.status !== 'ACTIVE') return [];
  const slots: DonationSignatureSlot[] = [];
  if (certificate.signatoryUserId === userId && !certificate.signatures.some(signature => signature.slot === 'SCHOOL')) slots.push('SCHOOL');
  if (certificate.organizationSignatoryUserId === userId && !certificate.signatures.some(signature => signature.slot === 'ORGANIZATION')) slots.push('ORGANIZATION');
  return slots;
}

export default function DonationCertificates() {
  const { user } = usePermissions();
  const [params] = useSearchParams();
  const canIssue = Boolean(user && isDonationIssuerRole(user.role));
  const canAccess = Boolean(user && isDonationSignerRole(user.role));
  const financeView = canIssue || user?.role === 'STAFF';

  const [type, setType] = useState<DonationCertificateType>(params.get('donorId') ? 'ANNUAL' : 'DONATION');
  const [donationId, setDonationId] = useState(params.get('donationId') || '');
  const [donorId, setDonorId] = useState(params.get('donorId') || '');
  const [year, setYear] = useState(() => {
    const value = Number(params.get('year'));
    return Number.isInteger(value) && YEARS.includes(value) ? value : currentYear;
  });
  const [donations, setDonations] = useState<DonationOption[]>([]);
  const [donors, setDonors] = useState<DonorOption[]>([]);
  const [signatories, setSignatories] = useState<Signatory[]>([]);
  const [choicesError, setChoicesError] = useState('');
  const [source, setSource] = useState<DonationCertificateSource | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState('');

  const [recipientName, setRecipientName] = useState('');
  const [message, setMessage] = useState(DONATION_DEFAULT_MESSAGE);
  const [inKindDescription, setInKindDescription] = useState('');
  const [showAmounts, setShowAmounts] = useState(true);
  const [signatoryUserId, setSignatoryUserId] = useState('');
  const [signatoryTitle, setSignatoryTitle] = useState('');
  const [mroMode, setMroMode] = useState<MroMode>('NONE');
  const [mroUserId, setMroUserId] = useState('');
  const [mroName, setMroName] = useState('');
  const [mroTitle, setMroTitle] = useState('');
  const [mroImage, setMroImage] = useState<string | null>(null);
  const [mroConsent, setMroConsent] = useState(false);
  const [mroBusy, setMroBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState('');
  const [issued, setIssued] = useState<DonationCertificateRecord | null>(null);

  const [records, setRecords] = useState<DonationCertificateRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [recordsError, setRecordsError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [signTarget, setSignTarget] = useState<{ certificate: DonationCertificateRecord; slot: DonationSignatureSlot } | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [signConsent, setSignConsent] = useState(false);
  const [signLoading, setSignLoading] = useState(false);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState('');
  const [cancelTarget, setCancelTarget] = useState<DonationCertificateRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const sourceKey = useRef('');

  const loadRecords = useCallback(async (signal?: AbortSignal) => {
    setRecordsLoading(true); setRecordsError('');
    try {
      const data = await apiGet<DonationCertificateRecord[]>('/api/donation-certificates', { signal });
      if (!signal?.aborted) setRecords(data);
    } catch (error) {
      if (!signal?.aborted) setRecordsError(error instanceof Error ? error.message : 'Could not load certificates.');
    } finally { if (!signal?.aborted) setRecordsLoading(false); }
  }, []);

  useEffect(() => {
    if (!canAccess) return;
    const controller = new AbortController();
    void loadRecords(controller.signal);
    if (canIssue) {
      Promise.all([
        apiGet<DonationOption[]>('/api/donations?status=RECEIVED,PROCESSED', { signal: controller.signal }),
        apiGet<DonorOption[] | { donors: DonorOption[] }>('/api/donors', { signal: controller.signal }),
        apiGet<{ signatories: Signatory[] }>('/api/donation-certificates/options', { signal: controller.signal }),
      ]).then(([donationList, donorList, options]) => {
        if (controller.signal.aborted) return;
        setDonations(donationList);
        setDonors(Array.isArray(donorList) ? donorList : donorList.donors || []);
        setSignatories(options.signatories);
      }).catch(error => { if (!controller.signal.aborted) setChoicesError(error instanceof Error ? error.message : 'Could not load donations and signatories.'); });
    }
    return () => controller.abort();
  }, [canAccess, canIssue, loadRecords]);

  useEffect(() => {
    if (!canIssue) return;
    const ready = type === 'DONATION' ? Boolean(donationId) : Boolean(donorId);
    if (!ready) { setSource(null); setSourceError(''); return; }
    const controller = new AbortController();
    const search = type === 'DONATION'
      ? `type=DONATION&donationId=${encodeURIComponent(donationId)}`
      : `type=ANNUAL&donorId=${encodeURIComponent(donorId)}&year=${year}`;
    setSourceLoading(true); setSourceError(''); setSource(null);
    apiGet<DonationCertificateSource>(`/api/donation-certificates/source?${search}`, { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return;
        setSource(data);
        if (sourceKey.current !== `${data.donor.id}`) {
          sourceKey.current = data.donor.id;
          setRecipientName(defaultRecipientName(data.donor));
        }
      })
      .catch(error => { if (!controller.signal.aborted) setSourceError(error instanceof Error ? error.message : 'Could not load this gift.'); })
      .finally(() => { if (!controller.signal.aborted) setSourceLoading(false); });
    return () => controller.abort();
  }, [canIssue, type, donationId, donorId, year]);

  const touch = () => { setReviewed(false); setIssueError(''); setIssued(null); };
  const singleInKind = type === 'DONATION' && source?.donations[0]?.donationType === 'IN_KIND';
  const signatoryName = signatories.find(person => person.id === signatoryUserId)?.name || '';
  const mroAccountName = signatories.find(person => person.id === mroUserId)?.name || '';

  const payload: DonationCertificatePayload | null = useMemo(() => {
    if (!source) return null;
    return buildDonationCertificatePayload({
      type, donor: source.donor, donations: source.donations, year: source.year, school: source.school,
      input: { recipientName, message, inKindDescription, showAmounts, signatoryTitle, organizationSignatoryTitle: mroTitle },
      signatoryName,
      organizationSignatory: mroMode === 'ACCOUNT' ? { name: mroAccountName, title: mroTitle.trim() }
        : mroMode === 'UPLOAD' ? { name: mroName.trim(), title: mroTitle.trim(), ...(mroImage ? { uploadedSignature: { imageDataUrl: mroImage, uploadedAt: '', uploadedById: '' } } : {}) }
        : null,
    });
  }, [source, type, recipientName, message, inKindDescription, showAmounts, signatoryTitle, signatoryName, mroMode, mroAccountName, mroName, mroTitle, mroImage]);

  const issue = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (issuing || mroBusy || !source) return;
    const result = validateDonationCertificateInput({
      type, ...(type === 'DONATION' ? { donationId } : { donorId, year }),
      recipientName, message, inKindDescription, showAmounts, signatoryUserId, signatoryTitle,
      ...(mroMode === 'ACCOUNT' ? { organizationSignatoryUserId: mroUserId, organizationSignatoryTitle: mroTitle } : {}),
      ...(mroMode === 'UPLOAD' ? { organizationSignatoryName: mroName, organizationSignatoryTitle: mroTitle, organizationSignatureImage: mroImage || '', organizationSignatureConsent: mroConsent } : {}),
    });
    if (result.success === false) { setIssueError(result.error); return; }
    if (singleInKind && !inKindDescription.trim()) { setIssueError('Describe the items given so the certificate can name them.'); return; }
    if (!reviewed) { setIssueError('Check the preview and tick the confirmation box first.'); return; }
    setIssuing(true); setIssueError('');
    try {
      const created = await apiSend<DonationCertificateRecord>('/api/donation-certificates', 'POST', result.data);
      setIssued(created); setRecords(previous => [created, ...previous]); setReviewed(false);
      setSource(previous => previous ? { ...previous, activeCertificate: { id: created.id, certificateNumber: created.certificateNumber } } : previous);
      toast.success('Certificate created. The assigned signatories can now sign it.');
    } catch (error) {
      setIssueError(error instanceof Error ? error.message : 'Could not create the certificate. Your details have been kept.');
    } finally { setIssuing(false); }
  };

  const copyLink = async (certificate: DonationCertificateRecord) => {
    try { await navigator.clipboard.writeText(certificate.verifyUrl); toast.success('Verification link copied'); }
    catch { toast.error('Could not copy the link. Open the certificate to see it.'); }
  };

  const openSigning = async (certificate: DonationCertificateRecord, slot: DonationSignatureSlot) => {
    setSignTarget({ certificate, slot }); setSignature(null); setSignConsent(false); setSignError(''); setSignLoading(true);
    try {
      const fresh = await apiGet<DonationCertificateRecord>(`/api/donation-certificates/${encodeURIComponent(certificate.id)}`);
      setSignTarget({ certificate: fresh, slot });
      if (!pendingSlots(fresh, user?.id).includes(slot)) setSignError('This certificate is no longer waiting for your signature. Close this and refresh the list.');
    } catch (error) { setSignError(error instanceof Error ? error.message : 'Could not load the certificate.'); }
    finally { setSignLoading(false); }
  };

  const sign = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signTarget || !signature || !signConsent || signing || signLoading || captureBusy) return;
    setSigning(true); setSignError('');
    try {
      const updated = await apiSend<DonationCertificateRecord>(`/api/donation-certificates/${encodeURIComponent(signTarget.certificate.id)}/sign`, 'POST', {
        slot: signTarget.slot, imageDataUrl: signature, consent: true, contentHash: signTarget.certificate.contentHash,
      });
      setRecords(previous => previous.map(record => record.id === updated.id ? updated : record));
      if (issued?.id === updated.id) setIssued(updated);
      setSignTarget(null);
      toast.success(updated.signingStatus === 'SIGNED' ? 'Signed. The certificate is now valid.' : 'Signature saved. The other signatory still needs to sign.');
    } catch (error) { setSignError(error instanceof Error ? error.message : 'Could not save your signature.'); }
    finally { setSigning(false); }
  };

  const cancel = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cancelTarget || cancelling) return;
    if (!cancelReason.trim()) { setCancelError('Enter a reason.'); return; }
    setCancelling(true); setCancelError('');
    try {
      const updated = await apiSend<DonationCertificateRecord>(`/api/donation-certificates/${encodeURIComponent(cancelTarget.id)}/cancel`, 'POST', { reason: cancelReason.trim() });
      setRecords(previous => previous.map(record => record.id === updated.id ? updated : record));
      if (issued?.id === updated.id) setIssued(updated);
      if (source?.activeCertificate?.id === updated.id) setSource({ ...source, activeCertificate: null });
      setCancelTarget(null);
      toast.success('Certificate cancelled. Its verification page now shows it is no longer valid.');
    } catch (error) { setCancelError(error instanceof Error ? error.message : 'Could not cancel the certificate.'); }
    finally { setCancelling(false); }
  };

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return records.filter(record => {
      const matchesStatus = statusFilter === 'ALL' || (statusFilter === 'PENDING' ? record.status === 'ACTIVE' && record.signingStatus === 'PENDING'
        : statusFilter === 'SIGNED' ? record.status === 'ACTIVE' && record.signingStatus === 'SIGNED' : record.status === statusFilter);
      return matchesStatus && (!term || `${record.recipientName} ${record.certificateNumber}`.toLocaleLowerCase().includes(term));
    });
  }, [records, query, statusFilter]);

  if (!canAccess) return <div className="rounded-sm border border-border bg-card p-6"><h1 className="text-lg font-semibold">Staff access required</h1><p className="mt-2 text-sm text-muted-foreground">Only school staff accounts can open donation certificates.</p></div>;

  const blocked = Boolean(source?.activeCertificate);
  const giftSummary = source ? summarizeSource(source) : '';

  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      <header>
        <Link to={financeView ? '/donations' : '/dashboard'} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{financeView ? 'Donations' : 'Dashboard'}</Link>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Donation certificates</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{canIssue ? 'Thank donors with a signed certificate. Each one has a QR code and link that anyone can use to check it is genuine.' : 'Review and sign the certificates assigned to your account.'}</p>
      </header>

      {canIssue && <>
        {choicesError && <p role="alert" className="rounded-sm border border-destructive/30 p-4 text-sm text-destructive">{choicesError}</p>}
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(340px,0.8fr)_minmax(0,1.2fr)]">
          <form onSubmit={issue} className="min-w-0 rounded-sm border border-border bg-card">
            <fieldset disabled={issuing} className="min-w-0 space-y-5 p-5">
              <legend className="sr-only">Certificate details</legend>
              <div>
                <h2 className="text-base font-semibold">1. Choose the gift</h2>
                <div role="radiogroup" aria-label="Certificate type" className="mt-3 grid grid-cols-2 gap-2">
                  {([['DONATION', 'One donation', Gift], ['ANNUAL', 'A year of giving', CalendarRange]] as const).map(([value, label, Icon]) => (
                    <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-sm border px-3 py-2.5 text-sm font-medium focus-within:ring-2 focus-within:ring-ring ${type === value ? 'border-academic-teal bg-academic-teal/10' : 'border-border hover:border-foreground/40'}`}>
                      <input type="radio" name="certificate-type" className="sr-only" checked={type === value} onChange={() => { setType(value); touch(); }} />
                      <Icon className={`size-4 ${type === value ? 'text-academic-teal' : 'text-muted-foreground'}`} />{label}
                    </label>
                  ))}
                </div>
              </div>
              {type === 'DONATION' ? (
                <Field id="certificate-donation" label="Donation *">
                  <select id="certificate-donation" className={selectStyle} value={donationId} onChange={event => { setDonationId(event.target.value); touch(); }}>
                    <option value="">Choose a received donation</option>
                    {donations.map(donation => <option key={donation.id} value={donation.id}>{donation.donationNumber} · {donation.donor?.name || 'Unknown donor'} · {donation.donationType === 'IN_KIND' ? 'In kind' : formatDonationMoney(donation.amount, donation.currency || 'MYR')} · {formatDonationDate(donationGiftDate(donation.donationDate))}</option>)}
                  </select>
                  <p className="text-xs text-muted-foreground">Only received or processed donations appear here.</p>
                </Field>
              ) : (
                <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                  <Field id="certificate-donor" label="Donor *">
                    <select id="certificate-donor" className={selectStyle} value={donorId} onChange={event => { setDonorId(event.target.value); touch(); }}>
                      <option value="">Choose a donor</option>
                      {donors.map(donor => <option key={donor.id} value={donor.id}>{donor.name}{donor.organization ? ` · ${donor.organization}` : ''}</option>)}
                    </select>
                  </Field>
                  <Field id="certificate-year" label="Year *">
                    <select id="certificate-year" className={selectStyle} value={year} onChange={event => { setYear(Number(event.target.value)); touch(); }}>
                      {YEARS.map(option => <option key={option} value={option}>{option}</option>)}
                    </select>
                  </Field>
                </div>
              )}
              {sourceLoading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading the gift…</p>}
              {sourceError && <p role="alert" className="text-sm text-destructive">{sourceError}</p>}
              {source && <div className="rounded-sm border border-border bg-muted/30 px-3 py-2.5 text-sm"><p className="font-medium">{source.donor.name}</p><p className="mt-0.5 text-muted-foreground">{giftSummary}</p></div>}
              {blocked && source?.activeCertificate && <div role="alert" className="rounded-sm border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">Certificate {source.activeCertificate.certificateNumber} is already active for this gift. <Link className="font-semibold underline" to={printPath(source.activeCertificate.id)}>Open it</Link>, or cancel it below before issuing a new one.</div>}

              <div className="space-y-4 border-t border-border pt-5">
                <h2 className="text-base font-semibold">2. Wording</h2>
                <Field id="certificate-name" label="Name on the certificate *"><Input id="certificate-name" className="donation-mon-script" value={recipientName} maxLength={160} onChange={event => { setRecipientName(event.target.value); touch(); }} placeholder="e.g. Daw Mi Mi Than or Lim Family" /></Field>
                {singleInKind && <Field id="certificate-items" label="Items given *"><Input id="certificate-items" value={inKindDescription} maxLength={DONATION_DESCRIPTION_LIMIT} onChange={event => { setInKindDescription(event.target.value); touch(); }} placeholder="e.g. 20 bags of rice and cooking oil" /></Field>}
                <Field id="certificate-message" label="Thank-you message">
                  <Textarea id="certificate-message" rows={3} value={message} maxLength={DONATION_MESSAGE_LIMIT} onChange={event => { setMessage(event.target.value); touch(); }} />
                  <p className="text-xs text-muted-foreground">{message.length}/{DONATION_MESSAGE_LIMIT} characters. Leave blank to print no message.</p>
                </Field>
                <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4" checked={showAmounts} onChange={event => { setShowAmounts(event.target.checked); touch(); }} /><span>Print the amount on the certificate<span className="block text-xs text-muted-foreground">The public verification page never shows amounts.</span></span></label>
              </div>

              <div className="space-y-4 border-t border-border pt-5">
                <h2 className="text-base font-semibold">3. Signatures</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="certificate-signatory" label="MRLC signatory *">
                    <select id="certificate-signatory" className={selectStyle} value={signatoryUserId} onChange={event => { setSignatoryUserId(event.target.value); touch(); }}>
                      <option value="">Choose a staff account</option>
                      <SignatoryOptions people={signatories} />
                    </select>
                  </Field>
                  <Field id="certificate-signatory-title" label="Position *"><Input id="certificate-signatory-title" value={signatoryTitle} maxLength={120} onChange={event => { setSignatoryTitle(event.target.value); touch(); }} placeholder="e.g. School Director" /></Field>
                </div>
                <Field id="certificate-mro-mode" label="MRO signatory">
                  <select id="certificate-mro-mode" className={selectStyle} value={mroMode} onChange={event => { setMroMode(event.target.value as MroMode); setMroConsent(false); touch(); }}>
                    <option value="NONE">No MRO signature</option>
                    <option value="ACCOUNT">An MRO person with an account here</option>
                    <option value="UPLOAD">An MRO person without an account (upload signature)</option>
                  </select>
                </Field>
                {mroMode === 'ACCOUNT' && <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="certificate-mro-user" label="MRO signatory *"><select id="certificate-mro-user" className={selectStyle} value={mroUserId} onChange={event => { setMroUserId(event.target.value); touch(); }}><option value="">Choose an account</option><SignatoryOptions people={signatories.filter(person => person.id !== signatoryUserId)} /></select></Field>
                  <Field id="certificate-mro-title" label="Position *"><Input id="certificate-mro-title" value={mroTitle} maxLength={120} onChange={event => { setMroTitle(event.target.value); touch(); }} placeholder="e.g. Secretary, MRO" /></Field>
                </div>}
                {mroMode === 'UPLOAD' && <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field id="certificate-mro-name" label="Full name *"><Input id="certificate-mro-name" value={mroName} maxLength={120} onChange={event => { setMroName(event.target.value); setMroConsent(false); touch(); }} /></Field>
                    <Field id="certificate-mro-upload-title" label="Position *"><Input id="certificate-mro-upload-title" value={mroTitle} maxLength={120} onChange={event => { setMroTitle(event.target.value); setMroConsent(false); touch(); }} /></Field>
                  </div>
                  <SignatureCapture id="certificate-mro-signature" uploadOnly value={mroImage} onChange={value => { setMroImage(value); setMroConsent(false); touch(); }} onBusyChange={setMroBusy} disabled={issuing} />
                  <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4" checked={mroConsent} disabled={!mroImage || mroBusy} onChange={event => { setMroConsent(event.target.checked); touch(); }} /><span>I have this person’s permission to use their signature on this certificate.</span></label>
                </div>}
                <p className="text-xs text-muted-foreground">Each person with an account signs on screen with their own login. The certificate is valid only after everyone has signed.</p>
              </div>
            </fieldset>
            <div className="space-y-4 border-t border-border bg-muted/30 p-5">
              <label className="flex items-start gap-3 text-sm leading-5"><input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={reviewed} disabled={issuing || !source || blocked} onChange={event => { setReviewed(event.target.checked); setIssueError(''); }} /><span>I have checked the preview, including the name, the gift and the signatories.</span></label>
              <p className="text-xs leading-5 text-muted-foreground">{DONATION_TAX_NOTICE}</p>
              {issueError && <p role="alert" className="text-sm text-destructive">{issueError}</p>}
              <Button type="submit" className="w-full" disabled={issuing || mroBusy || !source || blocked || !reviewed}>{issuing ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}{issuing ? 'Creating certificate…' : 'Create and send for signing'}</Button>
            </div>
          </form>

          <aside className="min-w-0 space-y-3 xl:sticky xl:top-6" aria-label="Certificate preview">
            {issued && <div role="status" className="rounded-sm border border-academic-teal/40 bg-academic-teal/10 p-4">
              <div className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-academic-teal" /><div><p className="font-semibold">{statusLabel(issued)}</p><p className="mt-1 text-sm text-muted-foreground">{issued.certificateNumber} · {issued.recipientName}</p></div></div>
              <div className="mt-3 flex flex-wrap gap-2"><Link className={linkStyle} to={printPath(issued.id)}><ExternalLink className="size-4" />Open / print</Link><Button type="button" variant="outline" size="sm" onClick={() => void copyLink(issued)}><Link2 className="size-4" />Copy verification link</Button></div>
            </div>}
            <div className="flex items-center gap-2"><h2 className="text-sm font-semibold">Preview</h2><Badge variant="outline">Draft</Badge><span className="text-xs text-muted-foreground">A4 landscape</span></div>
            <div className="min-w-0 border border-border bg-muted/40 p-3 sm:p-5">
              {payload ? <DonationCertificateSheet type={type} payload={payload} draft />
                : <div className="grid aspect-[297/210] place-items-center border border-dashed border-border bg-card px-6 text-center text-sm text-muted-foreground"><span><Award className="mx-auto mb-2 size-6" />{type === 'DONATION' ? 'Choose a donation to see the certificate.' : 'Choose a donor and year to see the certificate.'}</span></div>}
            </div>
          </aside>
        </div>
      </>}

      <section className="rounded-sm border border-border bg-card" aria-labelledby="certificate-records">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
          <div><h2 id="certificate-records" className="text-base font-semibold">{canIssue ? 'Issued certificates' : 'Certificates assigned to you'}</h2><p className="mt-1 text-xs text-muted-foreground">Open a certificate to print it, or copy its verification link to send to the donor.</p></div>
          <Button variant="outline" size="sm" disabled={recordsLoading} onClick={() => void loadRecords()}><RefreshCw className={`size-4 ${recordsLoading ? 'animate-spin' : ''}`} />Refresh</Button>
        </div>
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row">
          <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" /><Input aria-label="Search certificates" className="pl-9" placeholder="Search name or certificate number" value={query} onChange={event => setQuery(event.target.value)} /></div>
          <select aria-label="Filter by status" className={`${selectStyle} sm:w-52`} value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="ALL">All statuses</option><option value="PENDING">Awaiting signatures</option><option value="SIGNED">Signed</option><option value="CANCELLED">Cancelled</option></select>
        </div>
        {recordsLoading ? <p role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading certificates…</p>
          : recordsError ? <div role="alert" className="space-y-3 p-6"><p className="text-sm text-destructive">{recordsError}</p><Button variant="outline" onClick={() => void loadRecords()}>Try again</Button></div>
          : filtered.length === 0 ? <div className="p-10 text-center"><Award className="mx-auto mb-3 size-8 text-muted-foreground" /><p className="text-sm font-semibold">{records.length ? 'No matching certificates' : canIssue ? 'No certificates yet' : 'Nothing assigned to you'}</p><p className="mt-1 text-sm text-muted-foreground">{records.length ? 'Try another name or status.' : canIssue ? 'Choose a donation above to thank your first donor.' : 'You will see certificates here when you are chosen as a signatory.'}</p></div>
          : <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="bg-muted/40 text-xs text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Donor / certificate</th><th className="px-4 py-3 font-medium">Gift</th><th className="px-4 py-3 font-medium">Issued</th><th className="px-4 py-3 font-medium">Status</th><th className="px-5 py-3 text-right font-medium">Actions</th></tr></thead>
            <tbody className="divide-y divide-border">{filtered.map(record => <tr key={record.id}>
              <td className="min-w-52 px-5 py-4"><p className="donation-mon-script font-semibold">{record.recipientName}</p><p className="mt-1 text-xs text-muted-foreground">{DONATION_CERTIFICATE_TYPE_LABELS[record.type]}</p><p className="mt-1 text-[11px] tabular-nums text-muted-foreground">{record.certificateNumber}</p></td>
              <td className="min-w-40 px-4 py-4 text-xs leading-5">{formatDonationPeriod(record.payload.period)}{record.type === 'ANNUAL' && <><br /><span className="text-muted-foreground">{record.payload.gifts.length} {record.payload.gifts.length === 1 ? 'gift' : 'gifts'}</span></>}</td>
              <td className="whitespace-nowrap px-4 py-4 text-xs">{formatVolunteerIssueDate(record.issueDate)}</td>
              <td className="px-4 py-4"><Badge variant={record.status === 'ACTIVE' ? 'outline' : 'destructive'} className={record.status === 'ACTIVE' ? (record.signingStatus === 'SIGNED' ? 'border-academic-teal/40 text-academic-teal' : 'border-amber-400 text-amber-700 dark:text-amber-300') : ''}>{statusLabel(record)}</Badge></td>
              <td className="px-5 py-4"><div className="flex flex-wrap justify-end gap-2">
                {pendingSlots(record, user?.id).map(slot => <Button key={slot} variant="outline" size="sm" onClick={() => void openSigning(record, slot)}><PenLine className="size-4" />Sign {slot === 'SCHOOL' ? 'MRLC' : 'MRO'}</Button>)}
                <Link className={linkStyle} to={printPath(record.id)} aria-label={`Open certificate ${record.certificateNumber}`}><ExternalLink className="size-4" />Open</Link>
                <Button variant="ghost" size="icon" title="Copy verification link" aria-label={`Copy verification link for ${record.certificateNumber}`} onClick={() => void copyLink(record)}><Link2 className="size-4" /></Button>
                {canIssue && record.status === 'ACTIVE' && <Button variant="ghost" size="icon" className="text-destructive" title="Cancel certificate" aria-label={`Cancel certificate ${record.certificateNumber}`} onClick={() => { setCancelTarget(record); setCancelReason(''); setCancelError(''); }}><Ban className="size-4" /></Button>}
              </div></td>
            </tr>)}</tbody>
          </table></div>}
      </section>

      <Dialog open={Boolean(signTarget)} onOpenChange={open => { if (!open && !signing) setSignTarget(null); }}>
        <DialogContent showCloseButton={!signing} className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
          <form onSubmit={sign} className="min-w-0 space-y-5">
            <DialogHeader><DialogTitle>Sign as the {signTarget?.slot === 'SCHOOL' ? 'MRLC' : 'MRO'} signatory</DialogTitle><DialogDescription>Read the certificate below, then draw or upload your signature. Your signature is linked to this exact wording.</DialogDescription></DialogHeader>
            {signLoading ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading the latest version…</p> : signTarget && <>
              <div className="min-w-0 overflow-x-auto border border-border bg-muted/40 p-2" role="region" aria-label="Certificate to sign" tabIndex={0}>
                <div className="min-w-[640px]"><DonationCertificateSheet type={signTarget.certificate.type} payload={signTarget.certificate.payload} certificateNumber={signTarget.certificate.certificateNumber} issueDate={signTarget.certificate.issueDate} status={signTarget.certificate.status} signatures={signTarget.certificate.signatures} signingStatus={signTarget.certificate.signingStatus} /></div>
              </div>
              {signTarget.certificate.signatures.length > 0 && <ul className="space-y-1 text-xs text-muted-foreground">{signTarget.certificate.signatures.map(signed => <li key={signed.id}>{signed.signerName} · {signed.signerTitle} · signed {formatVolunteerSignedAt(signed.signedAt)}</li>)}</ul>}
              <SignatureCapture key={`${signTarget.certificate.id}-${signTarget.slot}`} id="certificate-digital-signature" value={signature} onChange={value => { setSignature(value); setSignConsent(false); }} onBusyChange={setCaptureBusy} disabled={signing || Boolean(signError)} />
              <label className="flex items-start gap-3 text-sm leading-5"><input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={signConsent} disabled={signing || captureBusy || Boolean(signError)} onChange={event => setSignConsent(event.target.checked)} /><span>I have read this certificate, I am its assigned {signTarget.slot === 'SCHOOL' ? 'MRLC' : 'MRO'} signatory, and I authorize my signature on it.</span></label>
            </>}
            {signError && <p role="alert" className="text-sm text-destructive">{signError}</p>}
            <DialogFooter><Button type="button" variant="outline" disabled={signing} onClick={() => setSignTarget(null)}>Close</Button><Button type="submit" disabled={signing || signLoading || captureBusy || !signature || !signConsent || Boolean(signError)}>{signing ? <Loader2 className="size-4 animate-spin" /> : <PenLine className="size-4" />}{signing ? 'Saving signature…' : 'Sign certificate'}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(cancelTarget)} onOpenChange={open => { if (!open && !cancelling) setCancelTarget(null); }}>
        <DialogContent showCloseButton={!cancelling}>
          <form onSubmit={cancel} className="space-y-4">
            <DialogHeader><DialogTitle>Cancel this certificate?</DialogTitle><DialogDescription>{cancelTarget?.certificateNumber} for {cancelTarget?.recipientName} stays on record, and its verification page will show that it is no longer valid. You can then issue a corrected one.</DialogDescription></DialogHeader>
            <Field id="certificate-cancel-reason" label="Reason *"><Textarea id="certificate-cancel-reason" value={cancelReason} maxLength={500} disabled={cancelling} onChange={event => setCancelReason(event.target.value)} placeholder="e.g. The donor’s name was misspelled" /></Field>
            {cancelError && <p role="alert" className="text-sm text-destructive">{cancelError}</p>}
            <DialogFooter><Button type="button" variant="outline" disabled={cancelling} onClick={() => setCancelTarget(null)}>Keep certificate</Button><Button type="submit" variant="destructive" disabled={cancelling || !cancelReason.trim()}>{cancelling ? <Loader2 className="size-4 animate-spin" /> : <Ban className="size-4" />}{cancelling ? 'Cancelling…' : 'Cancel certificate'}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function summarizeSource(source: DonationCertificateSource): string {
  if (source.type === 'DONATION') {
    const donation = source.donations[0];
    const value = donation.donationType === 'IN_KIND' ? 'Gift in kind' : formatDonationMoney(donation.amount, donation.currency || 'MYR');
    return `${donation.donationNumber} · ${value} · ${formatDonationDate(donationGiftDate(donation.donationDate))}`;
  }
  const money = new Map<string, number>();
  let inKind = 0;
  for (const donation of source.donations) {
    if (donation.donationType === 'IN_KIND') { inKind += 1; continue; }
    const currency = donation.currency || 'MYR';
    money.set(currency, (money.get(currency) || 0) + donation.amount);
  }
  const parts = [`${source.donations.length} ${source.donations.length === 1 ? 'gift' : 'gifts'} in ${source.year}`,
    ...[...money.entries()].map(([currency, amount]) => formatDonationMoney(amount, currency))];
  if (inKind) parts.push(`${inKind} in kind`);
  return parts.join(' · ');
}

function SignatoryOptions({ people }: { people: Signatory[] }) {
  return <>{DONATION_SIGNER_ROLES.map(role => {
    const group = people.filter(person => person.role === role);
    return group.length ? <optgroup key={role} label={DONATION_SIGNER_ROLE_LABELS[role]}>{group.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</optgroup> : null;
  })}</>;
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id}>{label}</Label>{children}</div>;
}
