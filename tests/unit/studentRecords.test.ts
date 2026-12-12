import assert from 'node:assert/strict';
import test from 'node:test';
import { studentCreate, studentUpdate } from '../../lib/studentRecords';
import { studentCsvIssue, studentClassLabels } from '../../shared/studentRecords';
import {
  blankFilters,
  filterStudents,
  studentName,
  studentDate,
  studentStatus,
} from '../../src/pages/students/studentDirectory';

const account = { firstName: 'Mi', lastName: 'Aye Mon', email: 'mi@example.test' };
const row = { ...account, studentCode: 'ST-001' };
test('partial updates leave omitted fields absent and allow intentional clearing', () => {
  assert.deepEqual(studentUpdate.parse({ status: 'DROPPED' }), { status: 'DROPPED' });
  assert.deepEqual(
    studentUpdate.parse({ guardianEmail: '', preferredName: ' ', dateOfBirth: null, classId: null }),
    { guardianEmail: null, preferredName: null, dateOfBirth: null, classId: null },
  );
  assert.deepEqual(studentUpdate.parse({ lastName: ' Aye Mon ' }), { lastName: 'Aye Mon' });
  assert.equal(studentUpdate.safeParse({ studentCode: '' }).success, false);
  assert.equal(studentUpdate.safeParse({ userId: 'bad' }).success, false);
});
test('date-only entries and previously submitted timestamps round trip, impossible dates fail', () => {
  for (const value of ['2008-02-29', '2008-02-29T00:00:00.000Z']) {
    assert.equal(
      studentCreate.parse({ ...account, dateOfBirth: value }).dateOfBirth?.toISOString(),
      '2008-02-29T00:00:00.000Z',
    );
  }
  for (const value of ['2007-02-29', '2008-02-30T00:00:00.000Z', '2035-02-32', '31/12/1999']) {
    assert.equal(studentCreate.safeParse({ ...account, dateOfBirth: value }).success, false);
  }
  assert.equal(studentDate('2026-02-03T16:00:00Z'), '4 Feb 2026');
  assert.equal(studentDate(null), 'Not recorded');
  assert.equal(studentStatus(null), 'Not recorded');
});
test('CSV validation accepts empty optional details and rejects values that would silently change the profile', () => {
  assert.equal(studentCsvIssue(row), null);
  assert.equal(
    studentCsvIssue({ ...row, status: 'on_leave', boardingType: 'boarding', dateOfBirth: '2008-02-29' }),
    null,
  );
  for (const change of [
    { gender: 'typo' },
    { dateOfBirth: '2008-02-31' },
    { firstName: ' ' },
    { status: 'LEFT' },
    { boardingType: 'HOSTEL' },
    { password: 'abc' },
  ])
    assert.ok(studentCsvIssue({ ...row, ...change }));
});
test('directory preserves preferred names, council roles, same-name classes and unassigned students', () => {
  const classes = [
    { name: 'Foundation', id: 'a', academicYear: '2026' },
    { name: 'Foundation', id: 'b', academicYear: '2025' },
  ];
  assert.equal(new Set(studentClassLabels(classes).values()).size, 2);
  const rows = [
    {
      id: 'one',
      studentCode: 'ST-001',
      user: account,
      class: classes[0],
      preferredName: 'May',
      studentCouncilRole: 'SECRETARY',
      status: 'ACTIVE',
    },
    { id: 'two', studentCode: 'ST-002', user: null, preferredName: 'Other name' },
  ];
  assert.equal(studentName(rows[1]), 'Other name');
  for (const search of ['mi   AYE mon', '  MAY 001 ', ' secretary ', 'Mon Foundation'])
    assert.deepEqual(filterStudents(rows, { ...blankFilters, search }), [rows[0]]);
  assert.deepEqual(filterStudents(rows, { ...blankFilters, classId: 'none' }), [rows[1]]);
  assert.deepEqual(filterStudents(rows, { ...blankFilters, classId: 'b' }), []);
});
