import { Link, useLocation, useParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRequest } from '../../hooks/useRequest';
import { studentName } from './studentDirectory';
import StudentForm, { type StudentFormRecord } from './StudentForm';

export default function StudentEdit() {
  const { id } = useParams();
  const { state } = useLocation();
  const { data: student, error, retry } = useRequest<StudentFormRecord>('/api/students/' + id);
  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <header>
        <Button
          variant="ghost"
          className="-ml-3 mb-2 text-muted-foreground"
          render={<Link to={error ? '/students' : '/students/' + id} state={state} />}
          nativeButton={false}
        >
          <ArrowLeft />
          {error ? 'Back to Students' : 'Back to profile'}
        </Button>
        <h1 className="text-2xl font-bold">Edit student</h1>
        {student && (
          <p className="mt-1 text-sm text-muted-foreground">
            {studentName(student)} · {student.studentCode}
          </p>
        )}
      </header>
      {error ? (
        <div role="alert" className="space-y-3">
          <p>Couldn’t load student details. {error}</p>
          <Button variant="outline" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : student ? (
        <StudentForm initialData={student} key={id} isEdit />
      ) : (
        <p role="status">Loading student details…</p>
      )}
    </div>
  );
}
