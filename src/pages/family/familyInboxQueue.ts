import {
  type AbsenceNotice,
  type Access,
  type FamilyMessage,
  type Scope,
  absenceTypes,
  dateLabel,
  labelOf,
  messageTopics,
  plainDateLabel,
} from './familyShared';

type Person = { firstName: string; lastName: string };
type Contacts = {
  guardian: Person & { email: string };
  student: { preferredName: string | null; studentCode: string; user: Person | null };
};
export type InboxMessage = FamilyMessage & Contacts;
export type InboxNotice = AbsenceNotice & Contacts & { student: { class: { name: string } | null } };
export type FamilyLink = Access & {
  id: string;
  guardian: { name: string; email: string; active: boolean };
  student: { id: string; name: string; code: string; className: string | null };
  age: number | null;
  consent: { scopes: Scope[]; at: string | null; byName: string | null; note: string | null };
};

export const scopeOptions: { key: Scope; label: string }[] = [
  { key: 'LEARNING', label: 'Learning and results' },
  { key: 'ATTENDANCE', label: 'Attendance' },
  { key: 'FEES', label: 'Fees' },
];
const basisLabel = {
  MINOR: 'Under 18',
  AGE_UNKNOWN: 'Missing date of birth',
  ADULT_CONSENT: 'Choice recorded',
  ADULT_NO_CONSENT: 'Awaiting choice',
};
const personName = (person: Person | null) => [person?.firstName, person?.lastName].filter(Boolean).join(' ');
const learnerName = (student: Contacts['student']) =>
  student.preferredName || personName(student.user) || student.studentCode;
export const stamp = (value: string) => dateLabel(value, { dateStyle: 'medium', timeStyle: 'short' });

type Summary = {
  id: string;
  learner: string;
  guardian: string;
  email: string;
  meta: string;
  preview: string;
  status: string;
  pending: boolean;
  version: string | null;
  keywords: string;
};

export type InboxRow = Summary &
  (
    | { kind: 'message'; item: InboxMessage }
    | { kind: 'notice'; item: InboxNotice }
    | { kind: 'link'; item: FamilyLink }
  );

function contacts({ guardian, student }: Contacts) {
  return {
    learner: learnerName(student),
    guardian: personName(guardian) || guardian.email,
    email: guardian.email,
  };
}

export function messageRows(items: InboxMessage[]): InboxRow[] {
  return items
    .map((item): InboxRow => ({
      kind: 'message',
      item,
      id: item.id,
      ...contacts(item),
      meta: [labelOf(messageTopics, item.topic), item.student.studentCode, stamp(item.createdAt)].join(' · '),
      pending: item.status === 'OPEN',
      status: item.status === 'OPEN' ? 'Awaiting reply' : item.guardianReadAt ? 'Read by family' : 'Answered',
      version: item.repliedAt,
      preview: item.body,
      keywords: [personName(item.student.user), item.reply, item.repliedByName].join(' '),
    }))
    .sort((a, b) => Number(b.pending) - Number(a.pending));
}

export function noticeRows(items: InboxNotice[]): InboxRow[] {
  return items
    .map((item): InboxRow => {
      const dates =
        item.startDate.slice(0, 10) === item.endDate.slice(0, 10)
          ? plainDateLabel(item.startDate)
          : plainDateLabel(item.startDate) + ' – ' + plainDateLabel(item.endDate);
      return {
        kind: 'notice',
        item,
        id: item.id,
        ...contacts(item),
        meta: [labelOf(absenceTypes, item.type), dates, item.student.class?.name, item.student.studentCode]
          .filter(Boolean)
          .join(' · '),
        pending: item.status === 'SUBMITTED',
        status:
          item.status === 'SUBMITTED'
            ? 'New notice'
            : item.status === 'CANCELLED'
              ? 'Cancelled by family'
              : 'Acknowledged',
        version: item.acknowledgedAt,
        preview: item.reason,
        keywords: [personName(item.student.user), item.staffNote, item.acknowledgedByName].join(' '),
      };
    })
    .sort((a, b) => Number(b.pending) - Number(a.pending));
}

export function linkRows(items: FamilyLink[]): InboxRow[] {
  const priority = { ADULT_NO_CONSENT: 0, AGE_UNKNOWN: 1, ADULT_CONSENT: 2, MINOR: 3 };
  return [...items]
    .sort((a, b) => priority[a.basis] - priority[b.basis] || a.student.name.localeCompare(b.student.name))
    .map((item) => {
      const shared = scopeOptions
        .filter((option) => item.scopes.includes(option.key))
        .map((option) => option.label);
      return {
        kind: 'link',
        item,
        id: item.id,
        learner: item.student.name,
        guardian: item.guardian.name,
        email: item.guardian.email,
        meta: [
          item.student.className,
          item.student.code,
          item.age === null ? null : 'Age ' + item.age,
          item.guardian.active ? null : 'Account disabled',
        ]
          .filter(Boolean)
          .join(' · '),
        pending: item.basis === 'ADULT_NO_CONSENT',
        status: basisLabel[item.basis],
        version: item.consent.at,
        preview: shared.length ? shared.join(' · ') : 'No learning, attendance or fee records shared',
        keywords: item.consent.byName || '',
      };
    });
}

export function matches(row: InboxRow, query: string) {
  const text = [row.learner, row.guardian, row.email, row.meta, row.preview, row.status, row.keywords]
    .join(' ')
    .toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((term) => text.includes(term));
}
