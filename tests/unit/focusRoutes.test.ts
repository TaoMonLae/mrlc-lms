import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { registerFocusRoutes } from '../../focusRoutes';

const student = 'STUDENT:student:login-1';
const teacher = 'TEACHER:assigned-teacher:staff-2';
const admin = 'ADMIN:admin:staff-3';

function setup() {
  const sessions = new Map<string, any>();
  const events: any[] = [];
  const find = (where: any) => {
    const row = where.authSessionId
      ? [...sessions.values()].find((session) => session.authSessionId === where.authSessionId)
      : sessions.get(where.id);
    if (!row || (where.studentUserId && row.studentUserId !== where.studentUserId)) return null;
    const teacherId = where.student?.studentProfile?.class.teachers.some.teacher.userId;
    if (teacherId && teacherId !== 'assigned-teacher') return null;
    return row;
  };
  const db: any = {
    $transaction: async (run: (tx: any) => Promise<unknown>) => run(db),
    $queryRaw: async (_sql: TemplateStringsArray, first: string, second?: string | Date) => {
      if (!second) return [{ id: first }];
      if (second instanceof Date) return [...sessions.values()].filter(row => row.studentUserId === first && !row.releasedAt && row.endsAt > second);
      return [find({ authSessionId: first, studentUserId: second })];
    },
    focusSession: {
      findUnique: async ({ where }: any) => find(where),
      create: async ({ data }: any) => {
        const row = {
          id: `focus-${sessions.size + 1}`, releasedAt: null, releaseRequestedAt: null, lastHeartbeatAt: null,
          isFocused: true, isFullscreen: false, presentationMode: 'BROWSER', ...data,
        };
        sessions.set(row.id, row);
        return row;
      },
      update: async ({ where, data }: any) => Object.assign(sessions.get(where.id), data),
      updateManyAndReturn: async ({ where, data }: any) => {
        const row = find(where);
        if (!row || row.releasedAt !== where.releasedAt || row.releaseRequestedAt !== where.releaseRequestedAt
          || row.endsAt !== where.endsAt.equals || row.endsAt <= where.endsAt.gt) return [];
        return [Object.assign(row, data)];
      },
    },
    focusEvent: { create: async ({ data }: any) => { events.push(data); }, createMany: async ({ data }: any) => { events.push(...data); } },
    user: { findUnique: async () => null },
  };
  const app = express();
  app.use(express.json());
  registerFocusRoutes(app, db, (_req, _res, next) => next(), 'test-watch-secret');
  async function send(path: string, user: string, body?: unknown, id?: string, method = 'POST') {
    const route = (app as any)._router.stack.find((layer: any) => layer.route?.path === '/api/focus/' + path && layer.route.methods[method.toLowerCase()])?.route;
    assert.ok(route, `route ${method} ${path} exists`);
    const [role, userId, sessionId, external] = user.split(':');
    const req: any = { body, params: id ? { id } : {}, user: { role, userId, sessionId, externalLearner: Boolean(external) } };
    const res: any = { statusCode: 200, data: undefined, status(code: number) { this.statusCode = code; return this; }, json(value: unknown) { this.data = value; return this; } };
    for (const layer of route.stack) {
      if (res.data !== undefined) break;
      await layer.handle(req, res, (error?: Error) => { if (error) throw error; });
    }
    return res;
  }
  const time = (id: string, body: unknown, actor = teacher) => send('sessions/:id/time', actor, body, id, 'PATCH');
  return { sessions, events, send, time };
}

test('another login resumes the same period and watch token without allowing a stale login to send updates', async () => {
  const { send, sessions, events, time } = setup();
  const secondLogin = 'STUDENT:student:login-2';
  const first = (await send('session', student)).data;
  const second = (await send('session', secondLogin)).data;
  assert.equal(second.id, first.id);
  assert.equal(second.endsAt, first.endsAt);
  assert.equal(second.lastHeartbeatAt, null);
  assert.equal(sessions.size, 1);
  assert.equal((await send('watch', '', { sessionId: first.id, token: '0'.repeat(64) })).statusCode, 403);
  assert.equal((await send('release-request', student)).statusCode, 404);
  assert.equal((await send('session', 'STUDENT:other:login-2', undefined, undefined, 'GET')).data, null);
  assert.equal((await send('session', 'STUDENT:other:login-2')).statusCode, 403);
  const webApp = await send('heartbeat', secondLogin, { focused: true, fullscreen: false, presentationMode: 'WEB_APP' });
  assert.equal(webApp.data.presentationMode, 'WEB_APP');
  assert.equal(webApp.data.isFullscreen, false);
  assert.ok(webApp.data.lastHeartbeatAt);
  assert.equal(events.length, 0);
  const fullScreen = await send('heartbeat', secondLogin, { focused: true, fullscreen: true });
  assert.equal(fullScreen.data.presentationMode, 'FULLSCREEN');
  assert.ok(events.some((event) => event.type === 'FULLSCREEN_ENTERED'));

  assert.equal((await time(first.id, { minutesRemaining: 90 }, 'TEACHER:other-teacher:staff-1')).statusCode, 403);
  assert.equal((await time(first.id, { minutesRemaining: 90 })).statusCode, 200);
  assert.equal((await send('release-request', secondLogin)).statusCode, 200);
  assert.equal((await send('sessions/:id/release', secondLogin, undefined, first.id)).statusCode, 403);
  const approved = await send('sessions/:id/release', teacher, undefined, first.id);
  assert.equal(approved.data.status, 'RELEASED');
  assert.equal((await send('watch', '', { sessionId: first.id, token: first.watchToken })).data.status, 'RELEASED');
  assert.ok(events.some((event) => event.type === 'RELEASE_REQUESTED'));
});

test('adjustments preserve exact server end times, reject stale changes and cannot end or overextend a session', async () => {
  const { sessions, events, send, time } = setup();
  const { id, endsAt } = (await send('session', student)).data;
  const current = sessions.get(id);
  const extend = { deltaMinutes: 15, expectedEndsAt: endsAt.toISOString() };
  const result = await time(id, extend);
  assert.equal(result.data.endsAt.getTime(), endsAt.getTime() + 15 * 60_000);
  assert.equal((await time(id, extend)).statusCode, 409);
  const reduced = await time(id, { deltaMinutes: -15, expectedEndsAt: result.data.endsAt.toISOString() });
  assert.equal(reduced.data.endsAt.getTime(), endsAt.getTime());
  for (const body of [{ deltaMinutes: 15 }, { ...extend, deltaMinutes: 10 }, { ...extend, minutesRemaining: 60 }, { minutesRemaining: 0 }, { minutesRemaining: 481 }]) {
    assert.equal((await time(id, body)).statusCode, 400);
  }
  current.endsAt = new Date(Date.now() + 15 * 60_000);
  assert.equal((await time(id, { deltaMinutes: -15, expectedEndsAt: current.endsAt.toISOString() })).statusCode, 409);
  current.endsAt = new Date(Date.now() + 470 * 60_000);
  assert.equal((await time(id, { deltaMinutes: 15, expectedEndsAt: current.endsAt.toISOString() })).statusCode, 409);
  assert.deepEqual(events.map(event => event.type), ['TIME_CHANGED', 'TIME_CHANGED']);
});

test('request handling is idempotent and only the reviewed request can be approved or declined', async () => {
  const { send, events, sessions } = setup();
  const { id, endsAt } = (await send('session', student)).data;
  const release = (expectedReleaseRequestedAt: string | null) =>
    send('sessions/:id/release', admin, { expectedReleaseRequestedAt, expectedEndsAt: endsAt.toISOString() }, id);
  const deny = (expectedReleaseRequestedAt: string | null) =>
    send('sessions/:id/deny', teacher, { expectedReleaseRequestedAt, expectedEndsAt: endsAt.toISOString() }, id);
  assert.equal((await send('sessions/:id/release', admin, { expectedEndsAt: endsAt.toISOString() }, id)).statusCode, 400);
  assert.equal((await deny(null)).statusCode, 409);
  const request = (await send('release-request', student)).data.releaseRequestedAt.toISOString();
  await send('release-request', student);
  assert.equal((await release(null)).statusCode, 409);
  assert.equal((await deny(request)).statusCode, 200);
  assert.equal((await release(request)).statusCode, 409);
  sessions.get(id).releaseRequestedAt = new Date(Date.parse(request) + 1);
  assert.equal((await deny(request)).statusCode, 409);
  assert.equal((await release(request)).statusCode, 409);
  assert.equal((await release(sessions.get(id).releaseRequestedAt.toISOString())).data.status, 'RELEASED');
  assert.equal((await release(null)).statusCode, 409);
  assert.equal((await send('release-request', student)).data.status, 'RELEASED');
  assert.deepEqual(events.map(event => event.type), ['RELEASE_REQUESTED', 'RELEASE_DENIED', 'RELEASE_APPROVED']);
});

test('school role checks and completed sessions block invalid state changes', async () => {
  const { send, sessions, events, time } = setup();
  for (const actor of [student, 'ADMIN:admin:id:external', 'GUARDIAN:guardian:id', 'TEACHER::id']) {
    assert.equal((await send('monitor', actor, undefined, undefined, 'GET')).statusCode, 403);
  }
  assert.equal((await send('session', 'STUDENT:student:id:external')).statusCode, 403);
  assert.equal((await send('session', 'STUDENT:student')).statusCode, 403);
  const { id } = (await send('session', student)).data;
  sessions.get(id).endsAt = new Date(Date.now() - 1);
  assert.equal((await time(id, { minutesRemaining: 30 })).statusCode, 409);
  assert.equal((await send('sessions/:id/release', teacher, {}, id)).statusCode, 409);
  assert.equal((await send('sessions/:id/deny', teacher, {}, id)).statusCode, 409);
  assert.equal((await send('release-request', student)).data.status, 'COMPLETED');
  assert.equal((await send('heartbeat', student, { focused: false, fullscreen: false })).data.status, 'COMPLETED');
  assert.equal(events.length, 0);
});
