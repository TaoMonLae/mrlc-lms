import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';
import { schoolDateKey } from '../../shared/schoolTime';

const dbUrl = process.env.ADMISSION_TEST_DATABASE_URL;
const base = process.env.ADMISSION_TEST_BASE_URL;
const secret = process.env.ADMISSION_TEST_SECRET;
const url = dbUrl && new URL(dbUrl);
const enabled =
  url &&
  url.hostname === '127.0.0.1' &&
  url.port === '55461' &&
  /^\/admissions_tmp_\d+$/.test(url.pathname) &&
  base === 'http://127.0.0.1:5861' &&
  secret;

test('admissions from intake through enrollment', { skip: !enabled }, async (t) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl! }) });
  t.after(() => db.$disconnect());
  const year = schoolDateKey().slice(0, 4);
  const token = async (role: 'STAFF' | 'STUDENT') => {
    const user = await db.user.create({
      data: { email: randomUUID() + '@example.test', firstName: 'Admissions', lastName: role, role },
    });
    return signSessionToken(db, secret!, { userId: user.id, email: user.email, role }, 300);
  };
  const staff = await token('STAFF');
  const student = await token('STUDENT');
  const call = async (path: string, body?: object, method = body ? 'POST' : 'GET', auth = staff) => {
    const res = await fetch(base + '/api/admissions' + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + auth,
        ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };
  const classId = randomUUID();
  await db.class.createMany({
    data: [
      { id: classId, name: 'Active class', level: 'GED', academicYear: year },
      { name: 'Archived', level: 'GED', academicYear: year, status: 'ARCHIVED' },
    ],
  });
  await db.admissionApplication.create({
    data: { applicationNo: 'APP-' + year + '-0002', applicantName: 'Earlier applicant' },
  });
  await db.student.create({ data: { studentCode: 'ST-' + year + '-002' } });
  const profile = {
    applicantName: 'Aye Test',
    preferredName: 'Testy',
    dateOfBirth: '2008-05-30',
    guardianName: 'Bee',
    guardianRelationship: 'Mother',
    guardianEmail: 'bee@example.test',
    targetClassId: classId,
    boardingType: 'BOARDING',
    medicalInformation: 'Asthma',
    allergies: 'Peanuts',
    previousSchool: 'School',
    emergencyContactPhone: '101',
  };
  await t.test('restricts admissions, rejects invalid dates and prevents bypassing decisions', async () => {
    for (const path of ['', '/class-options'])
      assert.equal((await call(path, undefined, 'GET', student)).status, 403);
    assert.deepEqual((await call('/class-options')).data, [
      { id: classId, name: 'Active class', academicYear: year },
    ]);
    for (const patch of [
      { dateOfBirth: '2023-02-29' },
      { dateOfBirth: '2500-01-01' },
      { status: 'ENROLLED' },
      { status: 'APPROVED' },
      { targetClassId: 'missing' },
    ]) {
      assert.equal((await call('', { ...profile, ...patch })).status, 400);
    }
  });
  const results = await Promise.all([call('', profile), call('', profile)]);
  for (const result of results) assert.equal(result.status, 201, JSON.stringify(result));
  assert.deepEqual(results.map((r) => r.data.applicationNo).sort(), [
    'APP-' + year + '-0003',
    'APP-' + year + '-0004',
  ]);
  const app = results[0].data;
  const path = '/' + app.id;
  await t.test(
    'limits list data, preserves fields on edit, displays school-local interviews and latest events',
    async () => {
      const queue = await call('?q=testy');
      assert.equal(queue.data.length, 2);
      assert.ok(!('medicalInformation' in queue.data[0]));
      const edited = await call(path, { applicantName: 'Aye Updated' }, 'PUT');
      assert.equal(edited.data.guardianName, profile.guardianName);
      assert.equal(edited.data.timeline.at(-1).eventType, 'UPDATED');
      assert.equal((await call(path + '/status', { status: 'ENROLLED' })).status, 400);
      assert.equal((await call(path + '/interview', { interviewAt: '2026-02-30T08:45' })).status, 400);
      const interview = await call(path + '/interview', { interviewAt: '2026-05-01T08:45' });
      assert.equal(interview.data.interviewAt, '2026-05-01T00:45:00.000Z');
      assert.equal(interview.data.timeline.at(-1).eventType, 'INTERVIEW');
      assert.equal((await call(path + '/convert', {})).status, 400);
    },
  );
  await t.test('attaches files to open checklist items and clears revoked verification', async () => {
    const doc = app.documents[0];
    const attach = async (id: string) => {
      const data = new FormData();
      data.append('documentId', id);
      data.append('title', doc.title);
      data.append('checklistStatus', 'VERIFIED');
      data.append('file', new Blob(['File']), 'document.txt');
      return call(path + '/documents', data);
    };
    const saved = await attach(doc.id);
    assert.equal(saved.status, 201, JSON.stringify(saved));
    assert.equal(saved.data.id, doc.id);
    assert.ok(saved.data.verifiedAt);
    assert.equal((await attach(doc.id)).status, 409);
    assert.equal((await attach(results[1].data.documents[0].id)).status, 409);
    const rejected = await call(
      path + '/documents/' + doc.id,
      { title: doc.title, checklistStatus: 'REJECTED' },
      'PUT',
    );
    assert.equal(rejected.data.verifiedById, null);
    assert.equal(rejected.data.verifiedAt, null);
    assert.equal((await attach(app.documents[1].id)).status, 201);
    assert.equal((await call(path)).data.documents.length, 5);
  });
  await t.test('creates exactly one complete student and locks enrolled records', async () => {
    const decision = await call(path + '/decision', { status: 'APPROVED', decisionNotes: 'Accepted' });
    assert.equal(decision.data.timeline.at(-1).eventType, 'DECISION');
    for (const patch of [
      { enrollmentDate: '2026-13-11' },
      { enrollmentDate: '2000-01-01' },
      { classId: 'missing' },
    ])
      assert.equal((await call(path + '/convert', patch)).status, 400);
    const enrolled = await Promise.all([call(path + '/convert', {}), call(path + '/convert', {})]);
    assert.deepEqual(
      enrolled.map((item) => item.status).sort(),
      [201, 409],
      JSON.stringify(enrolled.map((item) => item.status)),
    );
    const data = enrolled.find((item) => item.status === 201)!.data;
    assert.equal(data.application.timeline.at(-1).eventType, 'ENROLLED');
    assert.equal(data.student.studentCode, 'ST-' + year + '-003');
    assert.equal(data.student.classId, classId);
    assert.equal(data.student.guardianEmail, profile.guardianEmail);
    assert.equal(data.student.preferredName, profile.preferredName);
    assert.equal(data.student.boardingType, 'BOARDING');
    assert.equal(data.student.previousSchool, profile.previousSchool);
    assert.equal(data.student.allergies, profile.allergies);
    assert.equal(data.student.emergencyContactPhone, profile.emergencyContactPhone);
    assert.equal(await db.studentDocument.count({ where: { studentId: data.student.id } }), 1);
    assert.equal(await db.student.count(), 2);
    assert.ok(data.temporaryPassword);
    for (const attempt of [
      call(path, profile, 'PUT'),
      call(path + '/decision', { status: 'REJECTED' }),
      call(path + '/status', { status: 'UNDER_REVIEW' }),
      call(path + '/interview', { interviewAt: '2026-05-01T08:45' }),
      call(path + '/documents', { title: 'Late attachment' }),
    ])
      assert.equal((await attempt).status, 409);
  });
});
