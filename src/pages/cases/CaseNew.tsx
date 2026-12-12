import { useApiList } from '../../hooks/useApiList';
import { LoadError } from '../../components/ui/load-error';
import type { StudentOption } from '../../components/StudentLife';
import CaseForm from './CaseForm';

export default function CaseNew() {
  const students = useApiList<StudentOption>('/api/student-life/students');
  if (students.error) return <LoadError title="Students unavailable" message={students.error} onRetry={students.reload} />;
  if (students.loading) return <p role="status">Loading students…</p>;
  return <CaseForm students={students.data} />;
}
