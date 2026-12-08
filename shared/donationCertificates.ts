import { schoolDateKey } from './schoolTime';

export const DONATION_CERTIFICATE_TYPE_LABELS = {
  DONATION: 'Certificate of Appreciation',
  ANNUAL: 'Annual Certificate of Appreciation',
} as const;

export type DonationCertificateType = keyof typeof DONATION_CERTIFICATE_TYPE_LABELS;
export type DonationCertificateStatus = 'ACTIVE' | 'CANCELLED' | 'REISSUED';
export type DonationSignatureSlot = 'SCHOOL' | 'ORGANIZATION';
export type DonationSigningStatus = 'PENDING' | 'SIGNED';

export const DONATION_ORGANIZATION_NAME = 'Mon Refugee Organization';
export const DONATION_SCHOOL_NAME = 'Mon Refugee Learning Centre';
export const DONATION_PROGRAM_NAME = 'GED Program';
export const DONATION_ISSUER_ROLES = ['ADMIN', 'ACCOUNTANT'] as const;
export const DONATION_SIGNER_ROLES = ['ADMIN', 'ACCOUNTANT', 'STAFF', 'TEACHER', 'LIBRARIAN', 'CASE_WORKER'] as const;
export const DONATION_SIGNER_ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrators', ACCOUNTANT: 'Accountants', STAFF: 'Staff', TEACHER: 'Teachers', LIBRARIAN: 'Librarians', CASE_WORKER: 'Case workers',
};
export function donationCertificatesPath(role: unknown): string {
  return isDonationIssuerRole(role) || role === 'STAFF' ? '/donations/certificates' : '/documents/donation-certificates';
}
export const DONATION_CERTIFIABLE_STATUSES = ['RECEIVED', 'PROCESSED'] as const;
export const DONATION_TAX_NOTICE = 'This certificate acknowledges a gift. It is not an official receipt for tax deduction under subsection 44(6) of the Income Tax Act 1967.';
export const DONATION_DEFAULT_MESSAGE = 'Your generosity helps refugee young people continue their education and prepare for the GED.';
export const DONATION_MESSAGE_LIMIT = 400;
export const DONATION_DESCRIPTION_LIMIT = 200;
export const DONATION_ANNUAL_GIFT_LIMIT = 60;

export function isDonationIssuerRole(role: unknown): boolean {
  return typeof role === 'string' && (DONATION_ISSUER_ROLES as readonly string[]).includes(role);
}
export function isDonationSignerRole(role: unknown): boolean {
  return typeof role === 'string' && (DONATION_SIGNER_ROLES as readonly string[]).includes(role);
}
export function isDonationCertificateType(value: unknown): value is DonationCertificateType {
  return typeof value === 'string' && Object.hasOwn(DONATION_CERTIFICATE_TYPE_LABELS, value);
}
export function isCertifiableDonationStatus(status: unknown): boolean {
  return typeof status === 'string' && (DONATION_CERTIFIABLE_STATUSES as readonly string[]).includes(status);
}

export interface DonationSourceRecord {
  id: string;
  donationNumber: string;
  amount: number;
  currency: string;
  donationType: string;
  status: string;
  purpose: string | null;
  designation: string | null;
  donationDate: string | Date;
}

export interface DonationSourceDonor {
  id: string;
  name: string;
  organization: string | null;
  donorType: string;
}

export interface DonationCertificateGift {
  donationId: string;
  donationNumber: string;
  date: string;
  kind: 'MONEY' | 'IN_KIND';
  amount: number | null;
  currency: string | null;
  description: string;
}

export interface DonationCertificateTotal { currency: string; amount: number }

export interface DonationCertificatePayload {
  version: 1;
  organization: { name: string };
  school: {
    name: string;
    program: string;
    logoUrl: string | null;
    address: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
  };
  donor: { name: string; organization: string | null };
  period: { kind: 'DONATION'; date: string } | { kind: 'ANNUAL'; year: number };
  gifts: DonationCertificateGift[];
  totals: DonationCertificateTotal[];
  inKindCount: number;
  showAmounts: boolean;
  message: string;
  signatory: { name: string; title: string };
  organizationSignatory: { name: string; title: string; uploadedSignature?: { imageDataUrl: string; uploadedAt: string; uploadedById: string } } | null;
  notice: string;
}

export interface DonationCertificateInput {
  type: DonationCertificateType;
  donationId?: string;
  donorId?: string;
  year?: number;
  recipientName: string;
  message: string;
  inKindDescription?: string;
  showAmounts: boolean;
  signatoryUserId: string;
  signatoryTitle: string;
  organizationSignatoryUserId?: string;
  organizationSignatoryName?: string;
  organizationSignatoryTitle?: string;
  organizationSignatureImage?: string;
  organizationSignatureConsent?: boolean;
}

export interface DonationCertificateSignature {
  id: string;
  slot: DonationSignatureSlot;
  signerUserId: string;
  signerName: string;
  signerTitle: string;
  imageDataUrl: string;
  contentHash: string;
  signedAt: string;
}

export interface DonationCertificateRecord {
  id: string;
  certificateNumber: string;
  verifyToken: string;
  verifyUrl: string;
  type: DonationCertificateType;
  status: DonationCertificateStatus;
  donorId: string;
  donationId: string | null;
  year: number | null;
  recipientName: string;
  payload: DonationCertificatePayload;
  issuedByName: string;
  issueDate: string;
  cancelledReason: string | null;
  signatoryUserId: string;
  organizationSignatoryUserId: string | null;
  signatures: DonationCertificateSignature[];
  signingStatus: DonationSigningStatus;
  contentHash: string;
  createdAt: string;
}

export interface DonationCertificateSource {
  type: DonationCertificateType;
  donor: DonationSourceDonor;
  donations: DonationSourceRecord[];
  year: number | null;
  activeCertificate: { id: string; certificateNumber: string } | null;
  school: DonationCertificatePayload['school'];
}

export interface DonationCertificateVerification {
  valid: boolean;
  status: DonationCertificateStatus;
  signingStatus: DonationSigningStatus;
  giftWithdrawn: boolean;
  certificateNumber: string;
  certificateType: string;
  recipientName: string;
  period: DonationCertificatePayload['period'];
  giftCount: number;
  issueDate: string;
  organization: { name: string };
  school: DonationCertificatePayload['school'];
  notice: string;
  signatures: { slot: DonationSignatureSlot; signerName: string; signerTitle: string; signedAt: string }[];
  uploadedOrganizationSignature?: { name: string; title: string; uploadedAt: string };
}

export function donationCertificateLabel(type: string): string {
  return isDonationCertificateType(type) ? DONATION_CERTIFICATE_TYPE_LABELS[type] : type.replaceAll('_', ' ');
}

export function defaultRecipientName(donor: Pick<DonationSourceDonor, 'name' | 'organization' | 'donorType'>): string {
  if (donor.donorType !== 'INDIVIDUAL' && donor.organization?.trim()) return donor.organization.trim();
  return donor.name.trim();
}

export function donationGiftDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : schoolDateKey(date);
}

function giftDescription(donation: DonationSourceRecord): string {
  const purpose = [donation.purpose, donation.designation].map(value => value?.trim()).filter(Boolean).join(' · ');
  if (donation.donationType === 'IN_KIND') return purpose ? `Gift in kind · ${purpose}` : 'Gift in kind';
  return purpose || 'General support';
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildDonationGifts(donations: DonationSourceRecord[], inKindDescription?: string): DonationCertificateGift[] {
  return [...donations]
    .sort((a, b) => donationGiftDate(a.donationDate).localeCompare(donationGiftDate(b.donationDate)) || a.donationNumber.localeCompare(b.donationNumber))
    .map(donation => {
      const inKind = donation.donationType === 'IN_KIND';
      const custom = inKind && donations.length === 1 ? inKindDescription?.trim() : '';
      return {
        donationId: donation.id,
        donationNumber: donation.donationNumber,
        date: donationGiftDate(donation.donationDate),
        kind: inKind ? 'IN_KIND' : 'MONEY',
        amount: inKind ? null : roundMoney(donation.amount),
        currency: inKind ? null : (donation.currency || 'MYR').toUpperCase(),
        description: custom ? `Gift in kind · ${custom}` : giftDescription(donation),
      };
    });
}

export function totalDonationGifts(gifts: DonationCertificateGift[]): DonationCertificateTotal[] {
  const totals = new Map<string, number>();
  for (const gift of gifts) {
    if (gift.kind !== 'MONEY' || gift.amount == null || !gift.currency) continue;
    totals.set(gift.currency, roundMoney((totals.get(gift.currency) || 0) + gift.amount));
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => ({ currency, amount }));
}

export function buildDonationCertificatePayload(args: {
  type: DonationCertificateType;
  donor: DonationSourceDonor;
  donations: DonationSourceRecord[];
  year: number | null;
  school: DonationCertificatePayload['school'];
  input: Pick<DonationCertificateInput, 'recipientName' | 'message' | 'inKindDescription' | 'showAmounts' | 'signatoryTitle' | 'organizationSignatoryTitle'>;
  signatoryName: string;
  organizationSignatory: DonationCertificatePayload['organizationSignatory'];
}): DonationCertificatePayload {
  const gifts = buildDonationGifts(args.donations, args.input.inKindDescription);
  return {
    version: 1,
    organization: { name: DONATION_ORGANIZATION_NAME },
    school: args.school,
    donor: { name: args.input.recipientName.trim(), organization: args.donor.organization?.trim() || null },
    period: args.type === 'ANNUAL'
      ? { kind: 'ANNUAL', year: args.year ?? Number(schoolDateKey().slice(0, 4)) }
      : { kind: 'DONATION', date: gifts[0]?.date || '' },
    gifts,
    totals: totalDonationGifts(gifts),
    inKindCount: gifts.filter(gift => gift.kind === 'IN_KIND').length,
    showAmounts: args.input.showAmounts,
    message: args.input.message.trim(),
    signatory: { name: args.signatoryName, title: args.input.signatoryTitle.trim() },
    organizationSignatory: args.organizationSignatory,
    notice: DONATION_TAX_NOTICE,
  };
}

export function formatDonationMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-MY', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatDonationDate(key: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return 'Date unavailable';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export function formatDonationPeriod(period: DonationCertificatePayload['period']): string {
  return period.kind === 'ANNUAL' ? `January to December ${period.year}` : formatDonationDate(period.date);
}

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function cleanText(value: unknown, max: number, required: boolean, collapse = true): string | null {
  if (value == null || value === '') return required ? null : '';
  if (typeof value !== 'string' || CONTROL_CHARACTERS.test(value)) return null;
  const trimmed = collapse ? value.trim().replace(/\s+/g, ' ') : value.trim();
  if ((required && !trimmed) || trimmed.length > max) return null;
  return trimmed;
}

function cleanId(value: unknown): string | null {
  if (value == null || value === '') return '';
  return typeof value === 'string' && value.length <= 100 && !/[\s\u0000-\u001F\u007F]/.test(value) ? value : null;
}

export function validateDonationCertificateInput(value: unknown, now = new Date()):
  | { success: true; data: DonationCertificateInput }
  | { success: false; error: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { success: false, error: 'Certificate details are required.' };
  const body = value as Record<string, unknown>;
  if (!isDonationCertificateType(body.type)) return { success: false, error: 'Choose a certificate for one donation or for a year of giving.' };
  const donationId = cleanId(body.donationId);
  const donorId = cleanId(body.donorId);
  const signatoryUserId = cleanId(body.signatoryUserId);
  const organizationSignatoryUserId = cleanId(body.organizationSignatoryUserId);
  if (donationId === null || donorId === null || signatoryUserId === null || organizationSignatoryUserId === null) {
    return { success: false, error: 'The selected donation, donor or signatory is not valid.' };
  }
  let year: number | undefined;
  if (body.type === 'DONATION') {
    if (!donationId) return { success: false, error: 'Choose the donation this certificate is for.' };
  } else {
    if (!donorId) return { success: false, error: 'Choose the donor for the annual certificate.' };
    const currentYear = Number(schoolDateKey(now).slice(0, 4));
    if (typeof body.year !== 'number' || !Number.isInteger(body.year) || body.year < 2000 || body.year > currentYear) {
      return { success: false, error: `Choose a year between 2000 and ${currentYear}.` };
    }
    year = body.year;
  }
  const recipientName = cleanText(body.recipientName, 160, true);
  if (recipientName === null) return { success: false, error: 'Enter the name to print on the certificate, up to 160 characters.' };
  const message = cleanText(body.message, DONATION_MESSAGE_LIMIT, false, false);
  if (message === null) return { success: false, error: `The message must be ${DONATION_MESSAGE_LIMIT} characters or fewer.` };
  const inKindDescription = cleanText(body.inKindDescription, DONATION_DESCRIPTION_LIMIT, false);
  if (inKindDescription === null) return { success: false, error: `Describe the gift in ${DONATION_DESCRIPTION_LIMIT} characters or fewer.` };
  if (typeof body.showAmounts !== 'boolean') return { success: false, error: 'Choose whether to print amounts on the certificate.' };
  if (!signatoryUserId) return { success: false, error: 'Choose the MRLC staff account that will sign.' };
  const signatoryTitle = cleanText(body.signatoryTitle, 120, true);
  if (signatoryTitle === null) return { success: false, error: 'Enter the MRLC signatory’s position, up to 120 characters.' };
  const organizationSignatoryName = cleanText(body.organizationSignatoryName, 120, false);
  const organizationSignatoryTitle = cleanText(body.organizationSignatoryTitle, 120, false);
  if (organizationSignatoryName === null || organizationSignatoryTitle === null) return { success: false, error: 'The MRO signatory name and title must be 120 characters or fewer.' };
  if (organizationSignatoryUserId && organizationSignatoryUserId === signatoryUserId) return { success: false, error: 'Choose two different people to sign for MRLC and MRO.' };
  if (organizationSignatoryUserId && !organizationSignatoryTitle) return { success: false, error: 'Enter the MRO signatory’s position.' };
  const externalMro = !organizationSignatoryUserId && Boolean(organizationSignatoryName || organizationSignatoryTitle);
  if (externalMro && (!organizationSignatoryName || !organizationSignatoryTitle)) return { success: false, error: 'Enter both the MRO signatory’s name and position, or leave both blank.' };
  if (externalMro && (body.organizationSignatureConsent !== true || typeof body.organizationSignatureImage !== 'string' || !body.organizationSignatureImage)) {
    return { success: false, error: 'Upload the MRO signature and confirm you have permission to use it.' };
  }
  if (!externalMro && body.organizationSignatureImage) return { success: false, error: 'Only upload a signature for an MRO signatory without an account.' };
  if (typeof body.organizationSignatureImage === 'string' && body.organizationSignatureImage.length > 2_796_304) return { success: false, error: 'The signature image must be 2 MB or smaller.' };
  return {
    success: true,
    data: {
      type: body.type,
      ...(body.type === 'DONATION' ? { donationId } : { donorId, year }),
      recipientName,
      message,
      ...(inKindDescription ? { inKindDescription } : {}),
      showAmounts: body.showAmounts,
      signatoryUserId,
      signatoryTitle,
      ...(organizationSignatoryUserId ? { organizationSignatoryUserId, organizationSignatoryTitle } : {}),
      ...(externalMro ? {
        organizationSignatoryName, organizationSignatoryTitle,
        organizationSignatureImage: body.organizationSignatureImage as string, organizationSignatureConsent: true,
      } : {}),
    },
  };
}
