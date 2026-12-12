import { studentCouncilRoleLabel } from '../../../shared/studentCouncil';
import { type StudentClass } from '../../../shared/studentRecords';
import { SCHOOL_TIME_ZONE } from '../../../shared/schoolTime';

export interface DirectoryStudent {
  id: string;
  studentCode: string;
  preferredName?: string | null;
  profilePhotoUrl?: string | null;
  classId?: string | null;
  class?: StudentClass | null;
  user?: { firstName: string; lastName: string; profilePhotoUrl?: string | null } | null;
  status?: string | null;
  enrollmentDate?: string | null;
  gender?: string | null;
  studentCouncilRole?: string | null;
}

export function studentName(student: DirectoryStudent) {
  return (
    [student.user?.firstName, student.user?.lastName].filter(Boolean).join(' ') ||
    student.preferredName ||
    student.studentCode
  );
}
export function studentStatus(value?: string | null) {
  if (!value) return 'Not recorded';
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase().replaceAll('_', ' ');
}
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: SCHOOL_TIME_ZONE,
});
export function studentDate(value?: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : 'Not recorded';
}
export const blankFilters = { search: '', classId: '', status: '' };
export function filterStudents(students: DirectoryStudent[], filters: typeof blankFilters) {
  const terms = filters.search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return students.filter((student) => {
    if (filters.classId && (student.classId || student.class?.id || 'none') !== filters.classId) return false;
    if (filters.status && (student.status || 'none') !== filters.status) return false;
    if (!terms.length) return true;
    const values = [
      studentName(student),
      student.preferredName,
      student.studentCode,
      student.class?.name,
      studentCouncilRoleLabel(student.studentCouncilRole),
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => values.includes(term));
  });
}
