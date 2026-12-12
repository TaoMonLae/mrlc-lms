import { schoolDateKey, isDateOnlyKey } from './schoolTime';

export const studentStatuses = ['ACTIVE', 'ON_LEAVE', 'INACTIVE', 'GRADUATED', 'DROPPED'] as const;
export const studentGenders = ['MALE', 'FEMALE', 'OTHER'] as const;

export type StudentClass = { id: string; name: string; academicYear?: string; level?: string; status?: string };

export function studentClassLabels(classes: StudentClass[]) {
  const labels = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const item of classes) {
    const label = [item.name, item.academicYear].filter(Boolean).join(' · ');
    labels.set(item.id, label);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  for (const item of classes) {
    const label = labels.get(item.id)!;
    if (counts.get(label)! > 1)
      labels.set(item.id, [label, item.level, item.id.slice(0, 6)].filter(Boolean).join(' · '));
  }
  return labels;
}

export function studentCsvIssue(row: Record<string, string>) {
  const missing = ['firstName', 'lastName', 'email'].filter((key) => !row[key]?.trim());
  if (!row.studentCode?.trim() && !row.studentId?.trim()) missing.unshift('studentCode');
  if (missing.length) return 'Missing ' + missing.join(', ');
  const dob = row.dateOfBirth?.trim();
  if (dob && (!isDateOnlyKey(dob) || dob > schoolDateKey()))
    return 'Enter a real date of birth in YYYY-MM-DD format, no later than today.';
  const status = row.status?.trim().toUpperCase();
  if (status && !studentStatuses.some((s) => s === status))
    return 'Use one of these statuses – ' + studentStatuses.join(', ');
  const gender = row.gender?.trim().toUpperCase();
  if (gender && !studentGenders.some((g) => g === gender)) return 'Use MALE, FEMALE, OTHER or leave gender blank.';
  const boarding = row.boardingType?.trim().toUpperCase();
  if (boarding && boarding !== 'DAY' && boarding !== 'BOARDING') return 'Use DAY or BOARDING for residence.';
  if (row.password?.trim() && row.password.trim().length < 6)
    return 'Use a password of at least 6 characters or leave it blank.';
  return null;
}
