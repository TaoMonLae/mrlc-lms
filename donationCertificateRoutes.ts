import type { Express, Request, Response } from 'express';
import type { DonationCertificate, DonationCertificateSignature, PrismaClient } from '@prisma/client';
import crypto from 'node:crypto';
import type { JwtPayload, authMiddleware, createAuditLog, logger } from './server';
import {
  buildDonationCertificatePayload, DONATION_ANNUAL_GIFT_LIMIT, DONATION_CERTIFIABLE_STATUSES, DONATION_PROGRAM_NAME,
  DONATION_SCHOOL_NAME, DONATION_SIGNER_ROLES, donationCertificateLabel, donationCertificatesPath, isCertifiableDonationStatus,
  isDonationIssuerRole, isDonationSignerRole, validateDonationCertificateInput,
  type DonationCertificatePayload, type DonationCertificateType, type DonationSourceDonor, type DonationSourceRecord,
} from './shared/donationCertificates';
import { donationContentHash, donationSigningStatus } from './shared/donationCertificateSigning';
import { normalizeVolunteerSignature, VolunteerSigningError } from './shared/volunteerSigning';
import { schoolDateKey, schoolDayStart } from './shared/schoolTime';

export interface DonationCertificateRoutesContext {
  prisma: PrismaClient;
  authMiddleware: typeof authMiddleware;
  createAuditLog: typeof createAuditLog;
  logger: typeof logger;
  APP_URL: string;
}

type CertificateWithSignatures = DonationCertificate & { signatures?: DonationCertificateSignature[] };
const signatureInclude = { signatures: { orderBy: { signedAt: 'asc' as const } } };
const donationSelect = {
  id: true, donationNumber: true, amount: true, currency: true, donationType: true, status: true,
  purpose: true, designation: true, donationDate: true, donorId: true,
} as const;
const donorSelect = { id: true, name: true, organization: true, donorType: true } as const;

class CertificateError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

function activeKeyFor(type: DonationCertificateType, donationId: string | null, donorId: string, year: number | null): string {
  return type === 'DONATION' ? `DONATION:${donationId}` : `ANNUAL:${donorId}:${year}`;
}

export function registerDonationCertificateRoutes(app: Express, ctx: DonationCertificateRoutesContext) {
  const { prisma, authMiddleware, createAuditLog, logger, APP_URL } = ctx;
  const baseUrl = APP_URL.replace(/\/$/, '');

  const currentUser = (req: Request) => (req as any).user as JwtPayload | undefined;
  const requireIssuer = (req: Request, res: Response): JwtPayload | null => {
    const user = currentUser(req);
    if (!user || user.externalLearner || !isDonationIssuerRole(user.role)) {
      res.status(403).json({ error: 'Only administrators and accountants can issue donation certificates.' }); return null;
    }
    return user;
  };
  const requireStaff = (req: Request, res: Response): JwtPayload | null => {
    const user = currentUser(req);
    if (!user || user.externalLearner || !isDonationSignerRole(user.role)) {
      res.status(403).json({ error: 'An authorized school staff account is required.' }); return null;
    }
    return user;
  };
  const canRead = (user: JwtPayload, certificate: DonationCertificate) => isDonationIssuerRole(user.role)
    || certificate.signatoryUserId === user.userId || certificate.organizationSignatoryUserId === user.userId;

  const response = (certificate: CertificateWithSignatures) => ({
    ...certificate,
    signatures: certificate.signatures || [],
    signingStatus: donationSigningStatus(certificate),
    contentHash: donationContentHash(certificate),
    verifyUrl: `${baseUrl}/verify/donation/${encodeURIComponent(certificate.verifyToken)}`,
  });

  const audit = async (req: Request, user: JwtPayload, action: string, certificate: DonationCertificate) => {
    try {
      await createAuditLog(user.userId, user.email, action, 'DONATION_CERTIFICATE', certificate.id,
        `${donationCertificateLabel(certificate.type)} ${certificate.certificateNumber}: ${action.toLowerCase().replaceAll('_', ' ')}.`,
        req.ip, req.headers['user-agent'] || null, action === 'CANCEL' ? 'WARNING' : 'SUCCESS');
    } catch (error) {
      logger.error(`Unable to audit donation certificate ${certificate.id} (${action}):`, error);
    }
  };

  const handleError = (res: Response, error: unknown, action: string) => {
    if (error instanceof CertificateError || error instanceof VolunteerSigningError) { res.status(error.status).json({ error: error.message }); return; }
    const code = (error as { code?: string } | null)?.code;
    if (code === 'P2021' || code === 'P2022') { res.status(503).json({ error: 'Donation certificates are unavailable until the database migration is applied.' }); return; }
    if (code === 'P2002') { res.status(409).json({ error: 'An active certificate already exists for this gift. Cancel it before issuing a new one.' }); return; }
    if (code === 'P2034') { res.status(409).json({ error: 'This certificate changed during your request. Refresh and try again.' }); return; }
    logger.error(`Error ${action} donation certificate:`, error);
    res.status(500).json({ error: 'Unable to complete the donation certificate request.' });
  };

  const schoolDetails = async (): Promise<DonationCertificatePayload['school']> => {
    const profile = await prisma.schoolProfile.findFirst();
    return {
      name: DONATION_SCHOOL_NAME, program: DONATION_PROGRAM_NAME,
      logoUrl: profile?.logoUrl || null, address: profile?.address || null,
      contactEmail: profile?.contactEmail || null, contactPhone: profile?.contactPhone || null,
    };
  };

  const loadSource = async (type: DonationCertificateType, donationId: string | undefined, donorId: string | undefined, year: number | undefined) => {
    if (type === 'DONATION') {
      const donation = await prisma.donation.findUnique({ where: { id: donationId || '' }, select: { ...donationSelect, donor: { select: donorSelect } } });
      if (!donation) throw new CertificateError('Donation not found.', 404);
      if (!isCertifiableDonationStatus(donation.status)) throw new CertificateError('Only received or processed donations can receive a certificate.', 409);
      const { donor, ...record } = donation;
      return { donor: donor as DonationSourceDonor, donations: [record] as DonationSourceRecord[], year: null, activeKey: activeKeyFor('DONATION', donation.id, donor.id, null) };
    }
    const donor = await prisma.donor.findUnique({ where: { id: donorId || '' }, select: donorSelect });
    if (!donor) throw new CertificateError('Donor not found.', 404);
    const start = schoolDayStart(`${year}-01-01`);
    const end = schoolDayStart(`${(year as number) + 1}-01-01`);
    if (!start || !end) throw new CertificateError('Choose a valid year.');
    const donations = await prisma.donation.findMany({
      where: { donorId: donor.id, status: { in: [...DONATION_CERTIFIABLE_STATUSES] }, donationDate: { gte: start, lt: end } },
      select: donationSelect, orderBy: [{ donationDate: 'asc' }, { donationNumber: 'asc' }],
    });
    if (!donations.length) throw new CertificateError(`No received donations are recorded for ${donor.name} in ${year}.`, 409);
    if (donations.length > DONATION_ANNUAL_GIFT_LIMIT) throw new CertificateError(`An annual certificate can list up to ${DONATION_ANNUAL_GIFT_LIMIT} gifts. This donor has ${donations.length} in ${year}.`, 409);
    return { donor: donor as DonationSourceDonor, donations: donations as DonationSourceRecord[], year: year as number, activeKey: activeKeyFor('ANNUAL', null, donor.id, year as number) };
  };

  app.get('/api/donation-certificates/options', authMiddleware, async (req, res) => {
    if (!requireIssuer(req, res)) return;
    try {
      const staff = await prisma.user.findMany({
        where: { isActive: true, isExternalLearner: false, role: { in: [...DONATION_SIGNER_ROLES] } },
        select: { id: true, firstName: true, lastName: true, role: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      });
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ signatories: staff.map(person => ({ id: person.id, name: `${person.firstName} ${person.lastName}`.trim().replace(/\s+/g, ' '), role: person.role })) });
    } catch (error) { handleError(res, error, 'loading signing options for'); }
  });

  app.get('/api/donation-certificates/source', authMiddleware, async (req, res) => {
    if (!requireIssuer(req, res)) return;
    const type = req.query.type === 'ANNUAL' ? 'ANNUAL' : req.query.type === 'DONATION' ? 'DONATION' : null;
    if (!type) { res.status(400).json({ error: 'Choose a certificate type.' }); return; }
    const year = type === 'ANNUAL' ? Number(req.query.year) : undefined;
    const currentYear = Number(schoolDateKey().slice(0, 4));
    if (type === 'ANNUAL' && (!Number.isInteger(year) || (year as number) < 2000 || (year as number) > currentYear)) {
      res.status(400).json({ error: `Choose a year between 2000 and ${currentYear}.` }); return;
    }
    try {
      const source = await loadSource(type, typeof req.query.donationId === 'string' ? req.query.donationId : undefined,
        typeof req.query.donorId === 'string' ? req.query.donorId : undefined, year);
      const [active, school] = await Promise.all([
        prisma.donationCertificate.findUnique({ where: { activeKey: source.activeKey }, select: { id: true, certificateNumber: true } }),
        schoolDetails(),
      ]);
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ type, donor: source.donor, donations: source.donations, year: source.year, activeCertificate: active, school });
    } catch (error) { handleError(res, error, 'loading the source for'); }
  });

  app.post('/api/donation-certificates', authMiddleware, async (req, res) => {
    const user = requireIssuer(req, res); if (!user) return;
    const validated = validateDonationCertificateInput(req.body);
    if (validated.success === false) { res.status(400).json({ error: validated.error }); return; }
    const input = validated.data;
    try {
      const source = await loadSource(input.type, input.donationId, input.donorId, input.year);
      if (input.type === 'DONATION' && source.donations[0].donationType === 'IN_KIND' && !input.inKindDescription) {
        throw new CertificateError('Describe the items given so the certificate can name them.');
      }
      const existing = await prisma.donationCertificate.findUnique({ where: { activeKey: source.activeKey }, select: { certificateNumber: true } });
      if (existing) throw new CertificateError(`Certificate ${existing.certificateNumber} is already active for this gift. Cancel it before issuing a new one.`, 409);
      const ids = [input.signatoryUserId, input.organizationSignatoryUserId].filter((id): id is string => Boolean(id));
      const [school, staff, issuer] = await Promise.all([
        schoolDetails(),
        prisma.user.findMany({ where: { id: { in: ids }, isActive: true, isExternalLearner: false, role: { in: [...DONATION_SIGNER_ROLES] } }, select: { id: true, firstName: true, lastName: true, role: true } }),
        prisma.user.findUnique({ where: { id: user.userId }, select: { firstName: true, lastName: true } }),
      ]);
      const nameOf = (id: string) => {
        const person = staff.find(candidate => candidate.id === id);
        if (!person) throw new CertificateError('A selected signatory is no longer an active staff account. Choose another person.');
        const name = `${person.firstName} ${person.lastName}`.trim().replace(/\s+/g, ' ');
        if (!name || name.length > 120) throw new CertificateError('The selected account needs a full name of 120 characters or fewer before it can sign.');
        return name;
      };
      const organizationSignatory: DonationCertificatePayload['organizationSignatory'] = input.organizationSignatoryUserId
        ? { name: nameOf(input.organizationSignatoryUserId), title: input.organizationSignatoryTitle! }
        : input.organizationSignatureImage
          ? { name: input.organizationSignatoryName!, title: input.organizationSignatoryTitle!, uploadedSignature: {
            imageDataUrl: await normalizeVolunteerSignature(input.organizationSignatureImage), uploadedAt: new Date().toISOString(), uploadedById: user.userId,
          } }
          : null;
      const payload = buildDonationCertificatePayload({
        type: input.type, donor: source.donor, donations: source.donations, year: source.year, school,
        input, signatoryName: nameOf(input.signatoryUserId), organizationSignatory,
      });
      const issuedAt = new Date();
      const prefix = input.type === 'ANNUAL' ? `MRLC-ADC-${source.year}` : `MRLC-DC-${schoolDateKey(issuedAt).replaceAll('-', '')}`;
      const certificate = await prisma.donationCertificate.create({
        data: {
          certificateNumber: `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          verifyToken: crypto.randomBytes(24).toString('hex'),
          type: input.type, activeKey: source.activeKey,
          donorId: source.donor.id, donationId: input.type === 'DONATION' ? source.donations[0].id : null,
          year: source.year, recipientName: input.recipientName,
          payload: JSON.parse(JSON.stringify(payload)),
          issuedById: user.userId,
          issuedByName: `${issuer?.firstName ?? ''} ${issuer?.lastName ?? ''}`.trim().replace(/\s+/g, ' ') || user.email,
          issueDate: issuedAt, signatoryUserId: input.signatoryUserId,
          organizationSignatoryUserId: input.organizationSignatoryUserId || null,
        },
        include: signatureInclude,
      });
      await audit(req, user, 'GENERATE', certificate);
      const signers = staff.filter(person => person.id !== user.userId);
      if (signers.length) {
        try {
          await prisma.notification.createMany({
            data: signers.map(person => ({
              userId: person.id, type: 'DONATION_CERTIFICATE_SIGNATURE', title: 'Certificate to sign',
              message: `${certificate.recipientName}: ${donationCertificateLabel(certificate.type).toLowerCase()} ${certificate.certificateNumber} is waiting for your signature.`,
              href: donationCertificatesPath(person.role), sourceId: `donation-certificate:${certificate.id}:${person.id}`,
            })),
            skipDuplicates: true,
          });
        } catch (error) { logger.error(`Unable to notify signatories of certificate ${certificate.id}:`, error); }
      }
      res.status(201).json(response(certificate));
    } catch (error) { handleError(res, error, 'issuing'); }
  });

  app.get('/api/donation-certificates', authMiddleware, async (req, res) => {
    const user = requireStaff(req, res); if (!user) return;
    const donorId = typeof req.query.donorId === 'string' ? req.query.donorId : undefined;
    const donationId = typeof req.query.donationId === 'string' ? req.query.donationId : undefined;
    try {
      const certificates = await prisma.donationCertificate.findMany({
        where: {
          ...(donorId ? { donorId } : {}),
          ...(donationId ? { donationId } : {}),
          ...(isDonationIssuerRole(user.role) ? {} : { OR: [{ signatoryUserId: user.userId }, { organizationSignatoryUserId: user.userId }] }),
        },
        include: signatureInclude, orderBy: { createdAt: 'desc' }, take: 500,
      });
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(certificates.map(response));
    } catch (error) { handleError(res, error, 'listing'); }
  });

  app.get('/api/donation-certificates/:id', authMiddleware, async (req, res) => {
    const user = requireStaff(req, res); if (!user) return;
    try {
      const certificate = await prisma.donationCertificate.findUnique({ where: { id: req.params.id }, include: signatureInclude });
      if (!certificate) { res.status(404).json({ error: 'Certificate not found.' }); return; }
      if (!canRead(user, certificate)) { res.status(403).json({ error: 'You are not an assigned signatory for this certificate.' }); return; }
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(response(certificate));
    } catch (error) { handleError(res, error, 'reading'); }
  });

  app.post('/api/donation-certificates/:id/sign', authMiddleware, async (req, res) => {
    const user = requireStaff(req, res); if (!user) return;
    const { slot, consent, contentHash } = req.body || {};
    if (slot !== 'SCHOOL' && slot !== 'ORGANIZATION') { res.status(400).json({ error: 'Choose the signatory position to sign.' }); return; }
    if (consent !== true) { res.status(400).json({ error: 'Confirm that you have reviewed this certificate and authorize your signature.' }); return; }
    if (typeof contentHash !== 'string' || !/^[a-f0-9]{64}$/.test(contentHash)) { res.status(400).json({ error: 'Open and review the current certificate before signing.' }); return; }
    try {
      const imageDataUrl = await normalizeVolunteerSignature(req.body?.imageDataUrl);
      const certificate = await prisma.$transaction(async tx => {
        const existing = await tx.donationCertificate.findUnique({ where: { id: req.params.id }, include: signatureInclude });
        if (!existing) throw new CertificateError('Certificate not found.', 404);
        const assignedId = slot === 'SCHOOL' ? existing.signatoryUserId : existing.organizationSignatoryUserId;
        if (assignedId !== user.userId) throw new CertificateError('Only the account assigned to this position can sign.', 403);
        if (existing.status !== 'ACTIVE') throw new CertificateError('This certificate is no longer active and cannot be signed.', 409);
        const payload = existing.payload as unknown as DonationCertificatePayload;
        const signer = slot === 'SCHOOL' ? payload.signatory : payload.organizationSignatory;
        if (!signer) throw new CertificateError('This certificate has no MRO signatory.', 409);
        if (existing.signatures.some(signature => signature.slot === slot)) throw new CertificateError('This position has already been signed.', 409);
        if (donationContentHash(existing) !== contentHash) throw new CertificateError('The certificate changed after you reviewed it. Refresh and review it again.', 409);
        const account = await tx.user.findUnique({ where: { id: user.userId }, select: { isActive: true, isExternalLearner: true, role: true } });
        if (!account?.isActive || account.isExternalLearner || !isDonationSignerRole(account.role)) throw new CertificateError('Your account is no longer authorized to sign certificates.', 403);
        const locked = await tx.donationCertificate.updateMany({
          where: { id: existing.id, status: 'ACTIVE', updatedAt: existing.updatedAt }, data: { updatedAt: new Date() },
        });
        if (!locked.count) throw new CertificateError('This certificate changed while you were signing. Refresh and try again.', 409);
        await tx.donationCertificateSignature.create({ data: {
          certificateId: existing.id, slot, signerUserId: user.userId,
          signerName: signer.name, signerTitle: signer.title, imageDataUrl, contentHash,
        } });
        return tx.donationCertificate.findUniqueOrThrow({ where: { id: existing.id }, include: signatureInclude });
      }, { isolationLevel: 'Serializable' });
      await audit(req, user, `SIGN_${slot}`, certificate);
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(response(certificate));
    } catch (error) { handleError(res, error, 'signing'); }
  });

  app.post('/api/donation-certificates/:id/cancel', authMiddleware, async (req, res) => {
    const user = requireIssuer(req, res); if (!user) return;
    const reason = req.body?.reason;
    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 500 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(reason)) {
      res.status(400).json({ error: 'Enter a cancellation reason of 500 characters or fewer.' }); return;
    }
    try {
      const changed = await prisma.donationCertificate.updateMany({
        where: { id: req.params.id, status: 'ACTIVE' }, data: { status: 'CANCELLED', cancelledReason: reason.trim(), activeKey: null },
      });
      if (!changed.count) {
        const exists = await prisma.donationCertificate.findUnique({ where: { id: req.params.id }, select: { id: true } });
        res.status(exists ? 409 : 404).json({ error: exists ? 'This certificate is no longer active.' : 'Certificate not found.' }); return;
      }
      const certificate = await prisma.donationCertificate.findUniqueOrThrow({ where: { id: req.params.id }, include: signatureInclude });
      await audit(req, user, 'CANCEL', certificate);
      res.json(response(certificate));
    } catch (error) { handleError(res, error, 'cancelling'); }
  });

  app.get('/api/verify/donation/:token', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (!/^[a-f0-9]{48}$/.test(req.params.token)) { res.status(404).json({ valid: false, error: 'Certificate not found.' }); return; }
    try {
      const certificate = await prisma.donationCertificate.findUnique({ where: { verifyToken: req.params.token }, include: signatureInclude });
      if (!certificate) { res.status(404).json({ valid: false, error: 'Certificate not found.' }); return; }
      const payload = certificate.payload as unknown as DonationCertificatePayload;
      const giftIds = payload.gifts.map(gift => gift.donationId);
      const current = await prisma.donation.findMany({ where: { id: { in: giftIds } }, select: { id: true, status: true } });
      const giftWithdrawn = giftIds.some(id => !isCertifiableDonationStatus(current.find(donation => donation.id === id)?.status));
      const signingStatus = donationSigningStatus(certificate);
      res.json({
        valid: certificate.status === 'ACTIVE' && signingStatus === 'SIGNED' && !giftWithdrawn,
        status: certificate.status, signingStatus, giftWithdrawn,
        certificateNumber: certificate.certificateNumber, certificateType: donationCertificateLabel(certificate.type),
        recipientName: certificate.recipientName, period: payload.period, giftCount: payload.gifts.length,
        issueDate: certificate.issueDate, organization: { name: payload.organization.name },
        school: payload.school, notice: payload.notice,
        signatures: certificate.signatures.map(signature => ({ slot: signature.slot, signerName: signature.signerName, signerTitle: signature.signerTitle, signedAt: signature.signedAt })),
        ...(payload.organizationSignatory?.uploadedSignature ? { uploadedOrganizationSignature: {
          name: payload.organizationSignatory.name, title: payload.organizationSignatory.title,
          uploadedAt: payload.organizationSignatory.uploadedSignature.uploadedAt,
        } } : {}),
      });
    } catch (error) { handleError(res, error, 'verifying'); }
  });
}
