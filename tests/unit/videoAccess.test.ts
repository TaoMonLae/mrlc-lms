import assert from 'node:assert/strict';
import test from 'node:test';
import type { PrismaClient, VideoLesson } from '@prisma/client';
import { canReadVideo, videoCatalogScope, withLessonNames } from '../../videoLearningRoutes';

test('uploaded video access requires a school student record even for a global lesson', async () => {
  const video = { status: 'PUBLISHED', visibility: 'ALL', classId: null } as VideoLesson;
  const actor = { userId: 'learner', role: 'STUDENT' };
  const prisma = { student: { findUnique: async () => null } } as unknown as PrismaClient;
  assert.equal(await canReadVideo(prisma, actor, video), false);
  assert.equal(await videoCatalogScope(prisma, actor), null);
  assert.equal(await videoCatalogScope(prisma, { ...actor, role: 'LIBRARIAN' }), null);
});

test('uploaded video access follows publication and class membership', async () => {
  const prisma = { student: { findUnique: async () => ({ classId: 'class-a' }) } } as unknown as PrismaClient;
  const actor = { userId: 'student', role: 'STUDENT' };
  const video = { status: 'PUBLISHED', visibility: 'STUDENTS', classId: 'class-a' } as VideoLesson;
  assert.equal(await canReadVideo(prisma, actor, video), true);
  assert.equal(await canReadVideo(prisma, actor, { ...video, classId: 'class-b' }), false);
  assert.equal(await canReadVideo(prisma, actor, { ...video, status: 'DRAFT' }), false);
  assert.deepEqual(await videoCatalogScope(prisma, actor), {
    status: 'PUBLISHED', visibility: { in: ['ALL', 'STUDENTS'] }, OR: [{ classId: null }, { classId: 'class-a' }],
  });
});

test('video labels batch duplicate references and leave missing names unset', async () => {
  const lookups: string[][] = [];
  const findMany = async ({ where }: { where: { id: { in: string[] } } }) => {
    lookups.push(where.id.in);
    return [{ id: 's', name: 'Science' }];
  };
  const prisma = { class: { findMany }, subject: { findMany } } as unknown as PrismaClient;
  const video = { classId: 'removed', subjectId: 's' } as VideoLesson;
  const labels = await withLessonNames(prisma, [video, video]);
  assert.deepEqual(lookups, [['removed'], ['s']]);
  assert.equal(labels[0].className, null);
  assert.equal(labels[1].subjectName, 'Science');
});
