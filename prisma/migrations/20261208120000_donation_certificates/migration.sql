CREATE TYPE "DonationCertificateType" AS ENUM ('DONATION', 'ANNUAL');

CREATE TABLE "DonationCertificate" (
    "id" TEXT NOT NULL,
    "certificateNumber" TEXT NOT NULL,
    "verifyToken" TEXT NOT NULL,
    "type" "DonationCertificateType" NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'ACTIVE',
    "activeKey" TEXT,
    "donorId" TEXT NOT NULL,
    "donationId" TEXT,
    "year" INTEGER,
    "recipientName" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "issuedById" TEXT NOT NULL,
    "issuedByName" TEXT NOT NULL,
    "issueDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledReason" TEXT,
    "signatoryUserId" TEXT NOT NULL,
    "organizationSignatoryUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DonationCertificate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DonationCertificateSignature" (
    "id" TEXT NOT NULL,
    "certificateId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "signerUserId" TEXT NOT NULL,
    "signerName" TEXT NOT NULL,
    "signerTitle" TEXT NOT NULL,
    "imageDataUrl" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DonationCertificateSignature_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DonationCertificate_certificateNumber_key" ON "DonationCertificate"("certificateNumber");
CREATE UNIQUE INDEX "DonationCertificate_verifyToken_key" ON "DonationCertificate"("verifyToken");
CREATE UNIQUE INDEX "DonationCertificate_activeKey_key" ON "DonationCertificate"("activeKey");
CREATE INDEX "DonationCertificate_donorId_idx" ON "DonationCertificate"("donorId");
CREATE INDEX "DonationCertificate_donationId_idx" ON "DonationCertificate"("donationId");
CREATE INDEX "DonationCertificate_status_createdAt_idx" ON "DonationCertificate"("status", "createdAt");
CREATE INDEX "DonationCertificate_signatoryUserId_idx" ON "DonationCertificate"("signatoryUserId");
CREATE INDEX "DonationCertificate_organizationSignatoryUserId_idx" ON "DonationCertificate"("organizationSignatoryUserId");
CREATE UNIQUE INDEX "DonationCertificateSignature_certificateId_slot_key" ON "DonationCertificateSignature"("certificateId", "slot");
CREATE INDEX "DonationCertificateSignature_signerUserId_idx" ON "DonationCertificateSignature"("signerUserId");

ALTER TABLE "DonationCertificate" ADD CONSTRAINT "DonationCertificate_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "Donor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DonationCertificate" ADD CONSTRAINT "DonationCertificate_donationId_fkey" FOREIGN KEY ("donationId") REFERENCES "Donation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DonationCertificateSignature" ADD CONSTRAINT "DonationCertificateSignature_certificateId_fkey" FOREIGN KEY ("certificateId") REFERENCES "DonationCertificate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
