import { useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useRequest } from '../../hooks/useRequest';
import { useApiList } from '../../hooks/useApiList';
import { LoadError } from '../../components/ui/load-error';
import {
  FilterBar,
  ListSearch,
  dateLabel,
  readable,
  studentLabel,
  LifeSelect,
} from '../../components/StudentLife';
import { schoolDateKey } from '../../../shared/schoolTime';
import { apiSend } from '@/src/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

type RiskReason = { code: string; label: string; severity: 'HIGH' | 'MEDIUM' };
type StudentRisk = {
  id: string;
  studentCode: string;
  name: string;
  className: string;
  profilePhotoUrl?: string | null;
  risk: 'HIGH' | 'MEDIUM' | 'LOW';
  score: number;
  reasons: RiskReason[];
  metrics: {
    attendanceRate: number | null;
    missingHomework: number;
    examAverage: number | null;
    developingGed: number;
  };
  activeInterventions: number;
  openCases: number;
};
type Intervention = {
  id: string;
  title: string;
  reason: string;
  priority: string;
  status: string;
  dueDate?: string | null;
  notes?: string | null;
  outcome?: string | null;
  student: {
    id: string;
    studentCode: string;
    user?: { firstName: string; lastName: string } | null;
    class?: { name: string } | null;
  };
  assignedTo?: { id: string; firstName: string; lastName: string; role: string } | null;
};
type Assignee = { id: string; firstName: string; lastName: string; role: string };

const riskClass = { HIGH: 'text-destructive', MEDIUM: 'text-warning', LOW: 'text-muted-foreground' };
const isOpen = (plan: Intervention) => !['COMPLETED', 'CANCELLED'].includes(plan.status);
const percentage = (value: number | null) => (value == null ? '—' : value + '%');
const statuses = ['OPEN', 'IN_PROGRESS', 'MONITORING', 'COMPLETED', 'CANCELLED'];

export default function StudentSuccessHub() {
  const risks = useRequest<{ students: StudentRisk[] }>('/api/student-success');
  const plans = useApiList<Intervention>('/api/interventions');
  const [filter, setFilter] = useState('students');
  const [query, setQuery] = useState('');
  const [updating, setUpdating] = useState('');
  const [selected, setSelected] = useState<StudentRisk | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    reason: '',
    priority: 'MEDIUM',
    assignedToId: '',
    dueDate: '',
    notes: '',
  });

  const people = useRequest<Assignee[]>(
    selected ? '/api/interventions/assignees?studentId=' + encodeURIComponent(selected.id) : undefined,
  );
  const students = risks.data?.students ?? [];
  const today = schoolDateKey();
  const isOverdue = (plan: Intervention) =>
    isOpen(plan) && !!plan.dueDate && schoolDateKey(new Date(plan.dueDate)) < today;
  const search = query.trim().toLowerCase();
  const studentMatches = students.filter((student) =>
    [student.name, student.studentCode, student.className].join(' ').toLowerCase().includes(search),
  );
  const planMatches = plans.data.filter((plan) =>
    [
      studentLabel(plan.student),
      plan.student.class?.name,
      plan.title,
      plan.assignedTo?.firstName,
      plan.assignedTo?.lastName,
    ]
      .join(' ')
      .toLowerCase()
      .includes(search),
  );
  const showPlans = ['plans', 'open', 'overdue'].includes(filter);
  const visibleStudents = studentMatches.filter((student) => filter === 'students' || student.risk === filter);
  const visiblePlans = planMatches.filter(
    (plan) => filter === 'plans' || (filter === 'open' ? isOpen(plan) : isOverdue(plan)),
  );
  const loading = (!risks.data && !risks.error) || plans.loading;
  const load = () => {
    risks.retry();
    plans.reload();
  };
  const openForm = (student: StudentRisk) => {
    setSelected(student);
    setForm({
      title: '',
      reason: student.reasons.map((reason) => reason.label).join('; '),
      priority: student.risk === 'HIGH' ? 'HIGH' : 'MEDIUM',
      assignedToId: '',
      dueDate: '',
      notes: '',
    });
    requestAnimationFrame(() => document.getElementById('plan-title')?.focus());
  };
  const createPlan = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || saving) return;
    setSaving(true);
    try {
      await apiSend('/api/interventions', 'POST', {
        studentId: selected.id,
        ...form,
        assignedToId: form.assignedToId || null,
        dueDate: form.dueDate || null,
      });
      toast.success('Intervention plan created');
      setSelected(null);
      setFilter('plans');
      setQuery('');
      load();
    } catch (error: any) {
      toast.error(error?.message || 'Could not create intervention');
    } finally {
      setSaving(false);
    }
  };
  const updateStatus = async (id: string, status: string) => {
    setUpdating(id);
    try {
      await apiSend(`/api/interventions/${id}`, 'PATCH', { status });
      toast.success('Plan updated');
      load();
    } catch (error: any) {
      toast.error(error?.message || 'Could not update plan');
    } finally {
      setUpdating('');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-14">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Student Success</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review attendance, homework, exams and GED readiness, then plan support.
          </p>
        </div>
        <Button variant="outline" onClick={load} disabled={loading || !!updating || saving}>
          <RefreshCw className={loading ? 'animate-spin motion-reduce:animate-none' : ''} />
          Refresh
        </Button>
      </header>

      {selected && (
        <Card id="intervention-form" className="scroll-mt-24">
          <CardHeader>
            <CardTitle className="text-lg">New plan for {selected.name}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={createPlan}>
              <fieldset disabled={saving} className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="plan-title">Plan title</Label>
                  <Input
                    id="plan-title"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Four-week attendance support"
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="plan-reason">Reason</Label>
                  <Textarea
                    id="plan-reason"
                    required
                    value={form.reason}
                    onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  />
                </div>
                <LifeSelect
                  label="Priority"
                  value={form.priority}
                  onChange={(priority) => setForm({ ...form, priority })}
                >
                  {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((value) => (
                    <option value={value} key={value}>
                      {readable(value)}
                    </option>
                  ))}
                </LifeSelect>
                {people.error ? (
                  <LoadError message={people.error} onRetry={people.retry} />
                ) : (
                  <LifeSelect
                    label="Assigned person"
                    value={form.assignedToId}
                    onChange={(assignedToId) => setForm({ ...form, assignedToId })}
                  >
                    <option value="">{people.data ? 'Unassigned' : 'Loading staff…'}</option>
                    {people.data?.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.firstName} {person.lastName} · {readable(person.role)}
                      </option>
                    ))}
                  </LifeSelect>
                )}
                <div className="space-y-2">
                  <Label htmlFor="plan-due">Review date</Label>
                  <Input
                    id="plan-due"
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="plan-notes">First action</Label>
                  <Input
                    id="plan-notes"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Contact student, arrange support…"
                  />
                </div>
                <div className="flex gap-2 md:col-span-2">
                  <Button type="submit" disabled={saving || (!people.data && !people.error)}>
                    {saving ? 'Saving…' : 'Create plan'}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setSelected(null)}>
                    Cancel
                  </Button>
                </div>
              </fieldset>
            </form>
          </CardContent>
        </Card>
      )}

      <section className="rounded-lg border bg-card" aria-label="Support overview">
        <div className="space-y-3 border-b p-4">
          <ListSearch label="Search by student, class or plan" value={query} onChange={setQuery} />
          <FilterBar
            label="Support views"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'students', label: 'Students', count: risks.data && studentMatches.length },
              {
                value: 'HIGH',
                label: 'High priority',
                count: risks.data && studentMatches.filter((student) => student.risk === 'HIGH').length,
              },
              {
                value: 'MEDIUM',
                label: 'Watch closely',
                count: risks.data && studentMatches.filter((student) => student.risk === 'MEDIUM').length,
              },
              {
                value: 'plans',
                label: 'All plans',
                count: plans.error || plans.loading ? undefined : planMatches.length,
              },
              {
                value: 'open',
                label: 'Open plans',
                count: plans.error || plans.loading ? undefined : planMatches.filter(isOpen).length,
              },
              {
                value: 'overdue',
                label: 'Overdue',
                count: plans.error || plans.loading ? undefined : planMatches.filter(isOverdue).length,
              },
            ]}
          />
        </div>
        {showPlans ? (
          plans.error ? (
            <LoadError message={plans.error} onRetry={plans.reload} />
          ) : plans.loading ? (
            <p role="status" className="p-4">
              Loading plans…
            </p>
          ) : !visiblePlans.length ? (
            <p className="p-8 text-center text-sm text-muted-foreground" role="status">
              {search
                ? 'No matching plans.'
                : filter === 'overdue'
                  ? 'No overdue reviews.'
                  : filter === 'open'
                    ? 'No open plans.'
                    : 'No intervention plans yet.'}
            </p>
          ) : (
            <ul className="divide-y">
              {visiblePlans.map((plan) => (
                <li
                  key={plan.id}
                  className="grid items-start gap-3 p-4 text-sm [overflow-wrap:anywhere] md:grid-cols-[minmax(0,1fr)_12rem]"
                >
                  <div className="space-y-1 [overflow-wrap:anywhere]">
                    <h2 className="font-semibold">
                      {plan.title} <Badge variant="outline">{readable(plan.priority)}</Badge>
                    </h2>
                    <p>
                      {studentLabel(plan.student)} · {plan.student.class?.name || 'Unassigned class'}
                    </p>
                    <p className="text-muted-foreground">{plan.reason}</p>
                    {plan.notes && <p className="whitespace-pre-wrap">First action · {plan.notes}</p>}
                    <p className="text-muted-foreground">
                      {plan.assignedTo ? plan.assignedTo.firstName + ' ' + plan.assignedTo.lastName : 'Unassigned'}
                      {plan.dueDate && (
                        <span className={isOverdue(plan) ? 'font-semibold text-destructive' : ''}>
                          {' '}
                          · {isOverdue(plan) ? 'Overdue' : 'Review'} {dateLabel(plan.dueDate)}
                        </span>
                      )}
                    </p>
                  </div>
                  <LifeSelect
                    label={'Status for ' + plan.title}
                    disabled={!!updating}
                    value={plan.status}
                    onChange={(value) => void updateStatus(plan.id, value)}
                  >
                    {statuses.map((status) => (
                      <option key={status} value={status}>
                        {readable(status)}
                      </option>
                    ))}
                  </LifeSelect>
                </li>
              ))}
            </ul>
          )
        ) : risks.error ? (
          <LoadError message={risks.error} onRetry={risks.retry} />
        ) : !risks.data ? (
          <p role="status" className="p-4">
            Loading students…
          </p>
        ) : !visibleStudents.length ? (
          <p role="status" className="p-8 text-center text-sm text-muted-foreground">
            {students.length ? 'No students match this view.' : 'No active students found.'}
          </p>
        ) : (
          <ul className="divide-y">
            {visibleStudents.map((student) => (
              <li key={student.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h2 className="font-semibold">{student.name}</h2>
                    <span className="text-muted-foreground">
                      {student.studentCode} · {student.className}
                    </span>
                  </div>
                  <p className={riskClass[student.risk]}>
                    <strong>
                      {readable(student.risk)} · {student.score}
                    </strong>{' '}
                    · {student.reasons.map((reason) => reason.label).join(' · ') || 'No current warnings'}
                  </p>
                  <p className="text-muted-foreground">
                    Attendance {percentage(student.metrics.attendanceRate)} · Missing homework{' '}
                    {student.metrics.missingHomework} · Exam average {percentage(student.metrics.examAverage)} ·
                    Active plans {student.activeInterventions}
                  </p>
                </div>
                <Button variant="outline" disabled={!!selected} onClick={() => openForm(student)}>
                  <Plus />
                  Plan support
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-sm text-muted-foreground">
        Warnings are based on school thresholds. Staff decide what support to offer. No warning automatically
        triggers discipline or restrictions.
      </p>
    </div>
  );
}
