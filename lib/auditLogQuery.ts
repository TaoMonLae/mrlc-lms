import { schoolDayStart } from "../shared/schoolTime";

export const AUDIT_PAGE_SIZES = [25, 50, 100] as const;
export const AUDIT_EXPORT_LIMIT = 20000;
const SEVERITIES = new Set(["INFO", "SUCCESS", "WARNING", "DANGER"]);

export type AuditLogFilters = {
  page: number;
  pageSize: number;
  where: Record<string, any>;
};

const text = (value: unknown, max = 120) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export function parseAuditLogQuery(query: Record<string, unknown>): AuditLogFilters {
  const requestedSize = Number(query.pageSize);
  const pageSize = (AUDIT_PAGE_SIZES as readonly number[]).includes(requestedSize) ? requestedSize : 50;
  const page = Math.min(100000, Math.max(1, Math.floor(Number(query.page)) || 1));
  const search = text(query.q);
  const entityType = text(query.entityType, 80);
  const action = text(query.action, 80);
  const severity = text(query.severity, 20).toUpperCase();
  const from = schoolDayStart(text(query.from, 10));
  const toStart = schoolDayStart(text(query.to, 10));
  const where: Record<string, any> = {};
  if (entityType) where.entityType = entityType;
  if (action) where.action = action;
  if (SEVERITIES.has(severity)) where.severity = severity;
  if (from || toStart) {
    where.createdAt = {
      ...(from ? { gte: from } : {}),
      ...(toStart ? { lt: new Date(toStart.getTime() + 24 * 60 * 60 * 1000) } : {}),
    };
  }
  if (search) {
    where.OR = [
      { description: { contains: search, mode: "insensitive" } },
      { userName: { contains: search, mode: "insensitive" } },
      { entityId: { contains: search, mode: "insensitive" } },
      { ipAddress: { contains: search, mode: "insensitive" } },
    ];
  }
  return { page, pageSize, where };
}
