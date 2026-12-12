import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';

const dbUrl = process.env.EBOOK_TEST_DATABASE_URL;
const base = process.env.EBOOK_TEST_BASE_URL;
const secret = process.env.EBOOK_TEST_SECRET;
const url = dbUrl && new URL(dbUrl);
const enabled =
  url &&
  url.hostname === '127.0.0.1' &&
  url.port === '55439' &&
  /^\/reading_tmp_\d+$/.test(url.pathname) &&
  base === 'http://127.0.0.1:5895' &&
  secret;

test('e-book progress, permissions and school reporting', { skip: !enabled }, async (t) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl! }) });
  const users = (['TEACHER', 'STUDENT', 'STUDENT', 'STUDENT', 'STUDENT', 'LIBRARIAN', 'STUDENT'] as const).map(
    (role, i) => ({
      id: randomUUID(),
      email: randomUUID() + '@example.test',
      role,
      firstName: 'Test',
      lastName: role + i,
      isActive: i !== 3,
      isExternalLearner: i === 4,
    }),
  );
  const [teacher, reader, other, , , librarian, unstarted] = users;
  const classes = [randomUUID(), randomUUID()];
  const books = Array.from({ length: 16 }, (_, i) => ({
    id: randomUUID(),
    title: 'Reader ' + i,
    fileName: randomUUID() + '.epub',
    format: 'EPUB',
    uploadedById: i === 0 ? teacher.id : librarian.id,
    visibility: i < 2 ? 'STUDENTS' : i === 2 ? 'ALL' : 'TEACHERS_ONLY',
  }));
  const [own, hidden, shared, restricted] = books;
  const login = (user: (typeof users)[number]) =>
    signSessionToken(db, secret!, { userId: user.id, role: user.role, email: user.email }, 300);
  const call = async (token: string, path: string, method = 'GET', body?: object) => {
    const res = await fetch(base + '/api/ebooks' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };
  try {
    await db.user.createMany({ data: users });
    await db.class.createMany({
      data: classes.map((id, i) => ({ id, name: 'Reading ' + i, level: 'GED', academicYear: '2026' })),
    });
    await db.teacher.create({
      data: { teacherCode: randomUUID(), userId: teacher.id, classes: { create: { classId: classes[0] } } },
    });
    await db.student.createMany({
      data: users
        .filter((u) => u.role === 'STUDENT')
        .map((u) => ({ studentCode: randomUUID(), userId: u.id, classId: classes[Number(u === other)] })),
    });
    await db.ebook.createMany({ data: books });
    const [staff, student, manager] = await Promise.all([teacher, reader, librarian].map(login));
    await t.test(
      'student-only uploads remain visible to their teacher and hidden from other teachers',
      async () => {
        const list = await call(staff, '');
        assert.equal(list.status, 200);
        assert.ok(list.data.some((b: any) => b.id === own.id));
        assert.ok(!list.data.some((b: any) => b.id === hidden.id));
        assert.equal((await call(staff, '/' + hidden.id, 'PUT', { title: 'Hidden' })).status, 404);
        assert.equal((await call(staff, '/' + hidden.id, 'DELETE')).status, 404);
        assert.equal(
          (await call(student, '/' + restricted.id + '/progress', 'PUT', { location: '3', percent: 67 })).status,
          404,
        );
        assert.equal((await call(student, '/analytics')).status, 403);
      },
    );
    const bookPath = '/' + shared.id;
    await t.test('coverless books can be edited and preserve their audience', async () => {
      const result = await call(staff, '/' + own.id, 'PUT', {
        title: 'Revised edition',
        coverUrl: null,
        seriesNumber: null,
      });
      assert.equal(result.status, 200, JSON.stringify(result.data));
      assert.equal(result.data.visibility, 'STUDENTS');
      assert.equal(result.data.coverUrl, null);
    });
    await t.test('invalid updates never start books', async () => {
      for (const seconds of [-1, 'abc', 0, 31, 1.5])
        assert.equal((await call(student, bookPath + '/reading-time', 'POST', { seconds })).status, 400);
      for (const percent of [101, -1, 'bad'])
        assert.equal((await call(student, bookPath + '/progress', 'PUT', { location: '1', percent })).status, 400);
      assert.equal(await db.ebookProgress.count({ where: { userId: reader.id } }), 0);
    });
    await t.test(
      'simultaneous updates preserve time, opening count, completion and furthest position',
      async () => {
        const updates = await Promise.all([
          call(student, bookPath + '/reading-time', 'POST', { opened: true, seconds: 0 }),
          call(student, bookPath + '/reading-time', 'POST', { seconds: 10 }),
          ...[92, 15, 22, 97, 0, null].map((percent) =>
            call(student, bookPath + '/progress', 'PUT', { location: 'chapter', percent }),
          ),
        ]);
        for (const result of updates) assert.equal(result.status, 200, JSON.stringify(result.data));
        const saved = await call(student, bookPath + '/progress', 'PUT', { location: 'back', percent: 5 });
        assert.equal(saved.data.percent, 97);
        assert.equal(saved.data.location, 'back');
        const progress = await db.ebookProgress.findFirstOrThrow({ where: { userId: reader.id } });
        assert.ok(progress.completedAt);
        assert.equal(progress.openCount, 1);
        assert.equal(progress.totalReadingSeconds, 10);
        assert.deepEqual((await call(student, '/my/progress')).data, []);
      },
    );
    await t.test(
      'analytics include students with no books and exclude unrelated classes and inactive accounts',
      async () => {
        const report = await call(staff, '/analytics');
        assert.equal(report.status, 200);
        assert.deepEqual(report.data.summary, {
          activeStudents: 1,
          booksStarted: 1,
          booksCompleted: 1,
          totalReadingSeconds: 10,
        });
        assert.deepEqual(report.data.students.map((r: any) => r.userId).sort(), [reader.id, unstarted.id].sort());
        assert.equal((await call(manager, '/analytics')).data.students.length, 3);
      },
    );
    await t.test('restricted items never crowd out available books in the resume list', async () => {
      await db.ebookProgress.createMany({
        data: [own, ...books.slice(3)].map((b, i) => ({
          ebookId: b.id,
          userId: reader.id,
          location: 'chapter',
          percent: 5,
          updatedAt: new Date(2026, 2, 1 + i),
        })),
      });
      assert.equal((await call(student, '/' + restricted.id + '/progress')).data, null);
      assert.deepEqual(
        (await call(student, '/my/progress')).data.map((r: any) => r.ebook.id),
        [own.id],
      );
    });
  } finally {
    const userId = { in: users.map((u) => u.id) };
    await db.ebook.deleteMany({ where: { id: { in: books.map((b) => b.id) } } });
    await db.classTeacher.deleteMany({ where: { classId: { in: classes } } });
    await db.student.deleteMany({ where: { userId } });
    await db.teacher.deleteMany({ where: { userId } });
    await db.class.deleteMany({ where: { id: { in: classes } } });
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
  }
});
