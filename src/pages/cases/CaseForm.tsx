import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { caseCategories, caseStatuses, casePriorities } from '../../../shared/studentCases';
import { LifeSelect, readable, studentLabel, type StudentOption } from '../../components/StudentLife';
import { apiSend } from '../../lib/api';

export type CaseRecord = {
  id: string;
  student: StudentOption;
  title: string;
  description: string;
  priority: string;
  category: string | null;
  status: string;
  updatedAt: string;
  createdAt: string;
};

export default function CaseForm({ record, students = [] }: { record?: CaseRecord; students?: StudentOption[] }) {
  const navigate = useNavigate();
  const [studentId, setStudentId] = useState('');
  const [category, setCategory] = useState(record ? record.category || '' : 'BEHAVIOR');
  const [priority, setPriority] = useState(record?.priority || 'MEDIUM');
  const [status, setStatus] = useState(record?.status || 'OPEN');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const back = record ? '/cases/' + record.id : '/cases';
  const categories = Array.from(new Set([...caseCategories, category])).filter(Boolean);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const title = String(data.get('title') || '').trim();
    const description = String(data.get('description') || '').trim();
    if (title.length < 5 || description.length < 10) {
      setError('Enter at least 5 characters for the title and 10 for the description.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const fields = { title, description, priority, category: category || null };
      const saved = record
        ? await apiSend<CaseRecord>('/api/cases/' + record.id, 'PATCH', {
            ...fields,
            status,
            updatedAt: record.updatedAt,
          })
        : await apiSend<CaseRecord>('/api/cases', 'POST', { ...fields, studentId });
      toast.success(record ? 'Case updated' : 'Case created');
      navigate('/cases/' + saved.id, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this case. Try again.');
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-12">
      <Link
        className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline"
        to={back}
      >
        <ArrowLeft className="size-4" />
        {record ? 'Back to Case' : 'Back to Cases'}
      </Link>
      <header>
        <h1 className="text-2xl font-bold tracking-tight">{record ? 'Edit Case' : 'Open New Case'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {record ? studentLabel(record.student) : 'Record a student support or protection concern.'}
        </p>
      </header>
      <form onSubmit={submit} className="rounded-lg border bg-card p-4 sm:p-6">
        <fieldset className="grid min-w-0 gap-5 sm:grid-cols-2" disabled={saving}>
          <div className="sm:col-span-2">
            {record ? (
              <LifeSelect label="Case status" value={status} onChange={setStatus} required>
                {caseStatuses.map((value) => (
                  <option key={value} value={value}>
                    {readable(value)}
                  </option>
                ))}
              </LifeSelect>
            ) : (
              <LifeSelect label="Student" value={studentId} onChange={setStudentId} required>
                <option value="">{students.length ? 'Choose a student' : 'No students available'}</option>
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {studentLabel(student)}
                  </option>
                ))}
              </LifeSelect>
            )}
          </div>
          <label className="space-y-1.5 text-sm font-medium sm:col-span-2">
            Case title *
            <Input className="mt-1.5" required minLength={5} name="title" defaultValue={record?.title} />
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            Description *
            <Textarea
              className="mt-1.5 min-h-32"
              required
              minLength={10}
              name="description"
              defaultValue={record?.description}
            />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">
              Record what happened, when, and who was present. Keep observations factual.
            </span>
          </label>
          <LifeSelect
            label="Case type"
            value={category}
            onChange={(value) => {
              setCategory(value);
              if (value === 'PROTECTION') setPriority('URGENT');
            }}
          >
            {record && !record.category && <option value="">Uncategorized</option>}
            {categories.map((value) => (
              <option key={value} value={value}>
                {readable(value)}
              </option>
            ))}
          </LifeSelect>
          <LifeSelect label="Priority" value={priority} onChange={setPriority}>
            {casePriorities.map((value) => (
              <option key={value} value={value}>
                {readable(value)}
              </option>
            ))}
          </LifeSelect>
          {category === 'PROTECTION' && (
            <p
              role="status"
              className="rounded-md bg-warning/10 p-3 text-sm font-medium text-warning sm:col-span-2"
            >
              Saving this case does not alert safeguarding leads. Contact the designated lead directly.
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive sm:col-span-2">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t pt-4 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => navigate(back)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!record && !students.length}>
              <Save />
              {saving ? 'Saving…' : record ? 'Save Changes' : 'Create Case'}
            </Button>
          </div>
        </fieldset>
      </form>
    </div>
  );
}
