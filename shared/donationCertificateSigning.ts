import crypto from 'node:crypto';
import { canonical } from './volunteerSigning';
import type { DonationCertificatePayload, DonationSigningStatus } from './donationCertificates';

export interface DonationSigningContent {
  id: string;
  certificateNumber: string;
  type: string;
  donorId: string;
  donationId: string | null;
  year: number | null;
  recipientName: string;
  issueDate: Date | string;
  payload: unknown;
  signatoryUserId: string;
  organizationSignatoryUserId: string | null;
}

export function donationContentHash(certificate: DonationSigningContent): string {
  return crypto.createHash('sha256').update(JSON.stringify(canonical({
    id: certificate.id, certificateNumber: certificate.certificateNumber, type: certificate.type,
    donorId: certificate.donorId, donationId: certificate.donationId || null, year: certificate.year ?? null,
    recipientName: certificate.recipientName, issueDate: new Date(certificate.issueDate).toISOString(),
    payload: certificate.payload, signatoryUserId: certificate.signatoryUserId,
    organizationSignatoryUserId: certificate.organizationSignatoryUserId || null,
  }))).digest('hex');
}

export function donationSigningStatus(certificate: DonationSigningContent & {
  signatures?: { slot: string; signerUserId: string; contentHash: string }[];
}): DonationSigningStatus {
  const payload = certificate.payload as DonationCertificatePayload;
  if (payload?.version !== 1) return 'PENDING';
  const contentHash = donationContentHash(certificate);
  const signed = (slot: string, userId?: string | null) => Boolean(userId && certificate.signatures?.some(signature =>
    signature.slot === slot && signature.signerUserId === userId && signature.contentHash === contentHash));
  const uploaded = payload.organizationSignatory?.uploadedSignature;
  const uploadedMro = !certificate.organizationSignatoryUserId && Boolean(uploaded?.uploadedById
    && uploaded.imageDataUrl?.startsWith('data:image/png;base64,') && Number.isFinite(Date.parse(uploaded.uploadedAt)));
  const mroDone = !payload.organizationSignatory || uploadedMro || signed('ORGANIZATION', certificate.organizationSignatoryUserId);
  return signed('SCHOOL', certificate.signatoryUserId) && mroDone ? 'SIGNED' : 'PENDING';
}
