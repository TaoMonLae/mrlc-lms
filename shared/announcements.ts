import { z } from 'zod';
import { isDateOnlyKey, schoolDayStart } from './schoolTime';

const fields = z.object({
  title: z.string().trim().min(5, 'Use at least 5 characters for the title.').max(100),
  body: z.string().trim().min(10, 'Use at least 10 characters for the message.').max(2000),
  audience: z.enum(['ALL', 'TEACHERS', 'STUDENTS', 'CLASS']),
  classId: z.string().trim().optional(),
  pinned: z.boolean(),
  expiresAt: z.string().optional(),
});

function hasClass(input: { audience?: string; classId?: string | null }) {
  return input.audience !== 'CLASS' || Boolean(input.classId);
}

const missingClass = { message: 'Choose a class for this announcement.', path: ['classId'] };

export const announcementFormSchema = fields
  .refine(hasClass, missingClass)
  .refine(input => !input.expiresAt || isDateOnlyKey(input.expiresAt), {
    message: 'Choose a valid date.', path: ['expiresAt'],
  });

export type AnnouncementFormValues = z.infer<typeof announcementFormSchema>;

const writeFields = fields.extend({
  classId: z.string().trim().nullish(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
  expiresAt: z.union([z.string().datetime({ offset: true }), z.string().refine(isDateOnlyKey), z.literal('')]).nullish(),
});

export const createAnnouncement = writeFields.extend({
  audience: fields.shape.audience.default('ALL'),
  pinned: fields.shape.pinned.default(false),
}).refine(hasClass, missingClass);

export const changeAnnouncement = writeFields.partial()
  .refine(input => Object.keys(input).length > 0, 'Provide at least one change.');

export function announcementExpiry(value: string | null | undefined) {
  if (!value) return null;
  const start = schoolDayStart(value);
  return start ? new Date(start.getTime() + 86400000 - 1) : new Date(value);
}
