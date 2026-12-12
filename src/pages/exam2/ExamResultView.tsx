import { useParams, useNavigate, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { useStudentExamData } from './useStudentExamData';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import MathText from '../../components/MathText';

interface ReviewedQuestion {
  id: string;
  text: string;
  type: string;
  pointsAwarded?: number | null;
  maxPoints?: number;
  passageText?: string | null;
  imageUrl?: string | null;
  yourAnswer?: string | number | null;
  correctAnswer?: string | null;
  explanation?: string | null;
  feedback?: string | null;
  dragDropRows?: { isCorrect: boolean; label: string; your: string; correct: string }[];
}

interface ExamResult {
  released: boolean;
  title?: string;
  attemptNumber?: number;
  state: string;
  message?: string;
  score?: number | null;
  totalMarks?: number;
  passFail?: 'PASS' | 'FAIL';
  questions?: ReviewedQuestion[];
}

export default function ExamResultView() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const { data, loading, failed, reload } = useStudentExamData<ExamResult>(`/api/attempts/${attemptId}/result`);
  const subject = state?.resultsSubject;
  const fromResults = typeof subject === 'string';
  const backPath = fromResults
    ? '/student/results' + (subject ? `?subject=${encodeURIComponent(subject)}` : '')
    : '/student/exams' + (state?.fromSubmissions ? '?view=submitted' : '');
  const backButton = <Button variant="ghost" onClick={() => navigate(backPath)}>{fromResults ? 'Back to my results' : 'Back to my exams'}</Button>;

  if (loading) return <div role="status" className="py-20 text-center text-muted-foreground">Loading result…</div>;

  if (failed || typeof data?.released !== 'boolean') return (
    <div role="alert" className="mx-auto max-w-lg space-y-4 rounded-lg border border-border bg-card p-6">
      <h1 className="text-lg font-semibold">Result unavailable</h1>
      <p>Could not load your result. Check your connection and retry.</p>
      <Button onClick={reload}>Retry</Button>
      {backButton}
    </div>
  );

  if (!data.released) {
    const voided = data.state === 'INVALIDATED';
    const submitted = ['SUBMITTED', 'AUTO_SUBMITTED', 'PENDING_GRADING', 'FINALIZED', 'RELEASED'].includes(data.state);
    return (
      <div className="mx-auto mt-12 max-w-lg space-y-4 rounded-lg border border-border bg-card p-6 text-center">
        {voided ? <XCircle className="mx-auto size-8 text-destructive" aria-hidden /> : <Clock className="mx-auto size-8 text-muted-foreground" aria-hidden />}
        <h1 className="text-xl font-semibold">{voided ? 'Attempt voided' : 'Results not available yet'}</h1>
        <p className="text-sm text-muted-foreground">{data.message || 'Your teacher has not released results for this exam.'}</p>
        {submitted && <p className="text-sm">Your answers are submitted. Results appear here once marking and release are complete.</p>}
        <div className="flex flex-wrap justify-center gap-2">
          {!voided && <Button variant="outline" onClick={reload}>Check for results</Button>}
          {backButton}
        </div>
      </div>
    );
  }

  const passed = data.passFail === 'PASS';
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {backButton}
      <header className="space-y-1">
        <h1 className="text-2xl font-bold wrap-anywhere">{data.title || 'Exam result'}</h1>
        {data.attemptNumber && <p className="text-sm text-muted-foreground">Attempt {data.attemptNumber}</p>}
      </header>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-5">
        {data.score != null ? (
          <p className="text-xl font-semibold tabular-nums">
            <span className="mr-3 text-sm font-medium text-muted-foreground">Score</span>
            {data.score}{data.totalMarks != null && ` / ${data.totalMarks}`}
          </p>
        ) : <p className="text-sm text-muted-foreground">The score is not shown for this exam.</p>}
        {(passed || data.passFail === 'FAIL') && (
          <p className={`flex items-center gap-2 font-semibold ${passed ? 'text-success' : 'text-destructive'}`}>
            {passed ? <CheckCircle2 className="size-5" aria-hidden /> : <XCircle className="size-5" aria-hidden />}
            {passed ? 'Pass' : 'Fail'}
          </p>
        )}
      </div>
      {Array.isArray(data.questions) && data.questions.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Answer review</h2>
          {data.questions.map((q, index) => (
            <article key={q.id} aria-label={`Question ${index + 1}`} className="bg-card border border-border rounded-lg p-5 min-w-0 wrap-anywhere">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm"><h3 className="font-semibold">Question {index + 1}</h3>{q.pointsAwarded != null && <span className="tabular-nums text-muted-foreground">{q.pointsAwarded}{q.maxPoints != null ? ` / ${q.maxPoints}` : ''} pts</span>}</div>
              {q.passageText && (
                <div className="mb-4 p-3 bg-muted/50 rounded-lg border border-border max-h-48 overflow-y-auto text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                  <span className="font-bold block mb-1 text-sm text-muted-foreground">Passage</span>
                  <MathText text={q.passageText} />
                </div>
              )}
              <p className="font-medium text-foreground whitespace-pre-wrap"><MathText text={q.text} /></p>
              {q.imageUrl && <img src={q.imageUrl} alt="Question illustration" className="mt-3 max-h-80 max-w-full object-contain" />}
              {Array.isArray(q.dragDropRows) && q.dragDropRows.length > 0 ? (
                <div className="mt-3 flex flex-col gap-2">
                  {q.dragDropRows.map((row, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                      {row.isCorrect ? <CheckCircle2 aria-label="Correct" className="h-4 w-4 text-success" /> : <XCircle aria-label="Incorrect" className="h-4 w-4 text-destructive" />}
                      <span className="min-w-[70px] text-muted-foreground">{row.label}</span>
                      <span className={row.isCorrect ? 'font-semibold text-success' : row.your ? 'font-semibold text-destructive' : 'font-semibold text-muted-foreground'}>{row.your || '—'}</span>
                      {!row.isCorrect && <><span className="text-muted-foreground">→ correct:</span><span className="font-bold text-success">{row.correct}</span></>}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground mt-3">Your answer</p><p className="mt-1 whitespace-pre-wrap leading-relaxed">{q.yourAnswer == null || q.yourAnswer === '' ? 'No answer submitted' : q.yourAnswer}</p>
                  {q.correctAnswer != null && <div className="mt-3"><p className="text-sm text-muted-foreground">{['ESSAY', 'WRITTEN', 'EXTENDED', 'SHORT_ANSWER'].includes(q.type) ? 'Model answer' : 'Correct answer'}</p><p className="mt-1 whitespace-pre-wrap text-success"><MathText text={q.correctAnswer} /></p></div>}
                </>
              )}
              {q.explanation && <div className="text-sm text-muted-foreground mt-3 whitespace-pre-wrap"><span className="font-semibold">Explanation: </span><MathText text={q.explanation} /></div>}
              {q.feedback && <div className="mt-4 border-t border-border pt-3"><h3 className="text-sm font-semibold">Teacher feedback</h3><p className="mt-1 whitespace-pre-wrap leading-relaxed">{q.feedback}</p></div>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
