import React from 'react';
import {
  DONATION_CERTIFICATE_TYPE_LABELS, formatDonationDate, formatDonationMoney,
  type DonationCertificatePayload, type DonationCertificateSignature, type DonationCertificateStatus,
  type DonationCertificateType, type DonationSigningStatus,
} from '@/shared/donationCertificates';
import { formatVolunteerIssueDate, formatVolunteerSignedAt } from '@/shared/volunteerDocumentDates';
import './donationCertificates.css';

export interface DonationCertificateSheetProps {
  type: DonationCertificateType;
  payload: DonationCertificatePayload;
  certificateNumber?: string;
  issueDate?: string;
  verifyUrl?: string;
  qrDataUrl?: string;
  status?: DonationCertificateStatus;
  signatures?: DonationCertificateSignature[];
  signingStatus?: DonationSigningStatus;
  draft?: boolean;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function recognitionText(type: DonationCertificateType, payload: DonationCertificatePayload): React.ReactNode {
  const school = payload.school.name;
  const amounts = joinList(payload.totals.map(total => formatDonationMoney(total.amount, total.currency)));
  if (type === 'DONATION') {
    const gift = payload.gifts[0];
    const date = gift?.date ? formatDonationDate(gift.date) : '[date of gift]';
    if (gift?.kind === 'IN_KIND') {
      const items = gift.description.replace(/^Gift in kind · /, '');
      return <>In grateful recognition of your gift of <strong>{items === 'Gift in kind' ? 'goods' : items}</strong> to {school}, received on {date}.</>;
    }
    if (payload.showAmounts && amounts) return <>In grateful recognition of your generous gift of <strong>{amounts}</strong> to {school}, received on {date}.</>;
    return <>In grateful recognition of your generous gift to {school}, received on {date}.</>;
  }
  const year = payload.period.kind === 'ANNUAL' ? payload.period.year : '';
  const count = payload.gifts.length;
  const giftWord = `${count} ${count === 1 ? 'gift' : 'gifts'}`;
  const inKind = payload.inKindCount > 0 && payload.totals.length > 0
    ? `, including ${payload.inKindCount} ${payload.inKindCount === 1 ? 'gift' : 'gifts'} in kind` : '';
  if (payload.showAmounts && amounts) return <>In grateful recognition of your {giftWord} to {school} during {year}, with monetary support totalling <strong>{amounts}</strong>{inKind}.</>;
  return <>In grateful recognition of your {giftWord} to {school} during {year}{inKind}.</>;
}

export default function DonationCertificateSheet({
  type, payload, certificateNumber, issueDate, verifyUrl, qrDataUrl, status = 'ACTIVE', signatures = [], signingStatus, draft = false,
}: DonationCertificateSheetProps) {
  const invalid = !draft && status !== 'ACTIVE';
  const pending = !draft && !invalid && signingStatus !== 'SIGNED';
  const name = payload.donor.name || '[Name of donor]';
  const schoolSignature = signatures.find(signature => signature.slot === 'SCHOOL');
  const organizationSignature = signatures.find(signature => signature.slot === 'ORGANIZATION');
  const eyebrow = payload.period.kind === 'ANNUAL' ? `Annual giving · ${payload.period.year}` : 'With thanks for your gift';

  return (
    <div className="donation-certificate-frame report-print">
      <article className={`donation-certificate ${name.length > 60 ? 'donation-certificate-long-name' : ''}`} aria-label={`${draft ? 'Draft ' : ''}${DONATION_CERTIFICATE_TYPE_LABELS[type]}`}>
        {invalid && <div className="donation-certificate-watermark" aria-hidden="true">{status}</div>}
        {pending && <div className="donation-certificate-watermark donation-certificate-watermark-pending" aria-hidden="true">AWAITING SIGNATURES</div>}
        {draft && <div className="donation-certificate-draft">DRAFT · NOT ISSUED</div>}
        <header className="donation-certificate-header">
          {payload.school.logoUrl && <img className="donation-certificate-logo" src={payload.school.logoUrl} alt="School logo" />}
          <div>
            <p className="donation-certificate-org">{payload.organization.name}</p>
            <p className="donation-certificate-school">{payload.school.name}</p>
            <p className="donation-certificate-program">{payload.school.program}</p>
          </div>
        </header>
        <section className="donation-certificate-body">
          <p className="donation-certificate-eyebrow">{eyebrow}</p>
          <h1 className="donation-certificate-title">Certificate of Appreciation</h1>
          <p className="donation-certificate-presented">Presented to</p>
          <h2 className="donation-certificate-name">{name}</h2>
          <p className="donation-certificate-copy">{recognitionText(type, payload)}</p>
          {payload.message && <p className="donation-certificate-message">{payload.message}</p>}
        </section>
        <div className={`donation-certificate-signatures ${payload.organizationSignatory ? '' : 'donation-certificate-signatures-single'}`}>
          <SignatureBlock name={payload.signatory.name || '[MRLC signatory]'} title={payload.signatory.title || '[Position]'} organization={payload.school.name} signature={schoolSignature} />
          {payload.organizationSignatory && <SignatureBlock name={payload.organizationSignatory.name || '[MRO signatory]'} title={payload.organizationSignatory.title || '[Position]'} organization={payload.organization.name} signature={organizationSignature} uploaded={payload.organizationSignatory.uploadedSignature} />}
        </div>
        <footer className="donation-certificate-footer">
          <div className="donation-certificate-record">
            <p className="donation-certificate-number">{certificateNumber || 'Certificate number assigned on issue'}</p>
            <p>Issued {formatVolunteerIssueDate(issueDate)}</p>
            {invalid && <p className="donation-certificate-alert">{status === 'CANCELLED' ? 'Cancelled · no longer valid' : 'Superseded by a newer certificate'}</p>}
            {pending && <p className="donation-certificate-alert">Awaiting signatures · not yet valid</p>}
            <p className="donation-certificate-notice">{payload.notice}</p>
          </div>
          <div className="donation-certificate-verify">
            {draft ? <div className="donation-certificate-qr donation-certificate-qr-placeholder" aria-hidden="true">QR</div>
              : qrDataUrl ? <img className="donation-certificate-qr" src={qrDataUrl} alt="Scan to verify this certificate" /> : null}
            <div>
              <p className="donation-certificate-verify-title">{draft ? 'Verification added on issue' : 'Verify this certificate'}</p>
              {!draft && verifyUrl ? <a className="donation-certificate-verify-url" href={verifyUrl}>{verifyUrl}</a> : draft ? <p>A unique QR code and link will be printed here.</p> : null}
            </div>
          </div>
        </footer>
      </article>
    </div>
  );
}

function SignatureBlock({ name, title, organization, signature, uploaded }: {
  name: string; title: string; organization: string;
  signature?: DonationCertificateSignature;
  uploaded?: { imageDataUrl: string; uploadedAt: string };
}) {
  const image = signature?.imageDataUrl || uploaded?.imageDataUrl;
  return (
    <div className="donation-certificate-signature">
      <div className="donation-certificate-signature-mark">{image && <img src={image} alt={`Signature of ${name}`} data-donation-signature />}</div>
      <div className="donation-certificate-signature-line" />
      <p className="donation-certificate-signature-name">{name}</p>
      <p>{title}</p>
      <p className="donation-certificate-signature-org">{organization}</p>
      {signature && <p className="donation-certificate-signature-audit">Signed digitally {formatVolunteerSignedAt(signature.signedAt)}</p>}
    </div>
  );
}
