import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';
import { schoolDateKey } from '../../shared/schoolTime';

const dbUrl = process.env.STUDENT_TEST_DATABASE_URL;
const base = process.env.STUDENT_TEST_BASE_URL;
const secret = process.env.STUDENT_TEST_SECRET;
const url = dbUrl && new URL(dbUrl);
const enabled =
  url &&
  url.hostname === '127.0.0.1' &&
  url.port === '55540' &&
  /^\/students_tmp_\d+$/.test(url.pathname) &&
  base === 'http://127.0.0.1:5900' &&
  secret;

test('student directory and profiles', { skip: !enabled }, async (t) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl! }) });
  const users = (['ADMIN', 'TEACHER', 'STAFF', 'STUDENT'] as const).map((role) => ({
    id: randomUUID(),
    role,
    firstName: 'School',
    lastName: role,
    email: randomUUID() + '@example.test',
    isActive: true,
  }));
  const [current, previous, archived] = [randomUUID(), randomUUID(), randomUUID()];
  const request = async (token: string, path = '', method = 'GET', body?: object) => {
    const response = await fetch(base + '/api/students' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };
  try {
    await db.user.createMany({ data: users });
    const [admin, teacher, staff, student] = await Promise.all(
      users.map((u) => signSessionToken(db, secret!, { userId: u.id, role: u.role, email: u.email }, 300)),
    );
    await db.class.createMany({
      data: [current, previous, archived].map((id, i) => ({
        id,
        name: 'Foundation',
        level: 'GED',
        academicYear: String(2026 - i),
        status: i === 2 ? 'ARCHIVED' : 'ACTIVE',
      })),
    });
    await db.teacher.create({
      data: { teacherCode: randomUUID(), userId: users[1].id, classes: { create: { classId: current } } },
    });
    const other = await db.student.create({
      data: { userId: users[3].id, studentCode: 'ST-' + schoolDateKey().slice(0, 4) + '-007', classId: previous },
    });
    const input = {
      firstName: 'Aye',
      lastName: 'Mon Lwin',
      preferredName: 'May',
      email: 'aye@example.test',
      classId: current,
      guardianEmail: 'family@example.test',
      dateOfBirth: '2009-01-02',
      medicalInformation: 'private',
      identityNumber: 'secret',
      guardianRelationship: 'Parent',
      emergencyContactName: 'Ma',
      allergies: 'milk',
      previousSchool: 'Example',
    };
    const created = await request(admin, '', 'POST', input);
    assert.equal(created.status, 201, JSON.stringify(created.data.error));
    const id = created.data.id;
    const path = '/' + id;
    await t.test(
      'status changes preserve class, health, date of birth, contacts and account details',
      async () => {
        const before = await db.student.findUniqueOrThrow({ where: { id } });
        const result = await request(admin, path, 'PUT', { status: 'DROPPED' });
        assert.equal(result.status, 200);
        const after = await db.student.findUniqueOrThrow({ where: { id } });
        assert.deepEqual(after, { ...before, status: 'DROPPED', updatedAt: after.updatedAt });
        assert.equal(result.data.user.lastName, input.lastName);
        assert.equal(result.data.user.passwordHash, undefined);
        assert.equal((await request(admin, path, 'PUT', { status: 'ACTIVE' })).status, 200);
      },
    );
    await t.test('limited directory data and teacher class boundaries', async () => {
      const list = await request(teacher);
      assert.deepEqual(
        list.data.map((row: any) => row.id),
        [id],
      );
      for (const token of [admin, teacher, staff]) {
        const entry = (await request(token)).data.find((r: any) => r.id === id);
        for (const field of [
          'guardianEmail',
          'identityNumber',
          'medicalInformation',
          'emergencyContactName',
          'allergies',
        ])
          assert.ok(!(field in entry));
      }
      assert.equal((await request(teacher, '/' + other.id)).status, 403);
      assert.equal((await request(student)).status, 403);
      assert.equal((await request(teacher, path, 'PUT', { status: 'DROPPED' })).status, 403);
    });
    await t.test('invalid dates, conflicts and archived classes reject the whole change', async () => {
      for (const patch of [
        { status: 'unknown' },
        { dateOfBirth: '2026-02-29' },
        { dateOfBirth: '2999-01-01' },
        { classId: archived },
        { email: '' },
        { firstName: ' ' },
      ])
        assert.equal((await request(admin, path, 'PUT', patch)).status, 400);
      const conflict = await request(admin, path, 'PUT', { firstName: 'changed', studentCode: other.studentCode });
      assert.equal(conflict.status, 409);
      assert.equal((await request(admin, path)).data.user.firstName, input.firstName);
    });
    await t.test(
      'generated IDs follow the highest suffix and concurrent enrollments get different IDs',
      async () => {
        assert.equal(created.data.studentCode, other.studentCode.replace('007', '008'));
        const results = await Promise.all(
          [1, 2].map((n) =>
            request(admin, '', 'POST', { ...input, email: n + '@example.test', dateOfBirth: null, classId: null }),
          ),
        );
        assert.deepEqual(
          results.map((r) => r.status),
          [201, 201],
        );
        assert.equal(new Set(results.map((r) => r.data.studentCode)).size, 2);
      },
    );
    await t.test('imports retain statuses, reject invalid rows and distinguish academic years', async () => {
      const rows = [
        {},
        { academicYear: '2026', status: 'on_leave' },
        { dateOfBirth: '2008-02-31' },
        { boardingType: 'BAD' },
        { status: 'INVALID' },
        { academicYear: '2024' },
      ].map((details, i) => ({
        firstName: 'Test',
        lastName: 'Import',
        studentCode: 'CSV-' + i,
        email: 'csv' + i + '@example.test',
        className: 'Foundation',
        ...details,
      }));
      const result = await request(admin, '/import', 'POST', { rows });
      assert.equal(result.data.createdCount, 1);
      assert.deepEqual(
        result.data.errors.map((e: any) => e.row),
        [2, 4, 5, 6, 7],
      );
      const row = await db.student.findUniqueOrThrow({ where: { studentCode: 'CSV-1' } });
      assert.equal(row.status, 'ON_LEAVE');
      assert.equal(row.classId, current);
    });
    await t.test('partial payments, waived fees and pending exam assignments match the student', async () => {
      const date = new Date();
      await db.feePayment.createMany({
        data: [
          { studentId: id, dueDate: date, amount: 77.25, paidAmount: 21.1, status: 'PARTIAL' },
          { studentId: id, dueDate: date, amount: 99, status: 'WAIVED' },
        ],
      });
      const subject = await db.subject.create({ data: { name: 'Science', code: randomUUID() } });
      for (const title of ['Upcoming', 'Draft', 'Other', 'Closed', 'Assigned']) {
        await db.exam.create({
          data: {
            title,
            date,
            type: 'QUIZ',
            classId: title === 'Assigned' ? previous : current,
            subjectId: subject.id,
            status: ['Closed', 'Draft'].includes(title) ? title.toUpperCase() : 'PUBLISHED',
            assignments:
              title === 'Other' || title === 'Assigned'
                ? { create: { studentId: title === 'Other' ? other.id : id } }
                : undefined,
          },
        });
      }
      const profile = await request(admin, path + '/profile-data');
      assert.equal(profile.status, 200);
      assert.deepEqual(profile.data.fees.totals, [
        { currency: 'MYR', totalExpected: 77.25, totalPaid: 21.1, balance: 56.15 },
      ]);
      assert.equal(profile.data.fees.paymentCount, 1);
      assert.deepEqual(profile.data.exams.available.map((e: any) => e.title).sort(), ['Assigned', 'Upcoming']);
      assert.equal((await request(teacher, path + '/profile-data')).data.fees, null);
    });
    await t.test('a profile fetches only its own daily attendance within the teacher’s scope', async () => {
      const date = new Date('2026-03-11');
      await db.attendance.createMany({
        data: [
          { date, recordedById: users[0].id, classId: current, studentId: id, status: 'LATE' },
          { date, recordedById: users[0].id, classId: previous, studentId: other.id, status: 'ABSENT' },
        ],
      });
      const report = async (token: string, target: string) => {
        const response = await fetch(base + '/api/reports/attendance?classId=all&studentId=' + target, {
          headers: { Authorization: 'Bearer ' + token },
        });
        assert.equal(response.status, 200);
        return (await response.json()).rows;
      };
      const rows = await report(admin, id);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].studentId, id);
      assert.equal(rows[0].late, 1);
      assert.deepEqual(await report(teacher, other.id), []);
    });
    await t.test('permanent deletion requires the current student code', async () => {
      const target = await db.student.create({ data: { studentCode: 'DELETE-TEST' } });
      const path = '/' + target.id;
      assert.equal((await request(admin, path, 'PUT', { status: 'ON_LEAVE' })).status, 200);
      assert.equal((await request(admin, path, 'PUT', { firstName: 'Test' })).status, 409);
      assert.equal((await request(admin, path, 'DELETE')).status, 409);
      assert.equal((await request(admin, path, 'DELETE', { studentCode: 'OTHER' })).status, 409);
      assert.equal((await request(teacher, path, 'DELETE', { studentCode: target.studentCode })).status, 403);
      assert.equal((await request(admin, path)).status, 200);
      assert.equal((await request(admin, path, 'DELETE', { studentCode: target.studentCode })).status, 200);
      assert.equal((await request(admin, path)).status, 404);
    });
    await t.test('explicit clears are distinct from omitted fields', async () => {
      const updated = await request(admin, path, 'PUT', { classId: null, dateOfBirth: null, allergies: '' });
      assert.equal(updated.status, 200);
      assert.equal(updated.data.classId, null);
      assert.equal(updated.data.dateOfBirth, null);
      assert.equal(updated.data.allergies, null);
      assert.equal(updated.data.guardianEmail, input.guardianEmail);
    });
  } finally {
    await db.$disconnect();
  }
});
