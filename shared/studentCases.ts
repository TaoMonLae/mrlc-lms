import { z } from 'zod';

export const caseStatuses = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export const casePriorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT', 'CRITICAL'] as const;
export const caseCategories = [
  'ATTENDANCE',
  'ACADEMIC',
  'HEALTH',
  'FAMILY',
  'PROTECTION',
  'BEHAVIOR',
  'DOCUMENTATION',
  'OTHER',
];

const fields = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  category: z.string().trim().min(1).nullable(),
  priority: z.enum(casePriorities),
});

export const createCase = fields
  .partial({ category: true, priority: true })
  .extend({ studentId: z.string().trim().min(1) });
export const updateCase = fields.extend({ status: z.enum(caseStatuses), updatedAt: z.string().datetime() });
