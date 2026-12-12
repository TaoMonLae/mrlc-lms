import React, { useState, useEffect } from 'react';
import { Link, Navigate, useParams, useNavigate } from 'react-router';
import { ArrowLeft, Edit, Play, Users, CheckCircle2, Settings, Trash2, BookOpenCheck, Loader2, ChevronDown, CalendarClock, Printer, ListChecks, Radio, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import './exam-profile.css';
import { toast } from 'sonner';
import { apiGet, apiSend } from '../../lib/api';
import { examAttemptTotal, isVoidedExamAttempt, teacherExamPercentage } from '../../../shared/examResults';

import { useAuth } from '../../providers/AuthProvider';
import ExamPermissionsDialog, { type PermissionScope } from '../../components/exams/ExamPermissionsDialog';

type SubmissionRow = {
  id: string;
  studentName: string;
  studentId: string;
  score: number | null;
  total: number;
  completedAt: string | null;
  startedAt: string | null;
};

type ExamData = {
  access: string;
  ownerName?: string;
  id: string;
  title: string;
  subject: string;
  className: string;
  type: string;
  durationMinutes: number;
  totalPoints: number;
  status: string;
  submissions: number;
  totalStudents: number;
  avgScore: number | null;
  pending: number;
  recentSubmissions: SubmissionRow[];
};

const fullName = (u: any) => `${u?.firstName ?? ''} ${u?.lastName ?? ''}`.trim() || 'Unknown';

export default function ExamProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [exam, setExam] = useState<ExamData | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [permissionScope, setPermissionScope] = useState<PermissionScope | null>(null);

  const handleSyncGradebook = async () => {
    if (!confirm('Sync each student’s best released, visible score to the gradebook? Scores are scaled to the current exam total.')) return;
    setSyncing(true);
    try {
      const res = await apiSend<{ count: number }>(`/api/exams/${id}/sync-gradebook`, 'POST');
      toast.success(`Synced ${res?.count ?? 0} score(s) to gradebook`);
    } catch (e: any) {
      toast.error(e.message || 'Failed to sync to gradebook');
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm('Archive this exam? It will be hidden from lists and can no longer be started, but the exam and all student attempts are preserved. You can restore it later.')) return;
    try {
      await apiSend(`/api/exams/${id}`, 'DELETE');
      toast.success('Exam archived');
      navigate('/exams');
    } catch (e: any) {
      toast.error(e.message || 'Failed to archive exam');
    }
  };

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setLoading(true); setError(''); setExam(null); setPermissionScope(null);
    const fetchExam = async () => {
      try {
        const data = await apiGet(`/api/exams/${id}`, { signal: controller.signal, timeoutMs: 20000 });
        if (controller.signal.aborted) return;
        const totalPoints = data.totalMarks ?? (data.questions || []).reduce((s: number, q: any) => s + (q.points || 0), 0);
        const completed = (data.attempts || [])
          .filter((attempt: any) => attempt.isCompleted && !isVoidedExamAttempt(attempt))
          .sort((a: any, b: any) => Date.parse(b.completedAt || '') - Date.parse(a.completedAt || ''));
        const percentages = completed.map((attempt: any) => teacherExamPercentage(attempt, totalPoints))
          .filter((percent: number | null) => percent != null);
        const avgScore = percentages.length
          ? Math.round(percentages.reduce((sum: number, percent: number) => sum + percent, 0) / percentages.length * 10) / 10
          : null;
        setExam({
          id: data.id,
          access: data.access,
          ownerName: data.ownerName,
          title: data.title || 'Untitled',
          subject: data.subject?.name || '—',
          className: data.class?.name || '—',
          type: data.type || '—',
          durationMinutes: data.durationMinutes || 0,
          totalPoints,
          status: data.status || (data.type === 'MOCK' ? 'DRAFT' : 'PUBLISHED'),
          submissions: new Set(completed.map((a: any) => a.studentId)).size,
          pending: completed.filter((a: any) => a.score == null || a.state === 'PENDING_GRADING' || a.gradingStatus === 'PENDING').length,
          totalStudents: data.class?._count?.students ?? 0,
          avgScore,
          recentSubmissions: completed.slice(0, 8).map((a: any) => ({
            id: a.id,
            studentName: fullName(a.student?.user),
            studentId: a.studentId,
            score: teacherExamPercentage(a, totalPoints) == null ? null : a.score,
            total: examAttemptTotal(a, totalPoints),
            completedAt: a.completedAt || null,
            startedAt: a.startedAt || null,
          })),
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        setError(error instanceof Error ? error.message : 'Could not load this exam.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void fetchExam();
    return () => controller.abort();
  }, [id, retry]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        <span className="ml-3 text-muted-foreground">Loading exam...</span>
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="space-y-6 max-w-[1600px] mx-auto">
        <Button variant="ghost" size="sm" className="-ml-3 mb-2 text-muted-foreground hover:text-foreground" render={<Link to="/exams" />} nativeButton={false}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Exams
        </Button>
        <div className="bg-card border border-border rounded-sm p-8 text-center text-muted-foreground">
          <p role="alert">{error || 'Exam not found.'}</p>
          <Button variant="outline" className="mt-3" onClick={() => setRetry(n => n + 1)}>Try again</Button>
        </div>
      </div>
    );
  }

  if (exam.id !== id) return null;
  if (!['owner', 'editor', 'admin'].includes(exam.access)) return <Navigate to={`/exams/${id}/preview`} replace />;
  const canShare = exam.access === 'owner' || exam.access === 'admin';

  const formatTime = (start: string | null, end: string | null) => {
    if (!start || !end) return '—';
    const mins = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000);
    return mins >= 0 ? `${mins}m` : '—';
  };

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">
      <div>
        <Button variant="ghost" size="sm" className="-ml-3 mb-2 text-muted-foreground hover:text-foreground" render={<Link to="/exams" />} nativeButton={false}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Exams
        </Button>
        <header className="exam-profile-header">
          <div className="exam-profile-title">
            <h1>{exam.title}</h1>
            <p><Badge variant="secondary">{exam.status}</Badge>{exam.className}<span aria-hidden="true">·</span>{exam.subject}{exam.ownerName && <><span aria-hidden="true">·</span>Owner · {exam.ownerName}</>}</p>
          </div>
          <nav className="exam-commandbar" aria-label="Exam actions">
            <div className="exam-command-groups">
              <DropdownMenu>
                <DropdownMenuTrigger className="exam-command-trigger"><Settings size={16} />Manage exam<ChevronDown size={14} /></DropdownMenuTrigger>
                <DropdownMenuContent className="exam-command-menu" sideOffset={10}>
                  <div className="exam-menu-heading">EXAM WORKSPACE</div>
                  <DropdownMenuItem render={<Link to={`/exam2/${id}/author`} />} nativeButton={false}><Edit /><span><strong>Author content</strong><small>Question bank, content & rubrics</small></span></DropdownMenuItem>
                  <DropdownMenuItem render={<Link to={`/exam2/${id}/schedule`} />} nativeButton={false}><CalendarClock /><span><strong>Schedule</strong><small>Availability, access & release</small></span></DropdownMenuItem>
                  <DropdownMenuItem render={<Link to={`/exam2/${id}/print`} />} nativeButton={false}><Printer /><span><strong>Print exam</strong><small>Prepare a paper copy</small></span></DropdownMenuItem>
                  {user?.role === 'ADMIN' && ['PUBLISHED', 'ACTIVE', 'SCHEDULED', 'CLOSED'].includes(exam.status) && <DropdownMenuItem onClick={() => setPermissionScope('answer-key-permissions')}><KeyRound /><span><strong>Answer-key permissions</strong><small>Allow an assigned teacher to correct published answers</small></span></DropdownMenuItem>}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={handleDelete}><Trash2 /><span><strong>Archive</strong><small>Keep records, stop new attempts</small></span></DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger className="exam-command-trigger"><ListChecks size={16} />Responses<ChevronDown size={14} /></DropdownMenuTrigger>
                <DropdownMenuContent className="exam-command-menu" sideOffset={10}>
                  <div className="exam-menu-heading">STUDENT RESPONSES</div>
                  <DropdownMenuItem render={<Link to={`/exam2/${id}/invigilator`} />} nativeButton={false}><Radio /><span><strong>Monitor attempts</strong><small>Follow students during the exam</small></span></DropdownMenuItem>
                  <DropdownMenuItem render={<Link to={`/exams/${id}/results`} />} nativeButton={false}><ListChecks /><span><strong>Review student answers</strong><small>See correct, incorrect & partial responses</small></span></DropdownMenuItem>
                  <DropdownMenuItem render={<Link to={`/exam2/grading?examId=${id}`} />} nativeButton={false}><CheckCircle2 /><span><strong>Grade responses</strong><small>Award marks for written answers</small></span></DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleSyncGradebook} disabled={syncing}>{syncing ? <Loader2 className="animate-spin" /> : <BookOpenCheck />}<span><strong>{syncing ? 'Syncing…' : 'Sync to Gradebook'}</strong><small>Transfer each student’s best released score</small></span></DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="exam-command-primary">
              {canShare && <button type="button" className="exam-preview-link" onClick={() => setPermissionScope('editors')}><Users size={15} />Editing access</button>}
              <Link className="exam-preview-link" to={`/exams/${id}/preview`}><Play size={15} />Preview</Link>
              <Link className="exam-studio-link" to={`/exams/${id}/studio`}><Edit size={16} />Open in Studio</Link>
            </div>
          </nav>
        </header>
      </div>

      {permissionScope && <ExamPermissionsDialog key={`${id}/${permissionScope}`} examId={exam.id} scope={permissionScope} onClose={() => setPermissionScope(null)} />}

      <dl className="grid grid-cols-2 gap-4 border-y border-border py-4 tabular-nums sm:grid-cols-4">
        <div>
          <dt className="text-sm text-muted-foreground">Students submitted</dt>
          <dd className="mt-1 text-xl font-semibold">{exam.submissions} / {exam.totalStudents}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Average score</dt>
          <dd className="mt-1 text-xl font-semibold">{exam.avgScore != null ? `${exam.avgScore}%` : '—'}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Total points</dt>
          <dd className="mt-1 text-xl font-semibold">{exam.totalPoints}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Attempts to grade</dt>
          <dd className="mt-1 text-xl font-semibold">{exam.pending > 0
            ? <Link className="text-primary hover:underline" to={`/exam2/grading?examId=${id}`}>{exam.pending} · Grade now</Link>
            : 0}</dd>
        </div>
      </dl>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="min-w-0 lg:col-span-2 space-y-6">
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <div className="p-4 border-b border-border flex flex-wrap gap-2 justify-between items-center">
              <h2 className="font-semibold text-foreground">Recent submissions</h2>
              <Button variant="ghost" size="sm" render={<Link to={`/exams/${id}/results`} />} nativeButton={false}>Review all answers</Button>
            </div>
            <div className="p-0 overflow-x-auto">
               <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-muted-foreground font-semibold text-xs">
                  <tr>
                    <th className="px-3 py-3 sm:px-5">Student</th>
                    <th className="px-3 py-3 sm:px-5">Score</th>
                    <th className="hidden px-3 py-3 sm:table-cell sm:px-5">Time taken</th>
                    <th className="px-3 py-3 sm:px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {exam.recentSubmissions.map(sub => (
                    <tr key={sub.id} className="hover:bg-muted/50">
                      <td className="px-3 py-3 sm:px-5 font-medium text-foreground">
                        <Link to={`/students/${sub.studentId}`} className="hover:underline text-primary">{sub.studentName}</Link>
                      </td>
                      <td className="px-3 py-3 sm:px-5 text-muted-foreground">{sub.score !== null ? `${sub.score} / ${sub.total}` : 'Pending grading'}</td>
                      <td className="hidden px-3 py-3 text-muted-foreground sm:table-cell sm:px-5">{formatTime(sub.startedAt, sub.completedAt)}</td>
                      <td className="px-3 py-3 sm:px-5 text-right">
                        <Button variant="ghost" size="sm" render={<Link to={`/exams/${id}/results?attemptId=${sub.id}`} />} nativeButton={false}>Review</Button>
                      </td>
                    </tr>
                  ))}
                  {exam.recentSubmissions.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 text-center text-muted-foreground">No submissions yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-card border border-border rounded-lg p-5">
            <h2 className="font-semibold text-foreground mb-4 flex items-center">
              <Settings className="h-4 w-4 mr-2" /> Properties
            </h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-4 [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">Class Target</span>
                <span className="font-medium text-foreground">{exam.className}</span>
              </div>
              <div className="flex justify-between gap-4 [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">Subject</span>
                <span className="font-medium text-foreground">{exam.subject}</span>
              </div>
              <div className="flex justify-between gap-4 [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">Type</span>
                <span className="font-medium text-foreground">{exam.type}</span>
              </div>
               <div className="flex justify-between gap-4 [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">Timer</span>
                <span className="font-medium text-foreground">{exam.durationMinutes ? `${exam.durationMinutes} min` : 'None'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
