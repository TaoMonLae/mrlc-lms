import { ArrowRight, ChevronRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { displayDeadline } from '../../lib/workDeadlines';
import { useStudentExamData } from '../exam2/useStudentExamData';

interface ResultRow {
  id: string;
  attemptNumber?: number;
  title: string;
  subject: string;
  score: number;
  total: number | null;
  grade: string | null;
  date: string;
  feedback?: string;
}

interface Results {
  average: number | null;
  results: ResultRow[];
}

function averagePercentage(rows: ResultRow[]) {
  const percentages = rows.flatMap(row => row.total > 0 ? [100 * row.score / row.total] : []);
  if (!percentages.length) return null;
  const average = percentages.reduce((sum, percentage) => sum + percentage, 0) / percentages.length;
  return Math.round(average * 10) / 10;
}

export default function StudentResults() {
  const [params, setParams] = useSearchParams();
  const { data, loading, failed, reload } = useStudentExamData<Results>('/api/student/results');
  const results = data?.results ?? [];
  const subjects = Array.from(new Set(results.map(row => row.subject))).sort();
  const subject = subjects.find(name => name === params.get('subject'));
  const rows = subject ? results.filter(row => row.subject === subject) : results;
  const average = subject ? averagePercentage(rows) : data?.average;

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">My results</h1>
        <Button variant="outline" nativeButton={false} render={<Link to="/student/exams?view=submitted" />}>
          Submission history <ArrowRight aria-hidden />
        </Button>
      </header>

      {loading && <p role="status" className="text-sm text-muted-foreground">Loading results…</p>}
      {failed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card p-4 text-sm">
          <p>Could not load your results. Check your connection and retry.</p>
          <Button variant="outline" onClick={reload}>Retry</Button>
        </div>
      )}
      {data && !rows.length && (
        <section className="space-y-2 rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-semibold">No scores released yet</h2>
          <p className="text-sm text-muted-foreground">Check your submission history for marking updates and feedback.</p>
        </section>
      )}
      {rows.length > 0 && (
        <section aria-label="Released scores" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {rows.length} released {rows.length === 1 ? 'score' : 'scores'}
              {average != null && Number.isFinite(average) && (
                <> · Average <strong className="font-semibold text-foreground tabular-nums">{average}%</strong></>
              )}
            </p>
            {subjects.length > 1 && (
              <label className="flex min-w-0 items-center gap-2 text-sm font-medium">
                Subject
                <select className="h-10 min-w-0 rounded-sm border border-input bg-card px-3 text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  value={subject ?? ''} onChange={event => setParams(event.target.value ? { subject: event.target.value } : {}, { replace: true })}>
                  <option value="">All subjects</option>
                  {subjects.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            )}
          </div>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {rows.map(row => (
              <li key={row.id}>
                <Link to={`/exam2/attempts/${encodeURIComponent(row.id)}/result`} state={{ resultsSubject: subject ?? '' }}
                  className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-sm p-4 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[minmax(0,1fr)_8rem_5rem_auto] sm:px-5">
                  <div className="col-span-2 min-w-0 space-y-1 wrap-anywhere sm:col-span-1">
                    <h2 className="text-base font-semibold leading-relaxed text-primary group-hover:underline">{row.title}</h2>
                    <p className="text-sm text-muted-foreground">{row.subject} · {row.attemptNumber && `Attempt ${row.attemptNumber} · `}{displayDeadline(row.date, row.date.includes('T'))}</p>
                    {row.feedback && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{row.feedback}</p>}
                  </div>
                  <p className="text-base font-semibold tabular-nums sm:text-right">
                    <span className="sr-only">Score </span>{row.score}
                    {row.total != null && row.total > 0 && <span className="font-normal text-muted-foreground"> / {row.total}</span>}
                  </p>
                  <p className="text-right text-sm font-semibold">{row.grade && <>Grade {row.grade}</>}</p>
                  <ChevronRight className="hidden size-4 text-primary sm:block" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
