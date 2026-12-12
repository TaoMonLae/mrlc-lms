import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';

const url = process.env.OFFICIAL_DOCUMENTS_TEST_DATABASE_URL;
const base = process.env.OFFICIAL_DOCUMENTS_TEST_BASE_URL;
const secret = process.env.OFFICIAL_DOCUMENTS_TEST_SESSION_SECRET;
const enabled = url && new URL(url).host === '127.0.0.1:55503' && new URL(url).pathname.startsWith('/official_documents_tmp_')
  && base === 'http://127.0.0.1:5903' && secret;

test('official document issuance, access, history and verification', { skip: !enabled }, async t => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
  const users: string[] = [];
  const classId = randomUUID();
  const otherId = randomUUID();
  const studentId = randomUUID();
  const schoolId = randomUUID();
  const root = '/api/documents';
  const as = async (role: 'TEACHER' | 'STUDENT' | 'ADMIN') => {
    const email = randomUUID() + '@example.test';
    const { id: userId } = await db.user.create({ data: { role, email, firstName: role, lastName: 'Test' } });
    users.push(userId);
    const token = await signSessionToken(db, secret!, { role, userId, email }, 300);
    const request = (path: string, method = 'GET', body?: object) => fetch(base + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { userId, request };
  };
  const read = async (response: Response, expected = 200) => {
    assert.equal(response.status, expected, await response.clone().text());
    return response.json();
  };
  try {
    const admin = await as('ADMIN');
    const teacher = await as('TEACHER');
    const colleague = await as('TEACHER');
    const learner = await as('STUDENT');
    const other = await as('STUDENT');
    await db.schoolProfile.create({ data: { id: schoolId, name: 'Original School' } });
    await db.class.createMany({ data: [
      { id: classId, name: 'A', level: 'GED', academicYear: '2026' },
      { id: otherId, name: 'B', level: 'GED', academicYear: '2026' },
    ] });
    for (const { userId } of [teacher, colleague]) {
      await db.teacher.create({ data: { userId, teacherCode: randomUUID(), classes: { create: { classId } } } });
    }
    await db.student.createMany({ data: [
      { id: studentId, userId: learner.userId, studentCode: 'A1', classId, identityNumber: 'Private ID' },
      { studentCode: 'A2', classId, preferredName: 'New student' },
      { studentCode: 'A3', classId, status: 'INACTIVE' },
      { userId: other.userId, studentCode: 'B1', classId: otherId },
    ] });

    await t.test('pickers are scoped, active and minimal, malformed inputs never issue documents', async () => {
      const classes = await read(await teacher.request(root + '/eligible-classes'));
      assert.deepEqual(classes, [{ id: classId, name: 'A', studentCount: 2 }]);
      const students = await read(await teacher.request(root + '/eligible-students'));
      assert.deepEqual(students.map(s => s.code).sort(), ['A1', 'A2']);
      assert.deepEqual(Object.keys(students[0]).sort(), ['className', 'code', 'id', 'name']);
      assert.equal((await learner.request(root + '/eligible-students')).status, 403);
      assert.equal((await teacher.request(root + '/bulk', 'POST', { type: 'TRANSCRIPT', classId: otherId })).status, 403);
      for (const body of [{ studentId: [] }, { term: ' ' }, { type: 'toString' }, { participationFrom: '2026-04', participationTo: '2026-03' }]) {
        assert.equal((await teacher.request(root, 'POST', { type: 'REPORT_CARD', studentId, ...body })).status, 400);
      }
      assert.equal(await db.generatedDocument.count({ where: { studentId } }), 0);
    });

    await t.test('parallel single and class issuance create at most one active copy per student', async () => {
      const type = 'ENROLLMENT_CONFIRMATION';
      const [single, batch] = await Promise.all([
        teacher.request(root, 'POST', { type, studentId, term: ' 2026 ' }),
        teacher.request(root + '/bulk', 'POST', { type, classId }),
      ]);
      const bulk = await read(batch, 201);
      assert.equal(bulk.total, 2);
      assert.equal(bulk.failed, 0);
      assert.equal(bulk.generated + bulk.skipped, 2);
      assert.ok([201, 409].includes(single.status));
      assert.equal(bulk.generated + Number(single.status === 201), 2);
      const { existingDocument } = await read(await teacher.request(root, 'POST', { type, studentId }), 409);
      const doc = await read(await learner.request(root + '/' + existingDocument.id));
      assert.equal(doc.term, '2026');
      assert.equal(doc.payload.student.identityNumber, undefined);
      assert.equal((await other.request(root + '/' + doc.id)).status, 403);
      assert.equal((await colleague.request(root + '/' + doc.id + '/cancel', 'POST')).status, 403);
      assert.equal((await colleague.request(root + '/' + doc.id, 'DELETE')).status, 403);
    });

    await t.test('unassigned students with no term are protected from simultaneous duplicate issuance', async () => {
      const { id } = await db.student.create({ data: { studentCode: randomUUID(), preferredName: 'Unassigned' } });
      try {
        const issue = () => admin.request(root, 'POST', { type: 'STUDENT_ID_CARD', studentId: id });
        const responses = await Promise.all([issue(), issue()]);
        assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
        assert.equal(await db.generatedDocument.count({ where: { studentId: id, term: null } }), 1);
      } finally {
        await db.generatedDocument.deleteMany({ where: { studentId: id } });
        await db.student.delete({ where: { id } });
      }
    });

    await t.test('reissue retains history, invalidates the old link and rejects stale requests', async () => {
      const type = 'ENROLLMENT_CONFIRMATION';
      const original = await db.generatedDocument.findFirstOrThrow({ where: { studentId, type } });
      const path = root + '/' + original.id;
      const results = await Promise.all([1, 2].map(() => admin.request(path + '/reissue', 'POST')));
      assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
      assert.equal((await admin.request(path + '/cancel', 'POST')).status, 409);
      const verified = await read(await fetch(base + '/api/verify/' + original.verifyToken));
      assert.equal(verified.status, 'REISSUED');
      assert.equal(verified.valid, false);
      const first = await db.generatedDocument.findFirstOrThrow({ where: { reissuedFromId: original.id } });
      const next = await read(await admin.request(root + '/' + first.id + '/reissue', 'POST'), 201);
      assert.equal(next.reissuedFromId, first.id);
      assert.equal(await db.generatedDocument.count({ where: { studentId, type, status: 'ACTIVE' } }), 1);
      assert.equal(await db.generatedDocument.count({ where: { studentId, type, status: 'REISSUED' } }), 2);
    });

    await t.test('verification uses issued school and card details, protects cancellation notes and rejects cancelled copies', async () => {
      const type = 'STUDENT_ID_CARD';
      const card = await read(await teacher.request(root, 'POST', { type, studentId }), 201);
      const path = root + '/' + card.id;
      const verify = () => fetch(base + '/api/verify/' + card.verifyToken);
      await db.schoolProfile.update({ where: { id: schoolId }, data: { name: 'New school', contactPhone: 'New phone' } });
      await db.student.update({ where: { id: studentId }, data: { identityNumber: 'Changed ID' } });
      const publicCard = await read(await verify());
      assert.equal(publicCard.school.name, 'Original School');
      assert.equal(publicCard.school.contactPhone, null);
      assert.equal(publicCard.valid, true);
      assert.equal(publicCard.payload, undefined);
      const [preview] = await read(await learner.request('/api/student/documents?type=STUDENT_ID_CARD&status=ACTIVE'));
      assert.equal(preview.payload.student.identityNumber, 'Private ID');
      assert.equal(preview.expiryDate, card.expiryDate);
      assert.equal((await learner.request(path + '/student-card.pdf')).status, 200);
      await db.generatedDocument.update({ where: { id: card.id }, data: { expiryDate: new Date(0) } });
      assert.equal((await read(await verify())).status, 'EXPIRED');
      assert.equal((await admin.request(path + '/cancel', 'POST', { reason: [] })).status, 400);
      await read(await teacher.request(path + '/cancel', 'POST', { reason: 'Internal note' }));
      const cancelled = await read(await verify());
      assert.equal(cancelled.status, 'CANCELLED');
      assert.equal(cancelled.cancelledReason, undefined);
      assert.equal((await learner.request(path)).status, 403);
      assert.equal((await learner.request(path + '/student-card.pdf')).status, 403);
      assert.equal((await learner.request(path + '/download', 'POST')).status, 403);
      assert.deepEqual(await read(await learner.request('/api/student/documents?status=CANCELLED')), []);
      assert.equal((await admin.request(path + '/reissue', 'POST')).status, 409);
      const replacement = await read(await teacher.request(root, 'POST', { type, studentId }), 201);
      await read(await teacher.request(root + '/' + replacement.id + '/cancel', 'POST'));
    });

    await t.test('report cards use assigned-class attendance and respect homework visibility', async () => {
      const recordedById = teacher.userId;
      await db.attendance.createMany({ data: [
        { classId, studentId, status: 'LATE', recordedById, date: new Date('2026-01-02') },
        { classId: otherId, studentId, status: 'ABSENT', recordedById, date: new Date('2026-01-03') },
      ] });
      const homework = await read(await teacher.request('/api/homework', 'POST', {
        title: 'Worksheet', classId, maxMarks: 10, dueDate: '2026-12-01',
      }), 201);
      const hw = '/api/homework/' + homework.id;
      await read(await teacher.request(hw + '/mark', 'POST', { studentId, status: 'MARKED', score: 5 }));
      await read(await teacher.request(hw + '/sync-gradebook', 'POST'));
      const body = { type: 'REPORT_CARD', studentId, participationFrom: '2026-01', participationTo: '2026-02' };
      const doc = await read(await colleague.request(root, 'POST', body), 201);
      assert.equal(doc.payload.termAverage, null);
      assert.equal(doc.payload.attendance.rate, 100);
      assert.equal(doc.payload.attendance.total, 1);
      assert.equal(doc.payload.participation.from, body.participationFrom);
      const reissued = await read(await admin.request(root + '/' + doc.id + '/reissue', 'POST'), 201);
      assert.equal(reissued.payload.termAverage, 50);
      assert.equal(reissued.payload.participation.to, body.participationTo);
    });

    await t.test('metadata lists include older history and a transfer ends the issuing teacher’s access', async () => {
      const doc = await read(await teacher.request(root, 'POST', { studentId, type: 'TRANSCRIPT' }), 201);
      await db.generatedDocument.createMany({ data: Array.from({ length: 301 }, (_, i) => ({
        type: 'TRANSCRIPT' as const, term: 'Term ' + i, studentId, studentName: 'Test', studentCode: 'A1',
        documentNumber: randomUUID(), verifyToken: randomUUID(),
      })) });
      const list = await read(await teacher.request(root));
      assert.ok(list.some(d => d.id === doc.id));
      assert.ok(list.every(d => !('payload' in d) && !('cancelledReason' in d)));
      await db.student.update({ where: { id: studentId }, data: { classId: otherId } });
      assert.deepEqual(await read(await teacher.request(root + '?studentId=' + studentId)), []);
      assert.equal((await teacher.request(root + '/' + doc.id + '/cancel', 'POST')).status, 403);
      assert.equal((await teacher.request(root + '/' + doc.id, 'DELETE')).status, 403);
      assert.equal((await teacher.request(root + '/' + doc.id)).status, 403);
      await read(await admin.request(root + '/' + doc.id, 'DELETE'));
    });
  } finally {
    const scope = { classId: { in: [classId, otherId] } };
    await db.generatedDocument.deleteMany({ where: { student: scope } });
    await db.homework.deleteMany({ where: scope });
    await db.gradeItem.deleteMany({ where: scope });
    await db.attendance.deleteMany({ where: scope });
    await db.student.deleteMany({ where: scope });
    await db.classTeacher.deleteMany({ where: scope });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.class.deleteMany({ where: { id: scope.classId } });
    await db.auditLog.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.schoolProfile.deleteMany({ where: { id: schoolId } });
    await db.$disconnect();
  }
});
