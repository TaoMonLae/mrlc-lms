import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { Loader2, RefreshCw, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDonationPeriod, type DonationCertificateVerification } from '@/shared/donationCertificates';
import { formatVolunteerIssueDate, formatVolunteerSignedAt } from '@/shared/volunteerDocumentDates';
import './donationCertificates.css';

export default function VerifyDonationCertificate() {
  const { token } = useParams();
  const [result, setResult] = useState<DonationCertificateVerification | null>(null);
  const [state, setState] = useState<'loading' | 'found' | 'not-found' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null); setState('loading');
    if (!token) { setState('not-found'); return; }
    fetch(`/api/verify/donation/${encodeURIComponent(token)}`, { signal: controller.signal })
      .then(async response => {
        if (response.status === 404) { if (!controller.signal.aborted) setState('not-found'); return; }
        if (!response.ok) throw new Error('Verification unavailable');
        const data: DonationCertificateVerification = await response.json();
        if (!controller.signal.aborted) { setResult(data); setState('found'); }
      })
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [token, attempt]);

  const awaiting = result?.status === 'ACTIVE' && result.signingStatus === 'PENDING' && !result.giftWithdrawn;
  const heading = result?.valid ? 'Verified certificate'
    : result?.status === 'CANCELLED' ? 'Certificate cancelled'
    : result?.status === 'REISSUED' ? 'Certificate superseded'
    : result?.giftWithdrawn ? 'Gift no longer on record'
    : awaiting ? 'Awaiting signatures' : 'Certificate not verified';
  const description = result?.valid ? 'This certificate matches an active record held by the school.'
    : result?.giftWithdrawn ? 'A gift on this certificate was later cancelled or refunded, so the certificate is no longer valid.'
    : awaiting ? 'This certificate has been prepared but is not valid until the assigned signatories sign it.'
    : 'This certificate is not valid. Contact the school for an updated one.';
  const statusText = result?.valid ? 'Active'
    : result?.status === 'CANCELLED' ? 'Cancelled'
    : result?.status === 'REISSUED' ? 'Superseded'
    : result?.giftWithdrawn ? 'Gift withdrawn' : awaiting ? 'Awaiting signatures' : 'Not verified';

  return (
    <main className="donation-mon-script min-h-screen bg-background px-4 py-10 sm:py-16">
      <section className="mx-auto max-w-xl overflow-hidden rounded-sm border border-border bg-card">
        <header className="bg-[#0c2538] px-6 py-6 text-white sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.12em]">{result?.organization.name || 'Mon Refugee Organization'}</p>
          <h1 className="mt-2 text-xl font-semibold">{result?.school.name || 'Mon Refugee Learning Centre'}</h1>
          <p className="mt-1 text-sm text-white/75">Donation certificate verification</p>
        </header>
        <div className="px-6 py-8 sm:px-8" aria-live="polite">
          {state === 'loading' && <div className="py-10 text-center" role="status"><Loader2 className="mx-auto mb-3 size-8 animate-spin text-muted-foreground" /><p>Checking certificate…</p></div>}
          {state === 'not-found' && <div className="py-8 text-center"><ShieldX className="mx-auto mb-4 size-12 text-destructive" /><h2 className="text-xl font-semibold">Certificate not found</h2><p className="mt-2 text-sm text-muted-foreground">No certificate matches this link. Check the address, or scan the QR code on the original certificate.</p></div>}
          {state === 'error' && <div className="py-8 text-center"><ShieldAlert className="mx-auto mb-4 size-12 text-amber-600" /><h2 className="text-xl font-semibold">Unable to verify right now</h2><p className="mt-2 text-sm text-muted-foreground">The verification service could not be reached. This does not mean the certificate is invalid.</p><Button className="mt-5" variant="outline" onClick={() => setAttempt(n => n + 1)}><RefreshCw className="size-4" />Try again</Button></div>}
          {state === 'found' && result && <>
            <div className="mb-7 flex items-start gap-3">
              {result.valid ? <ShieldCheck className="mt-1 size-9 shrink-0 text-emerald-600" /> : <ShieldAlert className="mt-1 size-9 shrink-0 text-amber-600" />}
              <div><h2 className="text-xl font-semibold">{heading}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>
            </div>
            <dl className="divide-y divide-border border-y border-border text-sm">
              <Row label="Presented to" value={result.recipientName} />
              <Row label="Certificate" value={result.certificateType} />
              <Row label={result.period.kind === 'ANNUAL' ? 'Year of giving' : 'Date of gift'} value={formatDonationPeriod(result.period)} />
              {result.period.kind === 'ANNUAL' && <Row label="Gifts recorded" value={String(result.giftCount)} />}
              <Row label="Certificate number" value={result.certificateNumber} />
              <Row label="Issued on" value={formatVolunteerIssueDate(result.issueDate)} />
              <Row label="Status" value={statusText} />
            </dl>
            {(result.signatures.length > 0 || result.uploadedOrganizationSignature) && <section className="mt-6" aria-labelledby="donation-verified-signatures">
              <h3 id="donation-verified-signatures" className="text-sm font-semibold">Signed by</h3>
              <ul className="mt-3 space-y-4">
                {result.signatures.map(signature => <li key={signature.slot} className="border-l-2 border-academic-teal pl-3 text-sm">
                  <p className="font-semibold">{signature.signerName}</p>
                  <p className="text-muted-foreground">{signature.signerTitle} · {signature.slot === 'SCHOOL' ? result.school.name : result.organization.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Signed <time dateTime={signature.signedAt}>{formatVolunteerSignedAt(signature.signedAt)}</time></p>
                </li>)}
                {result.uploadedOrganizationSignature && <li className="border-l-2 border-academic-teal pl-3 text-sm">
                  <p className="font-semibold">{result.uploadedOrganizationSignature.name}</p>
                  <p className="text-muted-foreground">{result.uploadedOrganizationSignature.title} · {result.organization.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Signature supplied by an administrator · {formatVolunteerSignedAt(result.uploadedOrganizationSignature.uploadedAt)}</p>
                </li>}
              </ul>
            </section>}
            <p className="mt-6 text-xs leading-relaxed text-muted-foreground">For the donor’s privacy, gift amounts are not shown here. Compare the name, date and certificate number with the printed certificate. {result.notice}</p>
          </>}
        </div>
      </section>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-5"><dt className="shrink-0 text-muted-foreground sm:w-40">{label}</dt><dd className="min-w-0 break-words font-medium">{value}</dd></div>;
}
