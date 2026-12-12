import { z } from 'zod';
import { STUDENT_COUNCIL_ROLES } from '../shared/studentCouncil';
import { isDateOnlyKey, schoolDateKey } from '../shared/schoolTime';
import { studentGenders, studentStatuses } from '../shared/studentRecords';

const required = z.string().trim().min(1, 'is required');
const optional = z
  .string()
  .trim()
  .nullish()
  .transform((value) => (value === '' ? null : value));
const email = z.string().trim().email('must be a valid email');
const date = z
  .union([z.iso.date(), z.iso.datetime()])
  .refine((value) => isDateOnlyKey(value.slice(0, 10)), 'Enter a real calendar date')
  .transform((value) => new Date(value));
const fields = z.object({
  firstName: required,
  lastName: required,
  email,
  studentCode: required,
  preferredName: optional,
  dateOfBirth: date
    .refine((value) => schoolDateKey(value) <= schoolDateKey(), 'Date of birth cannot be in the future')
    .nullish(),
  enrollmentDate: date.optional(),
  gender: z.enum(studentGenders).nullish(),
  guardianName: optional,
  guardianRelationship: optional,
  guardianPhone: optional,
  guardianEmail: z.union([email, z.literal('').transform(() => null)]).nullish(),
  contactNumber: optional,
  country: optional,
  identityType: optional,
  identityNumber: optional,
  legalDocumentationStatus: optional,
  address: optional,
  emergencyContact: optional,
  emergencyContactName: optional,
  emergencyContactPhone: optional,
  emergencyContactRelationship: optional,
  previousSchool: optional,
  previousEducationLevel: optional,
  educationLevel: optional,
  medicalInformation: optional,
  allergies: optional,
  notes: optional,
  classId: optional,
  status: z.enum(studentStatuses).optional(),
  boardingType: z.enum(['DAY', 'BOARDING']).optional(),
  studentCouncilRole: z.enum(STUDENT_COUNCIL_ROLES).nullish(),
});
export const studentCreate = fields.extend({ studentCode: z.string().trim().optional() });
export const studentUpdate = fields
  .partial()
  .refine((input) => Object.keys(input).length > 0, 'Choose a field to update');

export function studentWriteError(err: unknown) {
  const error = err as {
    http?: number;
    code?: string;
    message?: string;
    meta?: { target?: string; driverAdapterError?: { cause?: { constraint?: { fields?: string[] } } } };
  };
  if (error?.http === 400) return { status: 400, error: error.message };
  if (error?.code === 'P2025') return { status: 404, error: 'Student no longer exists.' };
  if (error?.code !== 'P2002') return null;
  const keys = String(error.meta?.target ?? error.meta?.driverAdapterError?.cause?.constraint?.fields ?? '');
  return {
    status: 409,
    error: keys.includes('studentCode')
      ? 'That student ID is already in use.'
      : keys.includes('email')
        ? 'A user account with that email already exists.'
        : 'That student ID or email is already in use.',
  };
}
