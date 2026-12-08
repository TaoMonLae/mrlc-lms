import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { resolveStoredUpload } from '../../lib/storedUploads';

const roots = {
  '/uploads/student-docs/': '/data/student-docs',
  '/uploads/admissions/': '/data/admissions',
};

test('student documents resolve from either their own folder or a converted admission', () => {
  assert.equal(resolveStoredUpload('/uploads/student-docs/a.pdf', roots), path.join('/data/student-docs', 'a.pdf'));
  assert.equal(resolveStoredUpload('/uploads/admissions/b.pdf', roots), path.join('/data/admissions', 'b.pdf'));
});

test('unknown prefixes and empty values do not resolve', () => {
  assert.equal(resolveStoredUpload('/uploads/library/c.pdf', roots), null);
  assert.equal(resolveStoredUpload('', roots), null);
  assert.equal(resolveStoredUpload(null, roots), null);
  assert.equal(resolveStoredUpload('/uploads/admissions/', roots), null);
});

test('path traversal and nested names are refused', () => {
  assert.equal(resolveStoredUpload('/uploads/admissions/../secrets.env', roots), null);
  assert.equal(resolveStoredUpload('/uploads/admissions/nested/file.pdf', roots), null);
  assert.equal(resolveStoredUpload('/uploads/admissions/..', roots), null);
});
