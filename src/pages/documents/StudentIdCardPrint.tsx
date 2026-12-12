import React from 'react';
import { Download, Loader2, Printer } from 'lucide-react';
import { DocumentPreview, DocumentBackLink, type DocumentPreviewData } from './DocumentPreview';
import { documentStatus } from './documentLabels';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { apiSend, downloadAuthenticatedFile } from '../../lib/api';
import { inferStudentCardExpiry } from '@/shared/studentCardValidity';
import {
  StudentIdentityCardFace,
  type StudentIdentityCardData,
} from '../../components/students/StudentIdentityCardFace';

const CARD_WIDTH_MM = 53.98;
const CARD_HEIGHT_MM = 85.6;

export default function StudentIdCardPrint() {
  return <DocumentPreview card>{(preview) => <Card {...preview} />}</DocumentPreview>;
}

function Card({ doc, branding, qr, verifyUrl }: DocumentPreviewData) {
  const [downloading, setDownloading] = React.useState(false);
  const school = doc.payload?.school || {};
  const student = doc.payload?.student || {};
  const expiryDate =
    doc.expiryDate ||
    doc.payload?.validity?.expiryDate ||
    inferStudentCardExpiry(student.academicYear || doc.term, new Date(doc.issueDate)).toISOString();
  const data: StudentIdentityCardData = {
    studentName: doc.studentName,
    studentCode: doc.studentCode,
    documentNumber: doc.documentNumber,
    className: doc.className,
    academicYear: student.academicYear || doc.term,
    identityNumber: student.identityNumber,
    issueDate: doc.issueDate,
    expiryDate,
    schoolName: school.name || branding.name || 'School',
    schoolPhone: school.contactPhone || branding.contactPhone,
    logoUrl: school.logoUrl || branding.logoUrl,
    photoUrl: student.photoUrl,
    status: documentStatus({ ...doc, expiryDate }),
    verifyUrl,
  };
  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadAuthenticatedFile(
        `/api/documents/${doc.id}/student-card.pdf`,
        `Student-Card-${doc.studentCode}.pdf`,
      );
    } catch (error: any) {
      toast.error(error.message || 'Could not download card PDF');
    } finally {
      setDownloading(false);
    }
  };
  return (
    <div className="student-card-preview min-h-screen bg-muted py-8 print:bg-white print:py-0 print:min-h-0">
      <style>{`@page studentCard { size: ${CARD_WIDTH_MM}mm ${CARD_HEIGHT_MM}mm; margin: 0; }
      html:has(.student-card-preview) { page: studentCard; } .id-card-face { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      @media print { html, body { background: white !important; } .id-card-face { break-inside: avoid; box-shadow: none !important; border: none !important; } .id-card-face + .id-card-face { break-before: page; } }`}</style>
      <div className="mx-auto mb-6 flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <DocumentBackLink />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleDownload} disabled={downloading}>
            {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}Download
            PDF
          </Button>
          <Button
            onClick={() => {
              apiSend(`/api/documents/${doc.id}/download`, 'POST').catch(() => {});
              window.print();
            }}
          >
            <Printer className="size-4" />
            Print card
          </Button>
        </div>
      </div>
      <p className="mx-auto mb-4 max-w-xl px-4 text-center text-xs text-muted-foreground print:hidden">
        Portrait CR80 · {CARD_WIDTH_MM} × {CARD_HEIGHT_MM} mm. Print front and back at 100% scale.
      </p>
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-8 px-4 print:block print:gap-0 print:px-0">
        {(['front', 'back'] as const).map((side) => (
          <div
            key={side}
            className="id-card-face print:m-0 overflow-hidden rounded-md border border-slate-200 print:rounded-none"
            style={{ width: `${CARD_WIDTH_MM}mm`, height: `${CARD_HEIGHT_MM}mm` }}
          >
            <StudentIdentityCardFace data={data} side={side} qr={qr} />
          </div>
        ))}
      </div>
    </div>
  );
}
