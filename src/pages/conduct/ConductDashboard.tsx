import { useMemo, useState } from 'react';
import {
  ShieldAlert,
  Plus,
  Loader2,
  Trash2,
  AlertTriangle,
  Search,
  X,
  CheckCircle2,
  FileDown,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useRequest } from '../../hooks/useRequest';
import { useApiList } from '../../hooks/useApiList';
import { LoadError } from '../../components/ui/load-error';
import { SCHOOL_TIME_ZONE } from '../../../shared/schoolTime';
import { LifeSelect, studentLabel, type StudentOption } from '../../components/StudentLife';
import { downloadAuthenticatedFile, apiSend } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';

interface Rule {
  id: string;
  code: string;
  article: string;
  articleOrder: number;
  title: string;
  description: string;
  severity: 'MINOR' | 'MODERATE' | 'SERIOUS';
}

interface Violation {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  className: string | null;
  ruleId: string;
  ruleCode: string;
  ruleTitle: string;
  article: string;
  severity: string;
  note: string | null;
  occurredAt: string;
  reportedByName: string;
  reportedById: string;
}

interface StudentSummary {
  total: number;
  bySeverity: { MINOR: number; MODERATE: number; SERIOUS: number };
  byRule: { ruleId: string; code: string; title: string; severity: string; count: number }[];
}

interface LoggedViolation {
  id: string;
  ruleCode: string;
  ruleTitle: string;
  severity: string;
}

const severityStyle = (s: string) =>
  s === 'SERIOUS'
    ? 'bg-destructive/10 text-destructive'
    : s === 'MODERATE'
      ? 'bg-warning/10 text-warning'
      : 'bg-muted text-muted-foreground';

const severityLabel = (s: string) => (s === 'SERIOUS' ? 'Serious' : s === 'MODERATE' ? 'Moderate' : 'Minor');

// Correct 1st/2nd/3rd/4th... suffixing, including the 11th–13th exception
// (a prior inline version always said "11st"/"12nd"/"13rd" and "21th" etc).
function ordinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export default function ConductDashboard() {
  const { hasPermission, user, isAdmin } = usePermissions();
  const canManage = hasPermission('manage_conduct');

  const people = useApiList<StudentOption>('/api/student-life/students');
  const catalog = useApiList<Rule>('/api/conduct/rules');
  const students = people.data;
  const rules = catalog.data;

  const [severityFilter, setSeverityFilter] = useState('all');
  const [studentFilter, setStudentFilter] = useState('all');

  // Report dialog
  const [open, setOpen] = useState(false);
  const [reportStudentId, setReportStudentId] = useState('');
  const [reportRuleIds, setReportRuleIds] = useState<string[]>([]);
  const [ruleSearch, setRuleSearch] = useState('');
  const [note, setNote] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [justLogged, setJustLogged] = useState<{ violations: LoggedViolation[]; studentName: string } | null>(
    null,
  );
  const [downloadingNotice, setDownloadingNotice] = useState(false);

  const params = new URLSearchParams();
  if (severityFilter !== 'all') params.set('severity', severityFilter);
  if (studentFilter !== 'all') params.set('studentId', studentFilter);
  const records = useApiList<Violation>('/api/conduct/violations' + (params.size ? '?' + params : ''));
  const violations = records.data;
  const history = useRequest<StudentSummary>(
    open && reportStudentId ? '/api/conduct/students/' + reportStudentId + '/summary' : undefined,
  );
  const summary = history.data;

  // Group rules by article for the picker, filtered by the in-dialog search box.
  const rulesByArticle = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    const filtered = q
      ? rules.filter((r) => r.code.toLowerCase().includes(q) || r.title.toLowerCase().includes(q))
      : rules;
    const map = new Map<string, Rule[]>();
    for (const r of filtered) {
      if (!map.has(r.article)) map.set(r.article, []);
      map.get(r.article)!.push(r);
    }
    return Array.from(map.entries()).sort((a, b) => (a[1][0]?.articleOrder ?? 0) - (b[1][0]?.articleOrder ?? 0));
  }, [rules, ruleSearch]);

  const selectedRules = useMemo(
    () => reportRuleIds.map((id) => rules.find((r) => r.id === id)).filter((r): r is Rule => !!r),
    [reportRuleIds, rules],
  );

  const toggleRule = (id: string) => {
    if (reportRuleIds.length >= 20 && !reportRuleIds.includes(id)) {
      toast.error('Choose up to 20 rules per report.');
      return;
    }
    setReportRuleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openReport = () => {
    setReportStudentId(studentFilter === 'all' ? '' : studentFilter);
    setReportRuleIds([]);
    setRuleSearch('');
    setNote('');
    setActionTaken('');
    setJustLogged(null);
    setOpen(true);
  };

  const submitReport = async () => {
    if (!reportStudentId) {
      toast.error('Select a student');
      return;
    }
    if (reportRuleIds.length === 0) {
      toast.error('Select at least one rule that was broken');
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiSend<{
        violations: LoggedViolation[];
        studentTotals: { minor: number; moderate: number; serious: number };
      }>('/api/conduct/violations/batch', 'POST', {
        studentId: reportStudentId,
        ruleIds: reportRuleIds,
        note: note.trim() || undefined,
        actionTaken: actionTaken.trim() || undefined,
      });
      const studentName = studentLabel(students.find((s) => s.id === reportStudentId));
      toast.success(
        `Logged ${result.violations.length} violation${result.violations.length === 1 ? '' : 's'} for ${studentName}.`,
      );
      setJustLogged({ violations: result.violations, studentName });
      records.reload();
    } catch (e: any) {
      toast.error(e.message || 'Failed to log violation');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadNotice = async () => {
    if (!justLogged || justLogged.violations.length === 0) return;
    setDownloadingNotice(true);
    try {
      const ids = justLogged.violations.map((v) => v.id).join(',');
      await downloadAuthenticatedFile(
        '/api/conduct/violations/notice?ids=' + encodeURIComponent(ids),
        'Disciplinary-Notice.pdf',
      );
    } catch (e: any) {
      toast.error(e.message || 'Failed to download the disciplinary notice');
    } finally {
      setDownloadingNotice(false);
    }
  };

  const removeViolation = async (v: Violation) => {
    if (!confirm(`Remove this record (${v.studentName} — rule ${v.ruleCode})? This cannot be undone.`)) return;
    try {
      await apiSend(`/api/conduct/violations/${v.id}`, 'DELETE');
      toast.success('Record removed');
      records.reload();
    } catch (e: any) {
      toast.error(e.message || 'Failed to remove record');
    }
  };

  // Lightweight report cards over the records currently in view (respects the
  // active filters below), so "how are we doing" is visible at a glance
  // without a separate reporting page.
  const stats = useMemo(() => {
    const byStudent = new Map<string, number>();
    let minor = 0,
      moderate = 0,
      serious = 0;
    for (const v of violations) {
      byStudent.set(v.studentId, (byStudent.get(v.studentId) || 0) + 1);
      if (v.severity === 'MINOR') minor += 1;
      else if (v.severity === 'MODERATE') moderate += 1;
      else if (v.severity === 'SERIOUS') serious += 1;
    }
    const flagged = Array.from(byStudent.values()).filter((c) => c >= 3).length;
    return { total: violations.length, minor, moderate, serious, flagged };
  }, [violations]);

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <ShieldAlert className="h-6 w-6 text-aubergine-600" /> Conduct
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Log rule violations against the school handbook and track how many times each student has broken a
            rule.
          </p>
        </div>
        {canManage && (
          <Dialog open={open} onOpenChange={(o) => !submitting && (o ? openReport() : setOpen(false))}>
            <DialogTrigger
              render={
                <Button disabled={people.loading || catalog.loading || !!people.error || !!catalog.error}>
                  <Plus className="mr-2 h-4 w-4" /> Report Violation
                </Button>
              }
            />
            <DialogContent className="sm:max-w-xl [overflow-wrap:anywhere]">
              <DialogHeader>
                <DialogTitle>{justLogged ? 'Violation Logged' : 'Report a Rule Violation'}</DialogTitle>
              </DialogHeader>

              {justLogged ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-900/20 p-4">
                    <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      Logged {justLogged.violations.length} violation
                      {justLogged.violations.length === 1 ? '' : 's'} for {justLogged.studentName}
                    </p>
                    <ul className="mt-2.5 space-y-1.5">
                      {justLogged.violations.map((v) => (
                        <li
                          key={v.id}
                          className="flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-100"
                        >
                          <span className="font-mono text-emerald-500 dark:text-emerald-400">{v.ruleCode}</span>
                          <span className="truncate">{v.ruleTitle}</span>
                          <Badge className={`${severityStyle(v.severity)} border-0 text-[11px] shrink-0`}>
                            {severityLabel(v.severity)}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Generate a printable Disciplinary Notice — with the rule(s) broken, escalation context, and
                    signature lines — to send home or file.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <LifeSelect label="Student" required value={reportStudentId} onChange={setReportStudentId}>
                      <option value="">{students.length ? 'Select student' : 'No students available'}</option>
                      {students.map((student) => (
                        <option key={student.id} value={student.id}>
                          {studentLabel(student)}
                        </option>
                      ))}
                    </LifeSelect>
                  </div>

                  {reportStudentId && (
                    <div className="rounded-lg border border-border bg-muted/50 p-3 text-xs">
                      {history.error ? (
                        <LoadError message="Could not load prior violations." onRetry={history.retry} />
                      ) : !summary ? (
                        <span className="text-muted-foreground">Loading history…</span>
                      ) : summary && summary.total > 0 ? (
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="font-semibold text-foreground">
                            {summary.total} prior violation{summary.total === 1 ? '' : 's'}:
                          </span>
                          <span className="text-muted-foreground">{summary.bySeverity.MINOR} minor</span>
                          <span className="text-muted-foreground">{summary.bySeverity.MODERATE} moderate</span>
                          <span className="text-muted-foreground">{summary.bySeverity.SERIOUS} serious</span>
                        </div>
                      ) : (
                        <span className="text-success">No prior violations on record.</span>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label>Rules broken *</Label>
                      {reportRuleIds.length > 0 && (
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {reportRuleIds.length} selected
                        </span>
                      )}
                    </div>

                    {selectedRules.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedRules.map((r) => (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1 rounded-full bg-aubergine-50 dark:bg-aubergine-900/30 text-aubergine-700 dark:text-aubergine-300 text-[11px] font-medium pl-2.5 pr-1 py-1"
                          >
                            <span className="font-mono">{r.code}</span> {r.title}
                            <button
                              type="button"
                              onClick={() => toggleRule(r.id)}
                              aria-label={`Remove ${r.code}`}
                              className="rounded-full p-1.5 hover:bg-aubergine-100 dark:hover:bg-aubergine-800"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <input
                        aria-label="Search rules"
                        value={ruleSearch}
                        onChange={(e) => setRuleSearch(e.target.value)}
                        placeholder="Search rules by code or title…"
                        className="h-9 w-full rounded-lg border border-border bg-card pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-aubergine-500/30"
                      />
                    </div>

                    <div className="max-h-60 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                      {rulesByArticle.length === 0 && (
                        <p className="p-4 text-center text-xs text-muted-foreground">
                          {rules.length === 0
                            ? 'No rules found — ask an admin to seed the conduct rule catalog.'
                            : 'No rules match your search.'}
                        </p>
                      )}
                      {rulesByArticle.map(([article, list]) => (
                        <div key={article}>
                          <div className="sticky top-0 bg-muted px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                            {article}
                          </div>
                          {list.map((r) => {
                            const checked = reportRuleIds.includes(r.id);
                            const priorForRule = summary?.byRule.find((x) => x.ruleId === r.id)?.count || 0;
                            return (
                              <label
                                key={r.id}
                                className={`flex items-start gap-2.5 px-3 py-2 cursor-pointer hover:bg-muted/50 ${checked ? 'bg-aubergine-50/60 dark:bg-aubergine-900/20' : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleRule(r.id)}
                                  className="mt-1 h-3.5 w-3.5 shrink-0 rounded border-input text-aubergine-600 focus:ring-aubergine-500"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                                    <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                                    <span className="font-medium text-foreground">{r.title}</span>
                                    <Badge
                                      className={`${severityStyle(r.severity)} border-0 text-[11px] shrink-0`}
                                    >
                                      {severityLabel(r.severity)}
                                    </Badge>
                                  </span>
                                  {reportStudentId && priorForRule > 0 && (
                                    <span className="mt-0.5 flex items-center gap-1 text-[11px] text-warning">
                                      <AlertTriangle className="h-3 w-3" /> This will be the{' '}
                                      {ordinal(priorForRule + 1)} time for this rule
                                    </span>
                                  )}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="conduct-note">Note (optional)</Label>
                    <Textarea
                      id="conduct-note"
                      maxLength={2000}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="What happened, where, and any context…"
                      rows={3}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="conduct-action">Recommended action / consequence (optional)</Label>
                    <Textarea
                      id="conduct-action"
                      maxLength={1000}
                      value={actionTaken}
                      onChange={(e) => setActionTaken(e.target.value)}
                      placeholder="e.g. Verbal warning, after-school detention, parent meeting scheduled…"
                      rows={2}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Printed on the Disciplinary Notice under "Recommended Action".
                    </p>
                  </div>
                </div>
              )}

              <DialogFooter>
                {justLogged ? (
                  <>
                    <Button variant="outline" onClick={() => setOpen(false)}>
                      Done
                    </Button>
                    <Button onClick={downloadNotice} disabled={downloadingNotice}>
                      {downloadingNotice ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      ) : (
                        <FileDown className="h-4 w-4 mr-1" />
                      )}
                      Download Disciplinary Notice
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
                      Cancel
                    </Button>
                    <Button
                      onClick={submitReport}
                      disabled={submitting || !reportStudentId || reportRuleIds.length === 0}
                    >
                      {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                      {reportRuleIds.length > 1 ? `Log ${reportRuleIds.length} Violations` : 'Log Violation'}
                    </Button>
                  </>
                )}
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {people.error && <LoadError message="Could not load student names." onRetry={people.reload} />}
      {catalog.error && <LoadError message="Could not load the rule catalog." onRetry={catalog.reload} />}
      <section className="rounded-lg border bg-card" aria-label="Conduct records">
        <div className="grid items-end gap-3 p-4 sm:grid-cols-[minmax(0,20rem)_12rem_auto]">
          <LifeSelect label="Student" value={studentFilter} onChange={setStudentFilter}>
            <option value="all">All students</option>
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {studentLabel(student)}
              </option>
            ))}
          </LifeSelect>
          <LifeSelect label="Severity" value={severityFilter} onChange={setSeverityFilter}>
            <option value="all">All severities</option>
            {['MINOR', 'MODERATE', 'SERIOUS'].map((value) => (
              <option value={value} key={value}>
                {severityLabel(value)}
              </option>
            ))}
          </LifeSelect>
          {(studentFilter !== 'all' || severityFilter !== 'all') && (
            <Button
              variant="ghost"
              className="justify-self-start"
              onClick={() => {
                setStudentFilter('all');
                setSeverityFilter('all');
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
        {records.error ? (
          <LoadError message={records.error} onRetry={records.reload} />
        ) : records.loading ? (
          <p role="status" className="p-4">
            Loading records…
          </p>
        ) : !violations.length ? (
          <p role="status" className="border-t p-8 text-center text-sm text-muted-foreground">
            {studentFilter !== 'all' || severityFilter !== 'all'
              ? 'No records match these filters.'
              : 'No conduct records yet.'}
          </p>
        ) : (
          <>
            <div
              role="status"
              className="flex flex-wrap gap-x-5 gap-y-1 border-t bg-muted/40 px-4 py-3 text-sm tabular-nums text-muted-foreground"
            >
              <strong className="text-foreground">
                {stats.total === 500 ? 'Latest ' : ''}
                {stats.total} {stats.total === 1 ? 'record' : 'records'}
              </strong>
              <span>{stats.minor} minor</span>
              <span>{stats.moderate} moderate</span>
              <span>{stats.serious} serious</span>
              {stats.flagged > 0 && (
                <span className="text-warning">
                  {stats.flagged} {stats.flagged === 1 ? 'student' : 'students'} with 3+ violations in view
                </span>
              )}
            </div>
            <ul>
              {violations.map((v) => (
                <li
                  key={v.id}
                  className="grid gap-3 border-t p-4 text-sm [overflow-wrap:anywhere] lg:grid-cols-[1fr_1.5fr_1fr_auto]"
                >
                  <div>
                    <p className="font-semibold">{v.studentName}</p>
                    <p className="text-xs text-muted-foreground">
                      {[v.studentCode, v.className].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div>
                    <p className="font-medium">
                      {v.ruleCode} · {v.ruleTitle}
                    </p>
                    <p className="text-xs text-muted-foreground">{v.article}</p>
                    {v.note && (
                      <details className="mt-1">
                        <summary className="cursor-pointer py-1 font-medium text-primary">
                          View note and action
                        </summary>
                        <p className="whitespace-pre-wrap leading-6">{v.note}</p>
                      </details>
                    )}
                  </div>
                  <div>
                    <Badge className={severityStyle(v.severity)}>{severityLabel(v.severity)}</Badge>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(v.occurredAt).toLocaleDateString('en-GB', { timeZone: SCHOOL_TIME_ZONE })} ·{' '}
                      {v.reportedByName}
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    <Button
                      variant="outline"
                      aria-label={`Download notice for ${v.studentName}, rule ${v.ruleCode}`}
                      onClick={() =>
                        downloadAuthenticatedFile(
                          '/api/conduct/violations/notice?ids=' + v.id,
                          'Disciplinary-Notice-' + v.studentCode + '.pdf',
                        ).catch((err) => toast.error(err.message))
                      }
                    >
                      <FileDown />
                      Notice
                    </Button>
                    {canManage && (isAdmin || v.reportedById === user?.id) && (
                      <Button
                        aria-label={`Delete record for ${v.studentName}, rule ${v.ruleCode}`}
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        onClick={() => removeViolation(v)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
