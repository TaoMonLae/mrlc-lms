import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { apiSend } from "../../lib/api";
import { displayDeadline } from "../../lib/workDeadlines";
import { useStudentExamData } from "./useStudentExamData";
import { PlayCircle, RotateCcw, Lock, Clock, ListChecks } from "lucide-react";

type Avail = {
  id: string;
  title: string;
  durationMinutes: number | null;
  questionCount?: number | null;
  openNow: boolean;
  requiresAccessCode: boolean;
  attemptLimit: number;
  attemptsUsed: number;
  activeAttemptId: string | null;
  availableUntil: string | null;
  availableFrom: string | null;
};

function examDates(exams: Avail[]) {
  return exams.flatMap(exam => [exam.availableFrom, exam.availableUntil]);
}

export default function ResumeAttempt() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const selectedExam = params.get("exam");
  const { data: exams, loading, failed, reload } = useStudentExamData("/api/exam2/available", examDates);
  const [startingId, setStartingId] = useState<string | null>(null);
  const startPending = useRef<AbortController | null>(null);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [startError, setStartError] = useState<{ id: string; message: string } | null>(null);

  useEffect(() => () => startPending.current?.abort(), []);

  const start = async (e: Avail) => {
    if (startPending.current) return;
    const controller = new AbortController();
    startPending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    setStartingId(e.id);
    try {
      setStartError(null);
      const accessCode = codes[e.id]?.trim();
      if (e.requiresAccessCode && !accessCode) {
        setStartError({ id: e.id, message: 'Enter the access code provided by your teacher.' });
        return;
      }
      const data = await apiSend<{
        attempt?: { id?: string; sessionToken?: string };
      }>(`/api/exam2/${e.id}/start`, "POST", {
        accessCode,
        deviceInfo: {
          ua: navigator.userAgent,
          w: screen.width,
          h: screen.height,
        },
      }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!data?.attempt?.id || !data.attempt.sessionToken)
        throw new Error(
          "The server did not return an exam attempt. Please retry.",
        );
      sessionStorage.setItem(
        `exam_attempt_session_${data.attempt.id}`,
        data.attempt.sessionToken,
      );
      navigate(`/exam2/attempts/${data.attempt.id}/play`);
    } catch (error: any) {
      if (controller.signal.aborted) {
        setStartError({ id: e.id, message: 'Opening the exam took too long. Check your connection and retry to resume.' });
        return;
      }
      const expiredId = error?.data?.attempt?.id ?? e.activeAttemptId;
      if (error?.data?.error === 'TIME_EXPIRED' && expiredId) {
        navigate(`/exam2/attempts/${expiredId}/result`, { replace: true });
        return;
      }
      setStartError({ id: e.id, message: error?.message || 'Could not start exam. Check your connection and retry.' });
    } finally {
      clearTimeout(timeout);
      startPending.current = null;
      setStartingId(null);
    }
  };

  if (loading && !exams)
    return <div className="py-20 text-center text-muted-foreground">Loading…</div>;
  const visibleExams = selectedExam
    ? (exams ?? []).filter((e) => e.id === selectedExam)
    : exams ?? [];

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <Button variant="ghost" render={<Link to="/student/exams" />} nativeButton={false}>Back to examinations</Button>
      <div>
        <h1 className="text-2xl font-bold text-foreground">
          My Exams
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Review the instructions before you start or resume an exam.
        </p>
      </div>
      {selectedExam && (
        <Button variant="outline" disabled={startingId !== null} onClick={() => setParams({})}>
          View all exams
        </Button>
      )}
      {failed ? (
        <div role="alert">
          <p>Could not check availability. Check your connection and retry.</p>
          <Button variant="outline" onClick={reload}>
            Retry
          </Button>
        </div>
      ) : (
        visibleExams.length === 0 && (
          <div className="rounded-sm border border-dashed border-border p-10 text-center text-muted-foreground">
            {selectedExam
              ? "This exam is no longer available to start or resume."
              : "No exams available right now."}
          </div>
        )
      )}
      {!failed &&
        visibleExams.map((e) => {
          const exhausted = e.attemptsUsed >= e.attemptLimit && !e.activeAttemptId;
          const ready = e.openNow && !exhausted;
          const error = startError?.id === e.id ? startError.message : null;
          const action = e.activeAttemptId ? 'Resume' : 'Start exam';
          const attempt = Math.min(e.attemptsUsed + (e.activeAttemptId ? 0 : 1), e.attemptLimit);
          return (
            <form key={e.id} onSubmit={event => { event.preventDefault(); if (!loading && ready) void start(e); }}
              className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-6">
              <div>
                <h2 className="wrap-anywhere text-lg font-semibold leading-relaxed">{e.title}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  {e.durationMinutes > 0 && (
                    <span className="flex items-center gap-1">
                      <Clock className="size-4" aria-hidden /> {e.durationMinutes} min
                    </span>
                  )}
                  {e.questionCount > 0 && (
                    <span className="flex items-center gap-1">
                      <ListChecks className="size-4" aria-hidden /> {e.questionCount} {e.questionCount === 1 ? 'question' : 'questions'}
                    </span>
                  )}
                  <span>Attempt {attempt} of {e.attemptLimit}</span>
                  {e.requiresAccessCode && <span className="flex items-center gap-1"><Lock className="size-4" aria-hidden /> Code required</span>}
                </div>
                {(e.availableFrom || e.availableUntil) && (
                  <p className="mt-2 text-sm tabular-nums">
                    {e.availableFrom && `Opens ${displayDeadline(e.availableFrom, true)}`}
                    {e.availableFrom && e.availableUntil && ' · '}
                    {e.availableUntil && `Closes ${displayDeadline(e.availableUntil, true)}`}
                  </p>
                )}
              </div>
              {ready && (
                <div className="border-y border-border py-4 text-sm">
                  <h3 className="font-semibold">{e.activeAttemptId ? 'Before you continue' : 'Before you start'}</h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed text-muted-foreground">
                    {e.durationMinutes > 0 ? (
                      <li>{e.activeAttemptId ? 'Resuming does not restart your timer.' : 'The timer starts when you select Start exam.'} Your exam submits automatically when time runs out.</li>
                    ) : (
                      <li>This exam is untimed.</li>
                    )}
                    <li>Your answers save automatically. If you lose connection, keep the page open until they save.</li>
                    <li>Flag questions to revisit them. Use Review answers to check flagged or unanswered questions before submitting.</li>
                    <li>After you submit, you cannot change your answers.</li>
                  </ul>
                </div>
              )}
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-end">
                {e.requiresAccessCode && ready && (
                  <div className="mr-auto w-full space-y-2 sm:max-w-xs">
                    <label htmlFor={`code-${e.id}`} className="text-sm font-medium">Access code</label>
                    <Input id={`code-${e.id}`} required autoComplete="off" disabled={startingId !== null} value={codes[e.id] ?? ''}
                      onChange={event => {
                        const value = event.target.value;
                        setCodes(current => ({ ...current, [e.id]: value }));
                        if (error) setStartError(null);
                      }}
                      aria-describedby={error ? `error-${e.id}` : undefined} />
                  </div>
                )}
                {ready ? (
                  <Button className="h-10" disabled={loading || startingId !== null} type="submit">
                    {e.activeAttemptId ? <RotateCcw aria-hidden /> : <PlayCircle aria-hidden />}
                    {startingId === e.id ? 'Opening…' : action}
                  </Button>
                ) : (
                  <Button disabled variant="outline">{e.openNow ? 'No attempts left' : 'Not open'}</Button>
                )}
              </div>
              {error && <p id={`error-${e.id}`} role="alert" className="text-sm text-destructive">{error}</p>}
            </form>
          );
        })}
    </div>
  );
}
