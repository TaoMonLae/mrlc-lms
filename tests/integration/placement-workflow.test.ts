import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { signSessionToken } from './sessionToken';

const url = process.env.PLACEMENT_TEST_DATABASE_URL;
const base = process.env.PLACEMENT_TEST_BASE_URL;
const secret = process.env.PLACEMENT_TEST_SECRET;
const enabled =
  /^postgresql:\/\/[^/]+@127\.0\.0\.1:55436\/placement_tmp_\d+$/.test(url ?? '') &&
  base === 'http://127.0.0.1:5892' &&
  secret;

test('placement review and question bank', { skip: !enabled }, async (t) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
  const user = {
    id: randomUUID(),
    firstName: 'Admin',
    lastName: 'Reviewer',
    email: randomUUID() + '@example.test',
    role: 'ADMIN' as const,
    isActive: true,
  };
  try {
    await db.user.create({ data: user });
    const token = await signSessionToken(
      db,
      secret!,
      { userId: user.id, role: user.role, email: user.email },
      300,
    );
    const request = async (path: string, method = 'GET', body?: object) => {
      const response = await fetch(base + '/api/placement-' + path, {
        method,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = response.headers.get('Content-Type')?.includes('text/csv')
        ? await response.text()
        : await response.json();
      return { status: response.status, data };
    };
    const attempts = Array.from({ length: 503 }, (_, i) => ({
      id: randomUUID(),
      referenceNo: 'TEST-' + i,
      formId: i === 0 ? 'A' : 'B',
      fullName: i === 0 ? 'Learner_1' : 'Learner ' + i,
      contactNumber: '123456789',
      contactKey: 'test-' + i,
      email: 'applicant' + i + '@example.test',
      submittedAt: new Date(Date.parse('2026-12-12T15:59:59Z') + 1000 * i),
      answers: {},
      sectionScores: [],
      totalCorrect: 0,
      totalQuestions: 12,
      recommendedLevel: 'PRE_GED',
      testVersion: 'fixture',
      status: i === 1 ? 'ARCHIVED' : 'NEW',
    }));
    await db.placementTestSubmission.createMany({ data: attempts });
    await t.test(
      'filters, pagination and export agree at school midnight and treat underscores literally',
      async () => {
        const page = await request('tests?page=11');
        assert.equal(page.status, 200);
        assert.equal(page.data.total, 502);
        assert.equal(page.data.items.length, 2);
        assert.equal(page.data.items[1].id, attempts[0].id);
        assert.deepEqual(page.data.forms, ['A', 'B']);
        const date = await request('tests?to=2026-12-12');
        assert.equal(date.data.total, 1);
        assert.deepEqual(date.data.counts, { NEW: 1 });
        assert.deepEqual(date.data.forms, ['A', 'B']);
        assert.equal((await request('tests?q=Learner_1')).data.total, 1);
        const csv = await request('tests/export.csv?to=2026-12-12');
        assert.equal(csv.data.split('\r\n').length, 2);
        assert.match(csv.data, /Learner_1/);
        assert.equal((await request('tests?to=2026-02-30')).status, 400);
        assert.equal((await request('tests/export.csv?from=2026-12-14&to=2026-12-12')).status, 400);
        assert.equal((await request('tests?status=unknown')).status, 400);
      },
    );
    const path = 'tests/' + attempts[0].id;
    await t.test('stale reviews never overwrite newer decisions, and duplicate sends queue once', async () => {
      const before = await request(path);
      assert.equal((await request(path + '/admission', 'POST')).status, 400);
      const saved = await request(path, 'PATCH', { expectedUpdatedAt: before.data.updatedAt, finalLevel: 'GED' });
      assert.equal(saved.status, 200);
      assert.equal(saved.data.status, 'REVIEWED');
      assert.equal(
        (await request(path, 'PATCH', { expectedUpdatedAt: before.data.updatedAt, finalLevel: 'PRE_GED' })).status,
        409,
      );
      assert.equal(
        (await request(path + '/email-decision', 'POST', { expectedUpdatedAt: before.data.updatedAt })).status,
        409,
      );
      assert.equal(
        (await request(path + '/archive', 'POST', { archived: true, expectedUpdatedAt: before.data.updatedAt }))
          .status,
        409,
      );
      const latest = await request(path);
      const send = () => request(path + '/email-decision', 'POST', { expectedUpdatedAt: latest.data.updatedAt });
      const sent = await Promise.all([send(), send()]);
      assert.deepEqual(sent.map((r) => r.status).sort(), [202, 409]);
      assert.equal(await db.emailOutbox.count({ where: { toEmail: attempts[0].email } }), 1);
      const bulk = await request('tests/bulk', 'POST', {
        action: 'email-results',
        ids: attempts.slice(0, 3).map((a) => a.id),
      });
      assert.equal(bulk.data.sent, 0);
      assert.equal(bulk.data.skipped.length, 3);
    });
    await t.test('simultaneous admission conversions create one linked application', async () => {
      const create = () => request(path + '/admission', 'POST');
      const applications = await Promise.all([create(), create()]);
      assert.deepEqual(applications.map((r) => r.status).sort(), [201, 409]);
      assert.equal(await db.admissionApplication.count({ where: { email: attempts[0].email } }), 1);
    });
    await t.test('settings accept valid edits, reject stale values and validate the date token', async () => {
      const { data } = await request('settings');
      const patch = {
        isOpen: true,
        timeLimitMinutes: 65,
        foundationMastery: 65,
        preGedMastery: 65,
        gedMastery: 65,
        retakeWaitDays: 14,
        expectedUpdatedAt: data.updatedAt,
      };
      assert.equal((await request('settings', 'PUT', patch)).status, 200);
      assert.equal((await request('settings', 'PUT', patch)).status, 409);
      assert.equal((await request('settings', 'PUT', { ...patch, expectedUpdatedAt: 'invalid' })).status, 400);
      assert.equal((await request('settings')).data.timeLimitMinutes, 65);
    });
    await t.test('question and passage editors reject duplicate choices and stale writes', async () => {
      const form = await request('bank/forms', 'POST', {});
      const path = 'bank/forms/' + form.data.id;
      const item = {
        section: 'RLA',
        band: 'GED',
        skill: 'Words',
        prompt: 'Select a word',
        options: ['one', 'two'],
        answer: 0,
      };
      const bad = await request(path + '/questions', 'POST', { ...item, options: ['one', 'one '] });
      assert.equal(bad.status, 400);
      const question = await request(path + '/questions', 'POST', item);
      const passage = await request(path + '/passages', 'POST', {
        title: 'A story',
        body: ['A short paragraph.'],
      });
      const edit = () =>
        request('bank/questions/' + question.data.id, 'PATCH', {
          ...item,
          prompt: 'A new word',
          expectedUpdatedAt: question.data.updatedAt,
        });
      const change = () =>
        request('bank/passages/' + passage.data.id, 'PATCH', {
          title: 'Updated story',
          body: ['A paragraph.'],
          expectedUpdatedAt: passage.data.updatedAt,
        });
      const writes = await Promise.all([edit(), edit(), change(), change()]);
      assert.deepEqual(writes.map((r) => r.status).sort(), [200, 200, 409, 409]);
    });
    await t.test('moving an active question skips retired siblings when they are hidden', async () => {
      const form = await request('bank/forms', 'POST', {});
      const ids: string[] = [];
      for (const [i, active] of [true, false, true].entries()) {
        const item = await request('bank/forms/' + form.data.id + '/questions', 'POST', {
          section: 'RLA',
          band: 'GED',
          skill: 'Words',
          prompt: 'Question ' + i,
          options: ['one', 'two'],
          answer: 0,
          active,
        });
        assert.equal(item.status, 201);
        ids.push(item.data.id);
      }
      assert.equal(
        (await request('bank/questions/' + ids[0] + '/move', 'POST', { direction: 'down', includeRetired: false }))
          .status,
        200,
      );
      const after = await request('bank/forms/' + form.data.id);
      assert.deepEqual(
        after.data.questions.map((q: { id: string }) => q.id),
        [ids[2], ids[1], ids[0]],
      );
    });
  } finally {
    await db.$disconnect();
  }
});
