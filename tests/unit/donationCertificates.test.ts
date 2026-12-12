import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDonationCertificatePayload, buildDonationGifts, defaultRecipientName, DONATION_TAX_NOTICE, donationCertificatesPath,
  isDonationIssuerRole, isDonationSignerRole,
  totalDonationGifts, validateDonationCertificateInput, type DonationSourceRecord,
} from '../../shared/donationCertificates';
import { donationContentHash, donationSigningStatus } from '../../shared/donationCertificateSigning';

const donation = (overrides: Partial<DonationSourceRecord> = {}): DonationSourceRecord => ({
  id: 'd1', donationNumber: 'DON-2026-0001', amount: 250.5, currency: 'myr', donationType: 'ONE_TIME',
  status: 'RECEIVED', purpose: 'Scholarship', designation: null, donationDate: '2026-03-02T17:30:00.000Z', ...overrides,
});
const school = { name: 'Mon Refugee Learning Centre', program: 'GED Program', logoUrl: null, address: null, contactEmail: null, contactPhone: null };
const validBody = {
  type: 'DONATION', donationId: 'd1', recipientName: '  Daw   Mi Mi  ', message: 'Thank you', showAmounts: true,
  signatoryUserId: 'u1', signatoryTitle: 'Director',
};

test('gift dates use the school day, not the server time zone', () => {
  const [gift] = buildDonationGifts([donation()]);
  assert.equal(gift.date, '2026-03-03');
  assert.equal(gift.currency, 'MYR');
  assert.equal(gift.description, 'Scholarship');
});

test('in-kind gifts never carry an amount and use the typed description', () => {
  const [gift] = buildDonationGifts([donation({ donationType: 'IN_KIND', amount: 900 })], '20 bags of rice');
  assert.equal(gift.kind, 'IN_KIND');
  assert.equal(gift.amount, null);
  assert.equal(gift.description, 'Gift in kind · 20 bags of rice');
});

test('annual totals are kept per currency and exclude in-kind gifts', () => {
  const gifts = buildDonationGifts([
    donation({ id: 'a', amount: 100.1 }), donation({ id: 'b', amount: 0.2, donationNumber: 'DON-2026-0002' }),
    donation({ id: 'c', currency: 'USD', amount: 50, donationNumber: 'DON-2026-0003' }),
    donation({ id: 'd', donationType: 'IN_KIND', amount: 999, donationNumber: 'DON-2026-0004' }),
  ]);
  assert.deepEqual(totalDonationGifts(gifts), [{ currency: 'MYR', amount: 100.3 }, { currency: 'USD', amount: 50 }]);
});

test('every payload carries the not-a-tax-receipt notice', () => {
  const payload = buildDonationCertificatePayload({
    type: 'ANNUAL', donor: { id: 'p', name: 'Lim', organization: null, donorType: 'INDIVIDUAL' },
    donations: [donation()], year: 2026, school,
    input: { recipientName: 'Lim Family', message: '', showAmounts: false, signatoryTitle: 'Director' },
    signatoryName: 'Tao', organizationSignatory: null,
  });
  assert.equal(payload.notice, DONATION_TAX_NOTICE);
  assert.deepEqual(payload.period, { kind: 'ANNUAL', year: 2026 });
  assert.equal(payload.showAmounts, false);
});

test('organisation donors default to their organisation name', () => {
  assert.equal(defaultRecipientName({ name: 'Contact Person', organization: 'Acme Sdn Bhd', donorType: 'ORGANIZATION' }), 'Acme Sdn Bhd');
  assert.equal(defaultRecipientName({ name: 'Nai Aung', organization: 'Acme', donorType: 'INDIVIDUAL' }), 'Nai Aung');
});

test('input validation normalises text and rejects incomplete requests', () => {
  const ok = validateDonationCertificateInput(validBody);
  assert.equal(ok.success, true);
  if (ok.success) assert.equal(ok.data.recipientName, 'Daw Mi Mi');
  assert.equal(validateDonationCertificateInput({ ...validBody, donationId: '' }).success, false);
  assert.equal(validateDonationCertificateInput({ ...validBody, showAmounts: 'yes' }).success, false);
  assert.equal(validateDonationCertificateInput({ ...validBody, recipientName: 'a\u0007b' }).success, false);
  assert.equal(validateDonationCertificateInput({ ...validBody, organizationSignatoryUserId: 'u1', organizationSignatoryTitle: 'Secretary' }).success, false);
  assert.equal(validateDonationCertificateInput({ ...validBody, organizationSignatoryName: 'U Min', organizationSignatoryTitle: 'Secretary' }).success, false);
});

test('annual certificates cannot be issued for a future year', () => {
  const now = new Date('2026-12-08T00:00:00Z');
  const annual = { ...validBody, type: 'ANNUAL', donationId: undefined, donorId: 'p1' };
  assert.equal(validateDonationCertificateInput({ ...annual, year: 2026 }, now).success, true);
  assert.equal(validateDonationCertificateInput({ ...annual, year: 2027 }, now).success, false);
});

test('a signature only counts while the signed content is unchanged', () => {
  const payload = buildDonationCertificatePayload({
    type: 'DONATION', donor: { id: 'p', name: 'Lim', organization: null, donorType: 'INDIVIDUAL' },
    donations: [donation()], year: null, school,
    input: { recipientName: 'Lim', message: '', showAmounts: true, signatoryTitle: 'Director' },
    signatoryName: 'Tao', organizationSignatory: null,
  });
  const certificate = {
    id: 'c1', certificateNumber: 'MRLC-DC-1', type: 'DONATION', donorId: 'p', donationId: 'd1', year: null,
    recipientName: 'Lim', issueDate: '2026-12-08T00:00:00.000Z', payload, signatoryUserId: 'u1', organizationSignatoryUserId: null,
  };
  const hash = donationContentHash(certificate);
  assert.equal(donationSigningStatus({ ...certificate, signatures: [] }), 'PENDING');
  assert.equal(donationSigningStatus({ ...certificate, signatures: [{ slot: 'SCHOOL', signerUserId: 'u1', contentHash: hash }] }), 'SIGNED');
  assert.equal(donationSigningStatus({ ...certificate, recipientName: 'Someone else', signatures: [{ slot: 'SCHOOL', signerUserId: 'u1', contentHash: hash }] }), 'PENDING');
  assert.equal(donationSigningStatus({ ...certificate, signatures: [{ slot: 'SCHOOL', signerUserId: 'u2', contentHash: hash }] }), 'PENDING');
});

test('teachers and other staff can sign but only admins and accountants can issue', () => {
  for (const role of ['ADMIN', 'ACCOUNTANT', 'STAFF', 'TEACHER', 'LIBRARIAN', 'CASE_WORKER']) assert.equal(isDonationSignerRole(role), true, role);
  for (const role of ['STUDENT', 'GUARDIAN', undefined]) assert.equal(isDonationSignerRole(role), false, String(role));
  assert.equal(isDonationIssuerRole('TEACHER'), false);
  assert.equal(isDonationIssuerRole('STAFF'), false);
  assert.equal(donationCertificatesPath('ACCOUNTANT'), '/donations/certificates');
  assert.equal(donationCertificatesPath('STAFF'), '/donations/certificates');
  assert.equal(donationCertificatesPath('TEACHER'), '/documents/donation-certificates');
});
