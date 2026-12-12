import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiSend } from '../../lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SettingsPanelHeader } from './SettingsPanel';

type ExamRow = {
  id: string;
  title: string;
  status: string;
  class?: { name?: string } | null;
  subject?: { name?: string } | null;
  questions?: { id: string }[];
};

export default function ExamDataManagement() {
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<ExamRow | null>(null);
  const [titleConfirmation, setTitleConfirmation] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [current, archived] = await Promise.all([
        apiGet<ExamRow[]>('/api/exams'),
        apiGet<ExamRow[]>('/api/exams?archived=1'),
      ]);
      const unique = new Map<string, ExamRow>();
      [...current, ...archived].forEach((exam) => unique.set(exam.id, exam));
      setExams([...unique.values()].sort((a, b) => a.title.localeCompare(b.title)));
    } catch (err: any) {
      setLoadError(err.message || 'Exams could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return exams;
    return exams.filter((exam) => [exam.title, exam.class?.name, exam.subject?.name, exam.status].some((value) => String(value || '').toLowerCase().includes(term)));
  }, [exams, query]);

  const closeDialog = () => {
    if (deleting) return;
    setTarget(null); setTitleConfirmation(''); setDeleteConfirmation('');
  };

  const confirmed = Boolean(target && titleConfirmation === target.title && deleteConfirmation === 'DELETE');
  const permanentlyDelete = async () => {
    if (!target || !confirmed) return;
    setDeleting(true);
    try {
      await apiSend(`/api/admin/exams/${target.id}`, 'DELETE', { title: titleConfirmation, confirmation: deleteConfirmation });
      setExams((rows) => rows.filter((exam) => exam.id !== target.id));
      toast.success(`“${target.title}” was permanently deleted`);
      setTarget(null); setTitleConfirmation(''); setDeleteConfirmation('');
    } catch (err: any) {
      toast.error(err.message || 'Could not permanently delete exam');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <SettingsPanelHeader title="Exam record removal" description="Permanently delete an exam with all of its questions, attempts, answers, grades, schedules and integrity events." />

      <div className="space-y-5 px-5 py-6 sm:px-7">
        <div className="flex gap-3 border border-destructive/40 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-foreground">Deleting cannot be undone</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">To keep results but hide an exam, archive it from the Exams page instead. Use this only when a record must be removed completely.</p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="exam-record-search">Find an exam</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="exam-record-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Exam title, class, subject or status" className="pl-9" />
          </div>
        </div>

        <div className="border border-border">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground" role="status"><Loader2 className="size-5 animate-spin" aria-hidden="true" /> Loading exams…</div>
          ) : loadError ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-12 text-sm">
              <p className="text-destructive">{loadError}</p>
              <Button variant="outline" size="sm" onClick={() => void load()}>Try again</Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">{exams.length === 0 ? 'There are no exams.' : 'No exams match your search.'}</div>
          ) : (
            <ul className="divide-y divide-border">
              {filtered.map((exam) => (
                <li key={exam.id} className="flex flex-col gap-3 bg-card p-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><p className="min-w-0 break-words font-semibold text-foreground">{exam.title}</p><Badge variant="outline">{exam.status}</Badge></div>
                    <p className="mt-1 text-xs text-muted-foreground">{exam.class?.name || 'No class'} · {exam.subject?.name || 'No subject'} · {exam.questions?.length || 0} questions</p>
                  </div>
                  <Button variant="outline" size="sm" className="text-destructive" onClick={() => { setTarget(exam); setTitleConfirmation(''); setDeleteConfirmation(''); }}>
                    <Trash2 aria-hidden="true" /> Delete permanently
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <Dialog open={target !== null} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Delete this exam permanently?</DialogTitle>
            <DialogDescription>This removes <strong className="text-foreground">{target?.title}</strong> and every student attempt, answer and grade connected to it.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="confirm-exam-title">Type the exam title exactly</Label>
              <Input id="confirm-exam-title" value={titleConfirmation} onChange={(event) => setTitleConfirmation(event.target.value)} autoComplete="off" spellCheck={false} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-exam-delete">Type <span className="font-mono font-semibold">DELETE</span></Label>
              <Input id="confirm-exam-delete" className="font-mono" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} autoComplete="off" spellCheck={false} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} disabled={deleting}>Cancel</Button>
            <Button onClick={permanentlyDelete} disabled={!confirmed || deleting} className="border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />} Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
