import { useEffect } from 'react';
import { Printer, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { apiSend } from '../../lib/api';
import { DocumentPreview, DocumentBackLink, type DocumentPreviewData } from './DocumentPreview';
import { formatDocumentDate as fmtDate } from './documentLabels';
import './documentPrint.css';
import { CRITERION_LABELS, PARTICIPATION_CRITERIA, monthLabel } from '../../../shared/participation';
import { formatScore, totalLabel } from '../../components/participation/ParticipationSummary';

const TYPE_TITLES: Record<string, string> = {
  REPORT_CARD: 'Term Report Card',
  TRANSCRIPT: 'Academic Transcript',
  ENROLLMENT_CONFIRMATION: 'Enrollment Confirmation',
  COMPLETION_CERTIFICATE: 'Certificate of Completion',
  PROGRESS_REPORT: 'Student Progress Report',
};
const SUBJECT_LABELS: Record<string, string> = {
  RLA: 'RLA',
  MATH: 'Math',
  SCIENCE: 'Science',
  SOCIAL_STUDIES: 'Social Studies',
};
const STATUS_LABELS: Record<string, string> = {
  NOT_READY: 'Not Ready',
  DEVELOPING: 'Developing',
  NEAR_READY: 'Near Ready',
  READY: 'Ready',
  TEST_SCHEDULED: 'Test Scheduled',
  PASSED: 'Passed',
};
const READY_TONE: Record<string, string> = {
  READY: 'text-emerald-700',
  PASSED: 'text-emerald-700',
  TEST_SCHEDULED: 'text-sky-700',
  NEAR_READY: 'text-amber-700',
};

const titleCase = (v?: string | null) => (v ? v.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : v);
// Subject names come straight from the gradebook ("GED_RLA", "GED-Science");
// show them with plain spaces on an official document.
const subjectName = (v?: string | null) =>
  (v || '').replace(/_/g, ' ').replace(/^GED-/i, 'GED ').replace(/\s+/g, ' ').trim();
// Older documents stored the issuer's login email; never print that as a name.
const signerName = (v?: string | null) => (v && !v.includes('@') ? v : null);
// "Aung Aung Naing - Term Report Card - Final 2026": used as the page title so
// the browser's Save as PDF suggests a file name that identifies the student.
const downloadName = (doc: DocumentPreviewData['doc']) =>
  [doc.studentName || doc.payload?.student?.name, TYPE_TITLES[doc.type] || 'Document', doc.term]
    .filter(Boolean)
    .join(' - ')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

export default function DocumentPrint() {
  return <DocumentPreview>{(preview) => <Sheet {...preview} />}</DocumentPreview>;
}

function Sheet({ doc, branding, qr, verifyUrl }: DocumentPreviewData) {
  // Keep the student/term file name for the whole visit so Ctrl/Cmd+P gets it too.
  useEffect(() => {
    if (!doc) return;
    const previous = document.title;
    document.title = downloadName(doc);
    return () => {
      document.title = previous;
    };
  }, [doc]);

  const print = () => {
    document.title = downloadName(doc);
    apiSend(`/api/documents/${doc.id}/download`, 'POST').catch(() => {});
    window.print();
  };

  const p = doc.payload || {};
  const school = p.school || { name: branding.name };
  const student = p.student || {};
  const logoUrl = school.logoUrl || branding.logoUrl;
  const cancelled = doc.status !== 'ACTIVE';
  const title = TYPE_TITLES[doc.type] || 'Official Document';
  const issuer = signerName(doc.issuedByName);
  const showLevel = student.level && student.level !== student.className;
  const subjects: any[] = p.subjects || [];
  const graded = subjects.filter((s) => s.average != null);
  const ungraded = subjects.filter((s) => s.average == null).map((s) => subjectName(s.name));
  const comments: any[] = (p.comments || []).filter((c: any) => c?.comment).slice(0, 4);

  return (
    <div className="min-h-screen bg-muted px-2 py-4 print:bg-white print:p-0 print:min-h-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 print:hidden">
        <DocumentBackLink />
        <Button onClick={print}>
          <Printer /> Print / PDF
        </Button>
      </div>

      {/* The A4 sheet */}
      <article
        className="official-doc relative mx-auto bg-white text-slate-900 wrap-anywhere flex flex-col"
        id="doc-sheet"
      >
        {cancelled && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="text-2xl font-bold uppercase tracking-widest text-red-800/30 rotate-[-30deg]">
              {doc.status}
            </span>
          </div>
        )}

        {/* Letterhead */}
        <header className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center print:flex-row print:items-center border-b-2 border-slate-800 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            {logoUrl ? (
              <img src={logoUrl} alt="" className="h-14 w-14 shrink-0 object-contain" />
            ) : (
              <div className="h-14 w-14 shrink-0 rounded-lg bg-slate-800 text-white flex items-center justify-center font-bold text-xl">
                {(school.name || 'S')[0]}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-lg leading-tight font-extrabold uppercase tracking-tight text-slate-900">
                {school.name}
              </h1>
              {school.address && <p className="text-xs text-slate-600 mt-0.5">{school.address}</p>}
              <p className="text-xs text-slate-600">
                {[school.contactEmail, school.contactPhone].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <dl className="w-full text-xs leading-5 text-slate-600 sm:w-56 sm:text-right print:w-56 print:text-right">
            <div>
              <dt className="inline">Document No. </dt>
              <dd className="inline font-mono text-xs font-semibold text-slate-900 break-all">
                {doc.documentNumber}
              </dd>
            </div>
            <div>
              <dt className="inline">Issued </dt>
              <dd className="inline font-semibold text-slate-900">{fmtDate(doc.issueDate)}</dd>
            </div>
          </dl>
        </header>

        {/* Title */}
        <div className="text-center mt-5 mb-4">
          <h2 className="text-xl font-bold uppercase tracking-[0.18em] text-slate-900">{title}</h2>
        </div>

        {/* Student block */}
        <div className="grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-x-4 gap-y-2.5 text-sm rounded-md border border-slate-200 px-4 py-3">
          <Field label="Student Name" value={student.name} />
          <Field label="Student ID" value={student.code} />
          <Field label="Class" value={student.className} />
          {showLevel && <Field label="Level" value={student.level} />}
          <Field label="Academic Year" value={student.academicYear} />
          {doc.term && <Field label="Term" value={doc.term} />}
          <Field label="Enrollment Status" value={titleCase(student.status)} />
        </div>

        {/* Body by type */}
        {doc.type === 'ENROLLMENT_CONFIRMATION' && (
          <p className="mt-6 text-sm leading-7 text-slate-700">
            This document confirms that <strong>{student.name}</strong> (Student ID <strong>{student.code}</strong>
            ) is officially enrolled at <strong>{school.name}</strong>
            {student.className ? (
              <>
                {' '}
                in <strong>{student.className}</strong>
              </>
            ) : null}
            {student.academicYear ? (
              <>
                {' '}
                for the academic year <strong>{student.academicYear}</strong>
              </>
            ) : null}
            . Enrollment date: <strong>{fmtDate(student.enrollmentDate)}</strong>. Current status:{' '}
            <strong>{titleCase(student.status)}</strong>.
          </p>
        )}

        {doc.type === 'COMPLETION_CERTIFICATE' && (
          <div className="mt-6 text-center space-y-4 py-2">
            <p className="text-sm text-slate-600">This is to certify that</p>
            <p className="text-2xl font-bold text-slate-900">{student.name}</p>
            <p className="text-sm leading-7 text-slate-700 max-w-xl mx-auto">
              has successfully completed the GED preparation program at <strong>{school.name}</strong>
              {p.termAverage != null ? (
                <>
                  {' '}
                  with an overall average of{' '}
                  <strong>
                    {p.termAverage}% ({p.letter})
                  </strong>
                </>
              ) : null}
              .
            </p>
            {(p.passedSubjects?.length ?? 0) > 0 && (
              <p className="text-sm text-slate-700">
                GED subjects passed:{' '}
                <strong>{p.passedSubjects.map((s: string) => SUBJECT_LABELS[s] || s).join(', ')}</strong>
              </p>
            )}
          </div>
        )}

        {(doc.type === 'REPORT_CARD' || doc.type === 'TRANSCRIPT' || doc.type === 'PROGRESS_REPORT') && (
          <>
            {/* Grades */}
            <section className="mt-5 od-keep">
              <div className="flex flex-wrap items-baseline justify-between gap-1 mb-1.5">
                <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600">Subject Grades</h3>
                {p.academicStatus && (
                  <p className="text-xs text-slate-600">
                    Academic status:{' '}
                    <span
                      className={`font-bold ${p.academicStatus === 'Academic Warning' ? 'text-red-700' : p.academicStatus === 'Honor Roll' ? 'text-emerald-700' : 'text-slate-900'}`}
                    >
                      {p.academicStatus}
                    </span>
                  </p>
                )}
              </div>
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-y border-slate-300 text-xs uppercase tracking-wider text-slate-600">
                    <th className="text-left py-1.5 pr-3 font-semibold">Subject</th>
                    <th className="od-num py-1.5 px-3 font-semibold w-28">Average</th>
                    <th className="text-center py-1.5 pl-3 font-semibold w-20">Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {graded.map((s: any) => (
                    <tr key={s.subjectId} className="border-b border-slate-200">
                      <td className="py-1.5 pr-3">{subjectName(s.name)}</td>
                      <td className="od-num py-1.5 px-3">{Number(s.average).toFixed(1)}%</td>
                      <td className="py-1.5 pl-3 text-center font-bold">{s.letter || '—'}</td>
                    </tr>
                  ))}
                  {graded.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-3 text-center text-slate-500 border-b border-slate-200">
                        No grades recorded for this term.
                      </td>
                    </tr>
                  )}
                  <tr className="border-t-2 border-b-2 border-slate-800 font-bold bg-slate-50">
                    <td className="py-2 pr-3">
                      {doc.type === 'TRANSCRIPT' ? 'Cumulative Average' : 'Term Average'}
                    </td>
                    <td className="od-num py-2 px-3">
                      {p.termAverage != null ? `${Number(p.termAverage).toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-2 pl-3 text-center">{p.letter || '—'}</td>
                  </tr>
                </tbody>
              </table>
              {ungraded.length > 0 && (
                <p className="mt-1.5 text-xs text-slate-500">Not assessed this term: {ungraded.join(', ')}.</p>
              )}
            </section>

            {/* Attendance + GED readiness */}
            <div className="mt-5 grid gap-4 sm:grid-cols-2 sm:gap-8 print:grid-cols-2 print:gap-8 od-keep">
              {p.attendance && (
                <section>
                  <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600 border-b border-slate-300 pb-1.5 mb-1.5">
                    Attendance Summary
                  </h3>
                  <div className="text-sm space-y-1">
                    <Field label="Days Recorded" value={String(p.attendance.total)} inline />
                    <Field label="Present" value={String(p.attendance.present)} inline />
                    <Field label="Absent" value={String(p.attendance.absent)} inline />
                    <Field label="Late" value={String(p.attendance.late)} inline />
                    <Field label="Excused" value={String(p.attendance.excused)} inline />
                    <div className="flex justify-between border-t border-slate-200 pt-1 font-bold">
                      <span>Attendance Rate</span>
                      <span className="od-num">{p.attendance.total ? `${p.attendance.rate}%` : '—'}</span>
                    </div>
                  </div>
                </section>
              )}
              {(p.gedReadiness?.length ?? 0) > 0 && (
                <section>
                  <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600 border-b border-slate-300 pb-1.5 mb-1.5">
                    GED Readiness
                  </h3>
                  <div className="text-sm space-y-1">
                    {p.gedReadiness.map((g: any) => (
                      <div key={g.subject} className="flex justify-between">
                        <span className="text-slate-600">{SUBJECT_LABELS[g.subject] || g.subject}</span>
                        <span className={`font-semibold ${READY_TONE[g.status] || 'text-slate-900'}`}>
                          {STATUS_LABELS[g.status] || g.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {doc.type === 'REPORT_CARD' && p.participation && (
              <section className="mt-5 od-keep">
                <div className="flex flex-wrap items-baseline justify-between gap-1 mb-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600">
                    Out-of-Class Participation
                  </h3>
                  <p className="text-xs text-slate-600">
                    {monthLabel(p.participation.from)}
                    {p.participation.from !== p.participation.to ? ` – ${monthLabel(p.participation.to)}` : ''} ·
                    average out of 5
                  </p>
                </div>
                {p.participation.months?.length ? (
                  <table className="od-participation w-full text-sm border-collapse table-fixed">
                    <thead>
                      <tr className="border-y border-slate-300 text-xs uppercase tracking-wider text-slate-600">
                        {PARTICIPATION_CRITERIA.map((criterion) => (
                          <th key={criterion} className="py-1.5 px-1 text-center font-semibold">
                            {CRITERION_LABELS[criterion]}
                          </th>
                        ))}
                        <th className="py-1.5 pl-1 text-center font-semibold w-24">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b-2 border-slate-800">
                        {PARTICIPATION_CRITERIA.map((criterion) => (
                          <td key={criterion} className="py-2 px-1 text-center tabular-nums">
                            {formatScore(p.participation.averages?.[criterion] ?? null)}
                          </td>
                        ))}
                        <td className="py-2 pl-1 text-center font-bold tabular-nums">
                          {p.participation.total?.rated != null ? totalLabel(p.participation.total) : '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                ) : (
                  <p className="border-y border-slate-300 py-2 text-sm text-slate-500">
                    No participation scores were recorded for these months.
                  </p>
                )}
                {p.participation.latestComment && (
                  <p className="mt-1.5 text-sm leading-snug text-slate-700 line-clamp-2">
                    <span className="font-semibold text-slate-900">Comment:</span>{' '}
                    {p.participation.latestComment.text}
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  Scored monthly by staff on duties, English use, presence on campus, activities and respect. Not
                  included in the term average.
                </p>
              </section>
            )}

            {/* Comments */}
            {comments.length > 0 && (
              <section className="mt-5 od-keep">
                <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600 border-b border-slate-300 pb-1.5 mb-1.5">
                  Teacher Comments
                </h3>
                <div className="space-y-1">
                  {comments.map((c: any, i: number) => (
                    <p key={i} className="text-sm leading-snug text-slate-700 line-clamp-2">
                      <span className="font-semibold text-slate-900">{subjectName(c.subject)}:</span> {c.comment}
                    </p>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* Footer: signature + verification, pinned to the bottom of the sheet */}
        <footer className="mt-auto pt-8 od-keep">
          <div className="flex flex-col items-center sm:flex-row sm:items-end print:flex-row print:items-end justify-between gap-5 border-t border-slate-300 pt-4">
            <div className="w-56 shrink-0 text-center">
              <div className="h-16 flex items-end justify-center">
                {branding.signatureUrl && (
                  <img src={branding.signatureUrl} alt="" className="max-h-16 max-w-full object-contain" />
                )}
              </div>
              <div className="border-t border-slate-500 mt-1 pt-1 text-xs font-semibold text-slate-800">
                Authorized Signature
              </div>
              {issuer && <div className="text-xs text-slate-600">{issuer}</div>}
              <div className="text-xs text-slate-500">{fmtDate(doc.issueDate)}</div>
            </div>
            <div className="flex min-w-0 items-center gap-3 text-left">
              <div className="text-xs leading-4 text-slate-600">
                <p className="flex items-center gap-1 font-semibold text-slate-900">
                  <ShieldCheck className="h-3.5 w-3.5" /> Verify this document
                </p>
                <p className="mt-1">Scan the code or open this link</p>
                <a
                  href={verifyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-xs text-slate-900 break-all underline print:no-underline"
                >
                  {verifyUrl}
                </a>
              </div>
              {qr && <img src={qr} alt="Verification QR code" className="h-[22mm] w-[22mm] shrink-0" />}
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-slate-500">
            {cancelled ? (
              <strong className="text-red-800">This document is no longer valid. Status: {doc.status}.</strong>
            ) : (
              <>This is an official document of {school.name}. Any alteration renders it invalid.</>
            )}
          </p>
        </footer>
      </article>
    </div>
  );
}

function Field({ label, value, inline }: { label: string; value?: string | null; inline?: boolean }) {
  if (inline) {
    return (
      <div className="flex justify-between">
        <span className="text-slate-600">{label}</span>
        <span className="od-num font-semibold text-slate-900">{value || '—'}</span>
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <span className="text-xs uppercase tracking-widest text-slate-500 block">{label}</span>
      <span className="font-semibold text-slate-900 break-words">{value || '—'}</span>
    </div>
  );
}
