import { Link, useLocation } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import StudentForm from './StudentForm';

export default function StudentNew() {
  const { state } = useLocation();
  return (
    <div className="space-y-6 max-w-[1200px] mx-auto">
      <div>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3 mb-2 text-muted-foreground hover:text-foreground"
          render={<Link to="/students" state={state} />}
          nativeButton={false}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Students
        </Button>
        <h1 className="text-2xl font-bold text-foreground">Add student</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Add a name and email or student ID to create a school account.
        </p>
      </div>

      <StudentForm />
    </div>
  );
}
