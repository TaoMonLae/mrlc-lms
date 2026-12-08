import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAuditLogQuery } from '../../lib/auditLogQuery';
import { schoolDayStart } from '../../shared/schoolTime';

test('school day start is Kuala Lumpur midnight', () => {
  assert.equal(schoolDayStart('2026-12-08')?.toISOString(), '2026-12-07T16:00:00.000Z');
  assert.equal(schoolDayStart('2026-02-30'), null);
  assert.equal(schoolDayStart('2026-03-08', 'America/New_York')?.toISOString(), '2026-03-08T05:00:00.000Z');
  assert.equal(schoolDayStart('2026-03-09', 'America/New_York')?.toISOString(), '2026-03-09T04:00:00.000Z');
});

test('audit query defaults to the first page of 50 with no filters', () => {
  assert.deepEqual(parseAuditLogQuery({}), { page: 1, pageSize: 50, where: {} });
});

test('audit query rejects odd page sizes and negative pages', () => {
  const parsed = parseAuditLogQuery({ page: '-4', pageSize: '5000' });
  assert.equal(parsed.page, 1);
  assert.equal(parsed.pageSize, 50);
  assert.equal(parseAuditLogQuery({ pageSize: '100', page: '3' }).pageSize, 100);
});

test('audit query date range covers whole school days', () => {
  const { where } = parseAuditLogQuery({ from: '2026-12-01', to: '2026-12-08' });
  assert.equal(where.createdAt.gte.toISOString(), '2026-11-30T16:00:00.000Z');
  assert.equal(where.createdAt.lt.toISOString(), '2026-12-08T16:00:00.000Z');
});

test('audit query applies known filters and ignores unknown severities', () => {
  const { where } = parseAuditLogQuery({ entityType: 'ADMISSION', action: 'CREATE', severity: 'loud', q: ' passport ' });
  assert.equal(where.entityType, 'ADMISSION');
  assert.equal(where.action, 'CREATE');
  assert.equal(where.severity, undefined);
  assert.equal(where.OR[0].description.contains, 'passport');
  assert.equal(parseAuditLogQuery({ severity: 'danger' }).where.severity, 'DANGER');
});
