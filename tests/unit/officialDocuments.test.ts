import assert from 'node:assert/strict';
import test from 'node:test';
import {
  officialDocumentBackPath,
  officialDocumentExpiryDate,
  officialDocumentLabel,
  officialDocumentParticipationWindow,
  officialDocumentViewPath,
} from '../../shared/officialDocuments';

test('student ID cards use their dedicated CR80 view', () => {
  assert.equal(
    officialDocumentViewPath({ id: 'card/id 1', type: 'STUDENT_ID_CARD' }),
    '/documents/card%2Fid%201/id-card',
  );
});

test('other official documents use the standard print view', () => {
  assert.equal(
    officialDocumentViewPath({ id: 'report-1', type: 'REPORT_CARD' }),
    '/documents/report-1/print',
  );
});

test('document labels include student cards and safely format unknown types', () => {
  assert.equal(officialDocumentLabel('STUDENT_ID_CARD'), 'Student ID Card');
  assert.equal(officialDocumentLabel('CUSTOM_LETTER'), 'CUSTOM LETTER');
  assert.equal(officialDocumentLabel('toString'), 'toString');
});

test('report card periods use school months and reject impossible or truncated windows', () => {
  const now = new Date('2026-12-31T16:00:00Z');
  const range = (from?: unknown, to?: unknown) => officialDocumentParticipationWindow(from, to, now);
  assert.deepEqual(range(), { from: '2026-11', to: '2027-01' });
  assert.deepEqual(range('2025-02', '2027-01'), { from: '2025-02', to: '2027-01' });
  assert.equal(range('2025-01', '2027-01'), null);
  assert.equal(range('2026-11', '2026-10'), null);
  assert.equal(range('2026-13'), null);
  assert.equal(range('2026-12', '2027-02'), null);
  assert.equal(range(['2026-12']), null);
});

test('card expiry consistently prefers the stored column, then the snapshot and then the academic year', () => {
  const card = {
    type: 'STUDENT_ID_CARD', term: 'Term 1', issueDate: new Date('2026-08-03T00:00:00Z'), expiryDate: null,
    payload: { student: { academicYear: '2026-2028' }, validity: { expiryDate: '2027-05-01T15:59:59.999Z' } },
  };
  const stored = new Date('2027-06-01T15:59:59.999Z');
  assert.equal(officialDocumentExpiryDate({ ...card, expiryDate: stored }), stored);
  assert.equal(officialDocumentExpiryDate(card)?.toISOString(), card.payload.validity.expiryDate);
  const legacy = { ...card, payload: { student: card.payload.student, validity: { expiryDate: 'invalid' } } };
  assert.equal(officialDocumentExpiryDate(legacy)?.toISOString(), '2028-07-31T15:59:59.999Z');
  assert.equal(officialDocumentExpiryDate({ ...card, type: 'TRANSCRIPT' }), null);
});

test('students return to their profile while staff return to document management', () => {
  assert.equal(officialDocumentBackPath('STUDENT'), '/student/profile');
  assert.equal(officialDocumentBackPath('TEACHER'), '/documents');
  assert.equal(officialDocumentBackPath('ADMIN'), '/documents');
});
