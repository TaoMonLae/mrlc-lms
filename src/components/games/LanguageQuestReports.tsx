import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Flag } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { questReportReasons } from '@/shared/languageQuestStudy';
import { apiGet, apiSend } from '@/src/lib/api';

export function ReportQuestion({ id, onOpenChange }: { id: string; onOpenChange?: (value: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(questReportReasons[0]);
  const [details, setDetails] = useState('');
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  function toggle(next: boolean) {
    setOpen(next);
    onOpenChange?.(next);
  }
  async function send() {
    setSending(true);
    setError('');
    try {
      await apiSend('/api/language-quest/challenges/' + id + '/report', 'POST', { reason, details });
      setSent(true);
      toggle(false);
      toast.success('Report sent for review');
    } catch {
      setError('Could not send your report. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  }
  return <>
    <button type="button" aria-label={sent ? 'Question reported' : 'Report question'} disabled={sent} onClick={() => toggle(true)}
      className="inline-flex min-h-11 shrink-0 items-center gap-2 px-2 text-sm font-semibold text-slate-600 hover:underline dark:text-slate-300">
      <Flag className="size-4" />{sent ? 'Reported' : 'Report'}
    </button>
    <Dialog open={open} onOpenChange={toggle}>
      <DialogContent className="max-h-[90dvh] overflow-auto">
        <DialogTitle>Report this question</DialogTitle>
        <DialogDescription>The course team will see the question and your note. Leave out personal details.</DialogDescription>
        <fieldset className="divide-y divide-slate-200 dark:divide-slate-700">
          <legend className="sr-only">What went wrong?</legend>
          {questReportReasons.map(item => <label key={item} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
            <input type="radio" name="reason" checked={reason === item} onChange={() => setReason(item)} />{item}
          </label>)}
        </fieldset>
        <label className="text-sm font-semibold">Details {reason !== 'Other' && '(optional)'}
          <Textarea className="mt-2" value={details} onChange={e => setDetails(e.target.value)} maxLength={600} />
        </label>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        <Button disabled={sending || (reason === 'Other' && !details.trim())} onClick={send}>{sending ? 'Sending…' : 'Send report'}</Button>
      </DialogContent>
    </Dialog>
  </>;
}

interface QuestionReport {
  id: string;
  updatedAt: string;
  reason: string;
  details: string;
  challenge: { id: string; question: string; order: number; lesson: {
    title: string; unit: { title: string; course: { id: string; title: string } };
  } };
}

export function QuestionReports() {
  const [reports, setReports] = useState<QuestionReport[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setLoading(true);
    try {
      setReports(await apiGet<QuestionReport[]>('/api/language-quest/manage/reports', { timeoutMs: 15000 }));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void refresh(); }, []);
  async function resolve(report: QuestionReport) {
    setBusy(true);
    try {
      await apiSend('/api/language-quest/manage/reports/' + report.id, 'PATCH', { updatedAt: report.updatedAt });
      setReports(rows => rows.filter(row => row.id !== report.id));
      if (reports.length === 100) await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not resolve this report');
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  return <section className="border-y border-slate-200 py-3 dark:border-slate-700">
    <details>
      <summary className="cursor-pointer py-2 font-bold">Question reports · {loading ? 'Loading…' : failed ? 'Unavailable' : reports.length === 100 ? '100+ open' : reports.length + ' open'}</summary>
      {failed ? <Button onClick={refresh}>Reload reports</Button> : !loading && !reports.length ?
        <p className="py-2 text-sm">No questions are waiting for review.</p> :
        reports.map(report => {
          const { lesson, question, id } = report.challenge;
          const course = lesson.unit.course;
          return <article key={report.id} className="space-y-2 border-t py-4 text-sm [overflow-wrap:anywhere]">
            <p className="text-slate-600 dark:text-slate-300">{course.title} · {lesson.unit.title} · {lesson.title}</p>
            <h3 className="font-bold">{question}</h3>
            <p><strong>{report.reason}</strong> {report.details}</p>
            <div className="flex flex-wrap gap-2">
              <Link className="inline-flex min-h-10 items-center rounded-lg border px-3 font-semibold hover:underline" to={'/games/language-quest/manage/' + course.id + '?question=' + id}>Open question</Link>
              <Button disabled={busy} onClick={() => resolve(report)}>Mark resolved</Button>
            </div>
          </article>;
        })}
    </details>
  </section>;
}
