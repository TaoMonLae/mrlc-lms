import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { SCHOOL_TIME_ZONE } from '../../../shared/schoolTime';

export interface ApplicationRow {
  id: string;
  applicationNo?: string;
  applicantName: string;
  preferredName?: string;
  status: string;
  targetLevel?: string;
  guardianName?: string;
  submittedAt: string;
  interviewAt?: string;
  documents: Array<{ checklistStatus: string }>;
}

export interface AdmissionDocument {
  id: string;
  title: string;
  documentType: string;
  checklistStatus: string;
  fileUrl?: string;
  fileName?: string;
  notes?: string;
}

export interface Application extends ApplicationRow {
  email?: string;
  dateOfBirth?: string;
  targetClassId?: string;
  interviewMode?: string;
  interviewLocation?: string;
  interviewNotes?: string;
  decisionAt?: string;
  decisionByName?: string;
  decisionNotes?: string;
  convertedStudentId?: string;
  documents: AdmissionDocument[];
  timeline: Array<{
    id: string;
    title: string;
    description?: string;
    fromStatus?: string;
    toStatus?: string;
    createdByName?: string;
    createdAt: string;
  }>;
}

export const selectStyle =
  'h-11 min-w-0 w-full rounded-sm border border-input px-2 bg-card text-foreground text-base md:text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60';
export const panel = 'min-w-0 rounded-sm border border-border bg-card p-4 sm:p-5';
export const decisions = ['APPROVED', 'WAITLISTED', 'REJECTED'];
export const stages = ['SUBMITTED', 'DOCUMENTS_PENDING', 'UNDER_REVIEW', 'WITHDRAWN'];

const dates = new Intl.DateTimeFormat('en-GB', {
  timeZone: SCHOOL_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: SCHOOL_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const schoolClock = (value: string) => clock.format(new Date(value));
export const schoolDate = (value: string) => dates.format(new Date(value));
export const schoolDateTime = (value: string) => schoolDate(value) + ' · ' + schoolClock(value) + ' MYT';

export function label(value: string) {
  if (['UNHCR_ID', 'PPN', 'CCN'].includes(value)) return value.replaceAll('_', ' ');
  return value.slice(0, 1) + value.slice(1).replaceAll('_', ' ').toLowerCase();
}

export function Status({ status }: { status: string }) {
  const style =
    status === 'APPROVED' || status === 'ENROLLED'
      ? 'bg-success/10 text-success'
      : status === 'REJECTED'
        ? 'bg-destructive/10 text-destructive'
        : status === 'INTERVIEW_SCHEDULED'
          ? 'bg-primary/10 text-primary'
          : 'bg-muted text-foreground';
  return (
    <span className={'inline-flex items-center rounded-sm px-2 py-1 text-sm font-medium ' + style}>
      {label(status)}
    </span>
  );
}

export function checklistSummary(docs: ApplicationRow['documents']) {
  if (!docs.length) return 'No checklist';
  const required = docs.filter((d) => d.checklistStatus !== 'NOT_REQUIRED');
  if (!required.length) return 'None required';
  return required.filter((d) => d.checklistStatus === 'VERIFIED').length + ' of ' + required.length + ' verified';
}

export function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block text-sm font-medium">{title}</span>
      {children}
    </label>
  );
}

export function RequestError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 p-4 text-sm">
      <span>{message}</span>
      <Button variant="outline" type="button" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

export function Loading() {
  return (
    <div role="status" className="space-y-3 p-5">
      <span className="sr-only">Loading admissions…</span>
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-12 rounded-sm bg-muted motion-safe:animate-pulse" />
      ))}
    </div>
  );
}
export type RunAction = (key: string, action: () => Promise<void>, message?: string) => void;
