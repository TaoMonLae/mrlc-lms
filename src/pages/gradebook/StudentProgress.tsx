import { Link, useParams } from 'react-router';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import { formatDateOnly } from '../../lib/dates';
import GedStageTracker, { type GedReadinessItem } from '@/components/ged/GedStageTracker';
import { GradeLoadError } from './GradeFilters';
import { CATEGORY_LABELS } from './gradebookModel';
import { useGradeQuery } from './useGradebook';

interface Progress {
  student: { id: string; name: string; code: string; className: string };
  subjects: {
    subjectId: string;
    name: string;
    categoryAverages: Record<string, number>;
    average: number | null;
    letter: string | null;
    warning: boolean;
  }[];
  termAverage: number | null;
  letter: string | null;
  warnings: string[];
  trend: { date: string; title: string; category: string; percent: number }[];
  comments: { item: string; subject: string; comment: string }[];
  gedReadiness: GedReadinessItem[];
}

export default function StudentProgress() {
  const { studentId } = useParams();
  const { data, loading, error, reload } = useGradeQuery<Progress>(
    studentId ? `/api/gradebook/student/${studentId}` : '/api/student/grades',
  );
  const back = studentId && (
    <Link className="inline-flex min-h-10 items-center gap-2 text-sm text-primary hover:underline" to="/gradebook">
      <ArrowLeft className="size-4" />
      Back to gradebook
    </Link>
  );
  if (loading)
    return (
      <p role="status" className="py-16 text-center text-muted-foreground">
        Loading progress…
      </p>
    );
  if (!data)
    return (
      <div className="mx-auto max-w-5xl">
        {back}
        {error ? <GradeLoadError error={error} retry={reload} /> : <p>No grade data available yet.</p>}
      </div>
    );

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10 [overflow-wrap:anywhere]">
      {back}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{studentId ? data.student.name : 'My progress'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.student.className} · {data.student.code}
          </p>
        </div>
        <div className="flex items-baseline gap-3">
          <span className="text-sm text-muted-foreground">Term average</span>
          <strong className="text-2xl tabular-nums">
            {data.termAverage != null ? `${data.termAverage}%` : '—'}
          </strong>
          {data.letter && <span className="font-semibold text-primary">{data.letter}</span>}
        </div>
      </header>
      {data.warnings.length > 0 && (
        <p className="flex items-start gap-2 text-sm font-medium text-destructive">
          <AlertTriangle className="size-5 shrink-0" />
          Below passing in {data.warnings.join(', ')}. Ask your teacher about extra practice.
        </p>
      )}

      <section className="overflow-hidden rounded-lg border border-border bg-card">
        <h2 className="px-4 py-3 text-lg font-semibold">Subject grades</h2>
        <div className="border-t border-border">
          {data.subjects.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground">No graded subjects yet.</p>
          )}
          {data.subjects.map((subject) => (
            <div
              key={subject.subjectId}
              className="flex items-start justify-between gap-4 border-b border-border p-4 last:border-0"
            >
              <div>
                <h3 className="font-semibold">{subject.name}</h3>
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  {Object.entries(subject.categoryAverages).map(([category, percent]) => (
                    <li key={category}>
                      {CATEGORY_LABELS[category] || category}{' '}
                      <span className="tabular-nums text-foreground">{percent}%</span>
                    </li>
                  ))}
                </ul>
                {!Object.keys(subject.categoryAverages).length && (
                  <p className="text-sm text-muted-foreground">No marks yet</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2 font-semibold tabular-nums">
                {subject.warning && (
                  <AlertTriangle aria-label="Below passing" className="size-4 text-destructive" />
                )}
                {subject.average != null ? `${subject.average}%` : '—'}
                <span className="w-6 text-right">{subject.letter}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {data.comments.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Teacher feedback</h2>
          <ul className="mt-2 max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-card px-4">
            {data.comments
              .slice()
              .reverse()
              .map((comment, i) => (
                <li key={i} className="py-3">
                  <h3 className="text-sm font-semibold">
                    {comment.item} <span className="font-normal text-muted-foreground">· {comment.subject}</span>
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-sm">{comment.comment}</p>
                </li>
              ))}
          </ul>
        </section>
      )}

      {data.trend.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Mark history</h2>
          <ol
            aria-label="Latest marks first"
            className="mt-2 max-h-96 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-card px-4"
          >
            {data.trend
              .slice()
              .reverse()
              .map((mark, i) => (
                <li
                  key={i}
                  className="grid grid-cols-[1fr_auto] items-center gap-3 py-3 text-sm sm:grid-cols-[1fr_30%_4rem]"
                >
                  <div>
                    <p className="font-semibold">{mark.title}</p>
                    <p className="text-muted-foreground">
                      {formatDateOnly(mark.date)} · {CATEGORY_LABELS[mark.category] ?? mark.category}
                    </p>
                  </div>
                  <div aria-hidden="true" className="hidden h-2 overflow-hidden rounded-full bg-muted sm:block">
                    <div className="h-full bg-primary" style={{ width: `${mark.percent}%` }} />
                  </div>
                  <span className="text-right font-semibold tabular-nums">{mark.percent}%</span>
                </li>
              ))}
          </ol>
        </section>
      )}

      {data.gedReadiness.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">GED readiness</h2>
          <GedStageTracker readiness={data.gedReadiness} showStats />
        </section>
      )}
    </div>
  );
}
