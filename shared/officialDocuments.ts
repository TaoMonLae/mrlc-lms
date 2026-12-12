import { isMonthKey, shiftMonth } from './participation';
import { schoolDateKey } from './schoolTime';
import { inferStudentCardExpiry } from './studentCardValidity';

export const OFFICIAL_DOCUMENT_TYPE_LABELS = {
  REPORT_CARD: 'Term Report Card',
  TRANSCRIPT: 'Academic Transcript',
  ENROLLMENT_CONFIRMATION: 'Enrollment Confirmation',
  COMPLETION_CERTIFICATE: 'Completion Certificate',
  PROGRESS_REPORT: 'Student Progress Report',
  STUDENT_ID_CARD: 'Student ID Card',
} as const;

export type OfficialDocumentType = keyof typeof OFFICIAL_DOCUMENT_TYPE_LABELS;

export type OfficialDocumentLinkTarget = {
  id: string;
  type: string;
};

export function officialDocumentLabel(type: string): string {
  return Object.hasOwn(OFFICIAL_DOCUMENT_TYPE_LABELS, type)
    ? OFFICIAL_DOCUMENT_TYPE_LABELS[type as OfficialDocumentType]
    : type.replaceAll('_', ' ');
}

export function officialDocumentParticipationWindow(from: unknown, to: unknown, now = new Date()) {
  const current = schoolDateKey(now).slice(0, 7);
  const end = to ?? current;
  if (!isMonthKey(end) || end > current) return null;
  const start = from ?? shiftMonth(end, -2);
  if (!isMonthKey(start) || start > end || start < shiftMonth(end, -23)) return null;
  return { from: start, to: end };
}

export function officialDocumentExpiryDate(doc: {
  type: string;
  issueDate: Date;
  expiryDate: Date | null;
  term: string | null;
  payload?: unknown;
}): Date | null {
  if (doc.type !== 'STUDENT_ID_CARD') return null;
  if (doc.expiryDate) return doc.expiryDate;
  const payload = doc.payload as { validity?: { expiryDate?: string }; student?: { academicYear?: string } } | null;
  const saved = payload?.validity?.expiryDate;
  if (saved && Number.isFinite(Date.parse(saved))) return new Date(saved);
  return inferStudentCardExpiry(payload?.student?.academicYear || doc.term, doc.issueDate);
}

export function officialDocumentViewPath(document: OfficialDocumentLinkTarget): string {
  const suffix = document.type === 'STUDENT_ID_CARD' ? 'id-card' : 'print';
  return `/documents/${encodeURIComponent(document.id)}/${suffix}`;
}

export function officialDocumentBackPath(role?: string | null): string {
  return role === 'STUDENT' ? '/student/profile' : '/documents';
}
