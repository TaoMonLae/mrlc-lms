import { ArrowRight, Clock, RotateCcw } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSettings } from '../../providers/SettingsProvider';
import { displayDeadline } from '../../lib/workDeadlines';
import { useStudentExamData } from '../exam2/useStudentExamData';

interface Exam {
  id: string;
  title: string;
  subject: string;
}

interface AvailableExam extends Exam {
  duration: string;
  questions: number;
  deadline: string | null;
  activeAttemptId?: string | null;
  attemptsUsed?: number;
  attemptLimit?: number;
  opensAt?: string | null;
  type: string;
}

interface SubmittedExam extends Exam {
  attemptId?: string;
  attemptNumber?: number;
  submittedAt: string;
  status: string;
  released?: boolean;
  score: string | null;
}

interface ExamList {
  available: AvailableExam[];
  submitted: SubmittedExam[];
}

function examDates({ available }: ExamList) {
  return available.flatMap(exam => [exam.opensAt, exam.deadline]);
}

function examOrder(exam: AvailableExam) {
  if (exam.activeAttemptId) return 0;
  return exam.opensAt ? 2 : 1;
}

function sortByNextAction(a: AvailableExam, b: AvailableExam) {
  const order = examOrder(a) - examOrder(b);
  if (order) return order;
  const aDate = a.opensAt || a.deadline;
  const bDate = b.opensAt || b.deadline;
  if (!aDate || !bDate) return Number(Boolean(bDate)) - Number(Boolean(aDate));
  return Date.parse(aDate) - Date.parse(bDate);
}

function submittedDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  const iso = value.includes(' ') ? value.replace(' ', 'T') + 'Z' : value;
  return displayDeadline(iso, true);
}

function ExamRow({ exam, refreshing }: { exam: AvailableExam; refreshing: boolean }) {
  const navigate = useNavigate();
  const action = exam.activeAttemptId ? 'Resume exam' : exam.attemptsUsed ? 'Retake exam' : 'Review & start';
  const details = [
    exam.duration === '—' ? 'Untimed' : exam.duration,
    exam.questions > 0 && `${exam.questions} ${exam.questions === 1 ? 'question' : 'questions'}`,
    exam.type?.replaceAll('_', ' ').toLowerCase(),
    exam.attemptLimit && `Attempt ${(exam.attemptsUsed ?? 0) + (exam.activeAttemptId ? 0 : 1)} of ${exam.attemptLimit}`,
  ].filter(Boolean);

  return (
    <li className="grid items-center gap-3 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:gap-6 md:px-5">
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <h3 className="text-base font-semibold leading-relaxed">{exam.title}</h3>
        <p className="text-sm text-muted-foreground">{[exam.subject, ...details].join(' · ')}</p>
        <p className="flex items-start gap-1.5 text-sm tabular-nums">
          <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          {exam.opensAt ? `Opens ${displayDeadline(exam.opensAt, true)}` : exam.deadline ? `Due ${displayDeadline(exam.deadline, true)}` : 'No deadline'}
        </p>
      </div>
      {!exam.opensAt && (
        <Button className="h-10 md:min-w-36" variant={exam.activeAttemptId ? 'default' : 'outline'} disabled={refreshing}
          onClick={() => navigate(`/exam2/resume?exam=${encodeURIComponent(exam.id)}`)}>
          {exam.activeAttemptId && <RotateCcw aria-hidden />}
          {action}
          {!exam.activeAttemptId && <ArrowRight aria-hidden />}
        </Button>
      )}
    </li>
  );
}

export default function StudentExams() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { systemSettings } = useSettings();
  const { data, loading, failed, reload } = useStudentExamData('/api/student/exams', examDates);
  const available = [...(data?.available ?? [])].sort(sortByNextAction);
  const submitted = [...(data?.submitted ?? [])].sort((a, b) =>
    /^\d{4}-/.test(a.submittedAt) && /^\d{4}-/.test(b.submittedAt)
      ? Date.parse(b.submittedAt) - Date.parse(a.submittedAt)
      : 0
  );
  const sections = [
    { title: 'In progress', rows: available.filter(exam => exam.activeAttemptId && !exam.opensAt) },
    { title: 'Ready to start', rows: available.filter(exam => !exam.activeAttemptId && !exam.opensAt) },
    { title: 'Upcoming', rows: available.filter(exam => exam.opensAt) },
  ];

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">Examinations</h1>
        <Button variant="outline" nativeButton={false} render={<Link to="/student/results" />}>My results <ArrowRight aria-hidden /></Button>
      </header>

      {loading && !data && <p role="status" className="text-sm text-muted-foreground">Loading exams…</p>}
      {failed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card p-4 text-sm">
          <p>{data ? 'Exam times may be out of date. Retry to check availability.' : 'Could not load your exams. Check your connection and retry.'}</p>
          <Button variant="outline" onClick={reload}>Retry</Button>
        </div>
      )}
      {data && (
        <Tabs value={params.get('view') === 'submitted' ? 'submitted' : 'available'}
          onValueChange={value => setParams(value === 'submitted' ? { view: 'submitted' } : {}, { replace: true })} className="gap-5">
          <TabsList className="group-data-horizontal/tabs:h-auto w-full flex-wrap sm:w-fit">
            <TabsTrigger value="available" className="h-10 text-muted-foreground">Exams ({available.length})</TabsTrigger>
            <TabsTrigger value="submitted" className="h-10 text-muted-foreground">Submitted ({submitted.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="available" className="space-y-6">
            {available.length > 0 && systemSettings.lockdownBrowserEnabled && systemSettings.lockdownInstructions?.trim() && (
              <aside className="space-y-1 rounded-lg border border-border bg-card p-4">
                <h2 className="font-semibold">School exam instructions</h2>
                <p className="whitespace-pre-wrap wrap-anywhere">{systemSettings.lockdownInstructions}</p>
              </aside>
            )}
            {sections.map(({ title, rows }) => rows.length > 0 && (
              <section key={title} className="space-y-2">
                <h2 className="text-lg font-semibold">{title}</h2>
                <ul className="divide-y divide-border rounded-lg border border-border bg-card">
                  {rows.map(exam => <ExamRow key={exam.id} exam={exam} refreshing={loading} />)}
                </ul>
              </section>
            ))}
            {!available.length && <p className="rounded-lg border border-dashed border-border bg-card p-6 text-muted-foreground">No exams are available to start or resume right now.</p>}
          </TabsContent>
          <TabsContent value="submitted">
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {!submitted.length && <li className="p-6 text-muted-foreground">No submissions yet. Completed attempts will appear here.</li>}
              {submitted.map(exam => (
                <li key={exam.attemptId || exam.id} className="grid grid-cols-[1fr_auto] items-center gap-3 p-4 md:grid-cols-[minmax(0,1fr)_8rem_7rem_auto] md:px-5">
                  <div className="col-span-2 min-w-0 space-y-1 wrap-anywhere md:col-span-1">
                    <h2 className="text-base font-semibold leading-relaxed">{exam.title}</h2>
                    <p className="text-muted-foreground">{exam.subject} · {exam.attemptNumber && `Attempt ${exam.attemptNumber} · `}{submittedDate(exam.submittedAt)}</p>
                  </div>
                  <span className={exam.status === 'Graded' ? 'text-success' : 'text-muted-foreground'}>{exam.status}</span>
                  <span className="text-right font-semibold tabular-nums md:pr-4">
                    {exam.released === false ? 'Not released' : exam.score ?? (exam.released ? 'Score hidden' : 'Pending')}
                  </span>
                  <Button variant="outline" className="col-span-2 h-10 md:col-span-1"
                    onClick={() => navigate(exam.attemptId ? `/exam2/attempts/${exam.attemptId}/result` : `/exams/${exam.id}/results`, { state: { fromSubmissions: true } })}>
                    View Details <ArrowRight aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
