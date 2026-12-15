import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';

const url = process.env.HOMEWORK_TEST_DATABASE_URL;
const base = process.env.HOMEWORK_TEST_BASE_URL;
const enabled = url && new URL(url).host === '127.0.0.1:55439' && base === 'http://127.0.0.1:5801';

test('promoting a Quest learner to administrator removes learner-only access and invalidates the previous session', { skip: !enabled }, async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
  const password = randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);
  const admin = { id: randomUUID(), email: randomUUID() + '@example.test', role: 'ADMIN' as const };
  const learner = { id: randomUUID(), email: randomUUID() + '@example.test', role: 'STUDENT' as const, isExternalLearner: true };
  const login = async (identifier: string) => {
    const response = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier, password }),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const users = (token: string) => fetch(base + '/api/users', { headers: { Authorization: 'Bearer ' + token } });
  try {
    await db.user.createMany({ data: [admin, learner].map(account => ({
      ...account, firstName: 'Test', lastName: 'Promotion', passwordHash,
    })) });
    const before = await login(learner.email);
    assert.equal((await users(before.token)).status, 403);
    const manager = await login(admin.email);
    const update = await fetch(base + '/api/users/' + learner.id, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + manager.token },
      body: JSON.stringify({ role: 'ADMIN' }),
    });
    assert.equal(update.status, 200);
    assert.equal((await users(before.token)).status, 401);
    const after = await login(learner.email);
    assert.equal(after.user.role, 'ADMIN');
    assert.equal(after.user.isExternalLearner, false);
    assert.equal((await users(after.token)).status, 200);
  } finally {
    await db.user.deleteMany({ where: { id: { in: [admin.id, learner.id] } } });
    await db.$disconnect();
  }
});
