import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiGet } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';
import type { AnswerSummary } from '../../../shared/examReview';
import AttemptAnswerSummary from './AttemptAnswerSummary';

const statuses: Record<string, string> = {
  OPEN: 'Needs action',
  PENDING: 'Pending',
  IN_REVIEW: 'In review',
  GRADED: 'Graded',
  MODERATED: 'Moderated',
  FINALIZED: 'Finalized',
  ALL: 'All responses',
};

type ResponseRow = {
  id: string;
  attemptId: string;
  questionId: string;
  status: string;
  score: number | null;
  scoreOverride: number | null;
  answerSummary?: AnswerSummary;
  question?: { text: string; points: number };
  answer?: { maxPoints: number; answerText?: string };
  attempt: {
    attemptNumber?: number;
    exam?: { title: string };
    student?: { studentCode?: string; user?: { firstName: string; lastName: string } };
  };
};

function studentName(row: ResponseRow) {
  const student = row.attempt.student;
  return (
    [student?.user?.firstName, student?.user?.lastName].filter(Boolean).join(' ') ||
    student?.studentCode ||
    'Student'
  );
}

export default function ManualGradingQueue() {
  const [params, setParams] = useSearchParams();
  const { isTeacher } = usePermissions();
  const examId = params.get('examId') || '';
  const status = params.get('status') || 'OPEN';
  const filter = Object.hasOwn(statuses, status) ? status : 'OPEN';
  const search = params.get('q') || '';
  const [rows, setRows] = useState<ResponseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const qs = new URLSearchParams();
    if (filter !== 'OPEN') qs.set('status', filter);
    if (examId) qs.set('examId', examId);
    apiGet<ResponseRow[]>(`/api/grading/queue?${qs}`, { signal: controller.signal, timeoutMs: 20000 })
      .then((data) => {
        if (!Array.isArray(data)) throw new Error();
        if (!controller.signal.aborted) setRows(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load the grading queue. Please retry.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filter, examId, retry]);

  const updateFilters = (values: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const term = search.trim().toLowerCase();
  const visible = term
    ? rows.filter((row) =>
        [studentName(row), row.attempt.student?.studentCode, row.attempt.exam?.title, row.question?.text].some(
          (text) => text?.toLowerCase().includes(term),
        ),
      )
    : rows;
  const back = examId ? `/exams/${examId}` : isTeacher ? '/teacher/exams' : '/exams';

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-8">
      <header className="space-y-1">
        <Link
          to={back}
          className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="size-4" />
          {examId ? 'Back to exam' : 'Back to exams'}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Manual Grading Queue</h1>
        <p className="text-sm text-muted-foreground">
          {filter === 'OPEN'
            ? 'Review written answers and finalize any saved grades.'
            : 'Open a response to see the question, marks and feedback.'}
        </p>
      </header>
      <section aria-label="Written responses" className="rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <label className="relative min-w-0 basis-full sm:max-w-sm sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Search responses"
              className="h-11 pl-9"
              placeholder="Find a student, exam or question"
              value={search}
              onChange={(event) => updateFilters({ q: event.target.value })}
            />
          </label>
          <select
            aria-label="Grading status"
            className="h-11 rounded-lg border border-input bg-card px-3 text-sm font-medium focus-visible:outline-ring"
            value={filter}
            onChange={(e) => updateFilters({ status: e.target.value === 'OPEN' ? '' : e.target.value })}
          >
            {Object.entries(statuses).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {!loading && !error && (
            <span role="status" className="ml-auto text-sm tabular-nums text-muted-foreground">
              {visible.length} {visible.length === 1 ? 'response' : 'responses'}
            </span>
          )}
        </div>
        {loading ? (
          <p role="status" className="p-8 text-center text-sm text-muted-foreground">
            Loading responses…
          </p>
        ) : error ? (
          <div role="alert" className="p-5">
            <p>{error}</p>
            <Button variant="outline" className="mt-3" onClick={() => setRetry((n) => n + 1)}>
              Retry
            </Button>
          </div>
        ) : !visible.length ? (
          <div className="space-y-3 p-8 text-center text-sm">
            <p>
              {term
                ? 'No responses match your search.'
                : filter === 'OPEN'
                  ? 'No responses need grading or finalization.'
                  : 'No responses with this status.'}
            </p>
            {term || filter !== 'ALL' ? (
              <Button variant="outline" onClick={() => updateFilters(term ? { q: '' } : { status: 'ALL' })}>
                {term ? 'Clear search' : 'Show all responses'}
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((row) => {
              const score = row.scoreOverride ?? row.score;
              const available = row.answer?.maxPoints ?? row.question?.points;
              const attemptNumber = row.attempt.attemptNumber;
              return (
                <li key={row.id}>
                  <Link
                    to={`/exam2/grade/${row.attemptId}/${row.questionId}?${params}`}
                    className="grid grid-cols-[1fr_auto] items-start gap-3 p-4 text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:grid-cols-[minmax(9rem,1fr)_minmax(0,2.5fr)_auto] md:gap-6 md:p-5"
                  >
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <p className="text-base font-semibold">{studentName(row)}</p>
                      <p className="mt-1 text-muted-foreground">
                        {row.attempt.exam?.title}
                        {attemptNumber && attemptNumber > 1 ? ` · Try ${attemptNumber}` : ''}
                      </p>
                    </div>
                    <div className="col-span-2 row-start-2 min-w-0 space-y-1 [overflow-wrap:anywhere] md:col-span-1 md:col-start-2 md:row-start-1">
                      {row.question?.text && <p className="line-clamp-2 font-medium">{row.question.text}</p>}
                      <p className="line-clamp-2 text-muted-foreground">
                        {row.answer?.answerText || 'No written answer submitted.'}
                      </p>
                      <div className="pt-2">
                        <AttemptAnswerSummary summary={row.answerSummary} />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-right">
                      <div>
                        <p className="font-semibold text-primary">{statuses[row.status] || row.status}</p>
                        {available != null && (
                          <p className="mt-1 tabular-nums text-muted-foreground">
                            {score != null ? `${score} / ${available}` : `${available} points`}
                          </p>
                        )}
                      </div>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
