import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronDown, ChevronLeft, ChevronRight, Info, Loader2, MessageSquareText, Pencil, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { apiGet, apiSend } from '../../lib/api';
import { useAuth } from '../../providers/AuthProvider';
import {
  CRITERION_LABELS, LEVEL_LABELS, PARTICIPATION_CRITERIA, monthLabel, scoreTotal, shiftMonth,
  type DutyAverage, type DutyCriterion, type ManualCriterion, type MonthScores, type ParticipationCriterion, type RubricEntry, type ScoreTotal,
} from '../../../shared/participation';
import { formatScore, totalLabel } from '../../components/participation/ParticipationSummary';

type ClassOption = { id: string; name: string; level: string; students: number };
type Draft = Record<ManualCriterion, number | null> & {
  cookingOverride: number | null;
  cleaningOverride: number | null;
  overrideReason: string;
  comment: string;
};
type SheetRow = {
  studentId: string;
  name: string;
  studentCode: string;
  boarding: boolean;
  rating: (Omit<Draft, 'overrideReason' | 'comment'> & { overrideReason: string | null; comment: string | null; ratedByName: string | null; updatedAt: string }) | null;
  duty: Record<DutyCriterion, DutyAverage>;
  scores: MonthScores;
  total: ScoreTotal;
};
type Rubric = Record<ParticipationCriterion, RubricEntry>;

const LEVELS = [5, 4, 3, 2, 1] as const;
const scoreSelectClass = 'h-9 w-full min-w-0 appearance-none border border-input bg-background pl-2 pr-10 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
const selectClass = 'h-9 w-full min-w-0 border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

const draftFrom = (row: SheetRow): Draft => ({
  english: row.rating?.english ?? null,
  presence: row.rating?.presence ?? null,
  extracurricular: row.rating?.extracurricular ?? null,
  respect: row.rating?.respect ?? null,
  cookingOverride: row.rating?.cookingOverride ?? null,
  cleaningOverride: row.rating?.cleaningOverride ?? null,
  overrideReason: row.rating?.overrideReason ?? '',
  comment: row.rating?.comment ?? '',
});

const sameDraft = (a: Draft, b: Draft) => (Object.keys(a) as Array<keyof Draft>).every((key) => (a[key] ?? '') === (b[key] ?? ''));

const draftScores = (draft: Draft, duty: Record<DutyCriterion, DutyAverage>): MonthScores => ({
  cooking: draft.cookingOverride ?? duty.cooking.value,
  cleaning: draft.cleaningOverride ?? duty.cleaning.value,
  english: draft.english,
  presence: draft.presence,
  extracurricular: draft.extracurricular,
  respect: draft.respect,
});

const needsReason = (draft: Draft) => (draft.cookingOverride !== null || draft.cleaningOverride !== null) && !draft.overrideReason.trim();

function SelectArrow() {
  return <ChevronDown className="pointer-events-none absolute right-5 top-[18px] size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />;
}

function ScoreSelect({ id, label, value, onChange }: { id: string; label: string; value: number | null; onChange: (value: number | null) => void }) {
  return (
    <div className="relative min-w-0">
      <select id={id} aria-label={label} aria-describedby={`${id}-level`} className={scoreSelectClass} value={value ?? ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
        <option value="">—</option>
        {LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
      </select>
      <SelectArrow />
      <p id={`${id}-level`} className="mt-1 truncate text-[11px] leading-4 text-muted-foreground">{value === null ? 'Not rated' : LEVEL_LABELS[value]}</p>
    </div>
  );
}

function DutySelect({ id, label, duty, value, onChange }: { id: string; label: string; duty: DutyAverage; value: number | null; onChange: (value: number | null) => void }) {
  const counts = duty.counted ? `${duty.counted} rated${duty.missed ? `, ${duty.missed} missed` : ''}` : 'No rated duties';
  return (
    <div className="relative min-w-0">
      <select id={id} aria-label={label} aria-describedby={`${id}-note`} className={`${scoreSelectClass} ${value !== null ? 'border-warning' : ''}`} value={value ?? ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
        <option value="">{duty.value === null ? 'Auto —' : `Auto ${formatScore(duty.value)}`}</option>
        {LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
      </select>
      <SelectArrow />
      <p id={`${id}-note`} className={`mt-1 truncate text-[11px] leading-4 ${value !== null ? 'font-medium text-warning' : 'text-muted-foreground'}`} title={counts}>
        {value !== null ? `Changed from ${duty.value === null ? 'none' : formatScore(duty.value)}` : counts}
      </p>
    </div>
  );
}

function GuidePanel({ criterion, rubric, onClose }: { criterion: ParticipationCriterion; rubric: Rubric; onClose: () => void }) {
  const entry = rubric[criterion];
  return (
    <section aria-labelledby="guide-panel-title" className="border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="guide-panel-title" className="font-semibold text-foreground">{CRITERION_LABELS[criterion]}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{entry.guidance}</p>
        </div>
        <Button variant="ghost" size="icon-lg" onClick={onClose} aria-label="Close scoring guide"><X aria-hidden="true" /></Button>
      </div>
      <dl className="mt-3 grid gap-px border border-border bg-border sm:grid-cols-5">
        {LEVELS.map((level) => (
          <div key={level} className="bg-card p-3">
            <dt className="text-sm font-semibold text-foreground">{level} · {LEVEL_LABELS[level]}</dt>
            <dd className="mt-1 text-xs leading-5 text-muted-foreground">{entry.descriptors[String(level) as '1']}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function RubricEditor({ rubric, canEdit, onSaved }: { rubric: Rubric; canEdit: boolean; onSaved: (rubric: Rubric) => void }) {
  const [editing, setEditing] = useState<ParticipationCriterion | null>(null);
  const [form, setForm] = useState<RubricEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const start = (criterion: ParticipationCriterion) => {
    setEditing(criterion);
    setForm(JSON.parse(JSON.stringify(rubric[criterion])));
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const updated = await apiSend<Rubric>('/api/participation/rubric', 'PUT', form);
      onSaved(updated);
      setEditing(null);
      toast.success(`${CRITERION_LABELS[form.criterion]} guide saved`);
    } catch (error: any) {
      toast.error(error.message || 'The scoring guide could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
        Every teacher scores against the same descriptions, so a 4 means the same thing in every class.{canEdit ? ' Edit a description if it does not fit how the school works.' : ' Only an administrator can change them.'}
      </p>
      {PARTICIPATION_CRITERIA.map((criterion) => {
        const entry = rubric[criterion];
        const isEditing = editing === criterion && form;
        return (
          <section key={criterion} aria-labelledby={`rubric-${criterion}`} className="border border-border bg-card">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div className="min-w-0">
                <h2 id={`rubric-${criterion}`} className="font-semibold text-foreground">{CRITERION_LABELS[criterion]}</h2>
                {!isEditing && <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">{entry.guidance}</p>}
              </div>
              {canEdit && !isEditing && <Button variant="outline" size="sm" onClick={() => start(criterion)}><Pencil aria-hidden="true" /> Edit</Button>}
            </div>
            {isEditing ? (
              <div className="space-y-4 px-5 py-4">
                <div className="space-y-1.5">
                  <Label htmlFor={`guidance-${criterion}`}>Note for teachers</Label>
                  <Textarea id={`guidance-${criterion}`} value={form.guidance} maxLength={400} onChange={(event) => setForm({ ...form, guidance: event.target.value })} className="min-h-16" />
                </div>
                {LEVELS.map((level) => (
                  <div key={level} className="space-y-1.5">
                    <Label htmlFor={`descriptor-${criterion}-${level}`}>{level} · {LEVEL_LABELS[level]}</Label>
                    <Textarea id={`descriptor-${criterion}-${level}`} value={form.descriptors[String(level) as '1']} maxLength={300}
                      onChange={(event) => setForm({ ...form, descriptors: { ...form.descriptors, [String(level)]: event.target.value } })} className="min-h-14" />
                  </div>
                ))}
                <div className="flex gap-2">
                  <Button onClick={() => void save()} disabled={saving}>{saving ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Save aria-hidden="true" />} Save guide</Button>
                  <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
                </div>
              </div>
            ) : (
              <dl className="divide-y divide-border">
                {LEVELS.map((level) => (
                  <div key={level} className="grid gap-1 px-5 py-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
                    <dt className="text-sm font-semibold text-foreground">{level} · {LEVEL_LABELS[level]}</dt>
                    <dd className="text-sm leading-6 text-muted-foreground">{entry.descriptors[String(level) as '1']}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        );
      })}
    </div>
  );
}

export default function ParticipationPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'guide' ? 'guide' : 'score';
  const [classes, setClasses] = useState<ClassOption[] | null>(null);
  const [currentMonth, setCurrentMonth] = useState<string>('');
  const [rubric, setRubric] = useState<Rubric | null>(null);
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [guide, setGuide] = useState<ParticipationCriterion | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  const classId = params.get('class') || '';
  const requestedMonth = params.get('month');
  const month = requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) && (!currentMonth || requestedMonth <= currentMonth) ? requestedMonth : currentMonth;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiGet<{ currentMonth: string; classes: ClassOption[] }>('/api/participation/classes'),
      apiGet<Rubric>('/api/participation/rubric'),
    ]).then(([classData, rubricData]) => {
      if (cancelled) return;
      setClasses(classData.classes);
      setCurrentMonth(classData.currentMonth);
      setRubric(rubricData);
    }).catch((error) => {
      if (!cancelled) setLoadError(error.message || 'Classes could not be loaded.');
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (classes && classes.length > 0 && !classId) {
      setParams((current) => { const next = new URLSearchParams(current); next.set('class', (classes.find((item) => item.students > 0) ?? classes[0]).id); return next; }, { replace: true });
    }
  }, [classes, classId, setParams]);

  const loadSheet = useCallback(async () => {
    if (!classId || !month || !currentMonth) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiGet<{ rows: SheetRow[] }>(`/api/participation/sheet?classId=${encodeURIComponent(classId)}&month=${month}`);
      setRows(data.rows);
      setDrafts(Object.fromEntries(data.rows.map((row) => [row.studentId, draftFrom(row)])));
      setRowErrors({});
      setOpenRow(null);
    } catch (error: any) {
      setLoadError(error.message || 'Scores could not be loaded.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [classId, month, currentMonth]);

  useEffect(() => { void loadSheet(); }, [loadSheet]);

  const changed = useMemo(() => rows.filter((row) => drafts[row.studentId] && !sameDraft(drafts[row.studentId], draftFrom(row))), [rows, drafts]);

  useEffect(() => {
    if (!changed.length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed.length]);

  const confirmLeave = () => changed.length === 0 || window.confirm(`You have unsaved scores for ${changed.length} ${changed.length === 1 ? 'student' : 'students'}. Leave without saving?`);

  const setParam = (key: string, value: string) => {
    if (!confirmLeave()) return;
    setParams((current) => { const next = new URLSearchParams(current); next.set(key, value); return next; });
  };

  const update = (studentId: string, patch: Partial<Draft>) => {
    setDrafts((current) => ({ ...current, [studentId]: { ...current[studentId], ...patch } }));
    setRowErrors((current) => { const next = { ...current }; delete next[studentId]; return next; });
  };

  const saveAll = async () => {
    const missingReason = changed.filter((row) => needsReason(drafts[row.studentId]));
    if (missingReason.length) {
      setRowErrors(Object.fromEntries(missingReason.map((row) => [row.studentId, 'Give a reason for changing the duty score.'])));
      setOpenRow(missingReason[0].studentId);
      toast.error('Add a reason where a duty score was changed.');
      return;
    }
    setSaving(true);
    const errors: Record<string, string> = {};
    const saved: Record<string, SheetRow> = {};
    for (const row of changed) {
      const draft = drafts[row.studentId];
      try {
        const result = await apiSend<SheetRow | null>(`/api/participation/ratings/${row.studentId}/${month}`, 'PUT', {
          ...draft,
          overrideReason: draft.overrideReason.trim() || null,
          comment: draft.comment.trim() || null,
        });
        if (result) saved[row.studentId] = result;
      } catch (error: any) {
        errors[row.studentId] = error.message || 'Could not save.';
      }
    }
    setRows((current) => current.map((row) => saved[row.studentId] ?? row));
    setDrafts((current) => ({ ...current, ...Object.fromEntries(Object.entries(saved).map(([id, row]) => [id, draftFrom(row)])) }));
    setRowErrors(errors);
    setSaving(false);
    const failed = Object.keys(errors).length;
    if (failed) toast.error(`${failed} ${failed === 1 ? 'student was' : 'students were'} not saved. See the highlighted rows.`);
    else toast.success(`Scores saved for ${Object.keys(saved).length} ${Object.keys(saved).length === 1 ? 'student' : 'students'}`);
  };

  const canEditRubric = user?.role === 'ADMIN';
  const selectedClass = classes?.find((item) => item.id === classId);
  const atLatest = !!currentMonth && month >= currentMonth;

  const rowEditor = (row: SheetRow, draft: Draft) => (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={`comment-${row.studentId}`}>Comment <span className="font-normal text-muted-foreground">(the student and family can read this)</span></Label>
        <Textarea id={`comment-${row.studentId}`} value={draft.comment} maxLength={600} className="min-h-16"
          placeholder="One strength and one next step, for example: Always first to help in the kitchen. Next: speak English at meals."
          onChange={(event) => update(row.studentId, { comment: event.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`reason-${row.studentId}`}>Reason for changing a duty score{(draft.cookingOverride !== null || draft.cleaningOverride !== null) && <span className="text-destructive"> *</span>}</Label>
        <Input id={`reason-${row.studentId}`} value={draft.overrideReason} maxLength={300}
          disabled={draft.cookingOverride === null && draft.cleaningOverride === null}
          placeholder={draft.cookingOverride === null && draft.cleaningOverride === null ? 'Only needed when you change Cooking or Cleaning' : 'For example: was sick for two duties'}
          aria-invalid={rowErrors[row.studentId] ? true : undefined}
          onChange={(event) => update(row.studentId, { overrideReason: event.target.value })} />
        <p className="text-xs text-muted-foreground">Staff see this reason. Students and families do not.</p>
      </div>
    </div>
  );

  const scoreControls = (row: SheetRow, draft: Draft, criterion: ParticipationCriterion, idPrefix: string) => {
    const label = `${CRITERION_LABELS[criterion]} for ${row.name}`;
    if (criterion === 'cooking' || criterion === 'cleaning') {
      const key = criterion === 'cooking' ? 'cookingOverride' : 'cleaningOverride';
      return <DutySelect id={`${idPrefix}-${criterion}-${row.studentId}`} label={label} duty={row.duty[criterion]} value={draft[key]} onChange={(value) => update(row.studentId, { [key]: value })} />;
    }
    return <ScoreSelect id={`${idPrefix}-${criterion}-${row.studentId}`} label={label} value={draft[criterion as ManualCriterion]} onChange={(value) => update(row.studentId, { [criterion]: value })} />;
  };

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.035em] text-foreground">Out-of-class participation</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Score each student once a month from 1 to 5 in six areas of school life. Cooking and cleaning come from duty ratings. The term average prints on the report card, separate from academic grades.
          </p>
        </div>
        <div role="tablist" aria-label="Participation views" className="inline-flex shrink-0 border border-border bg-card p-1">
          {(['score', 'guide'] as const).map((key) => (
            <button key={key} role="tab" type="button" aria-selected={tab === key}
              onClick={() => setParams((current) => { const next = new URLSearchParams(current); if (key === 'guide') next.set('tab', 'guide'); else next.delete('tab'); return next; })}
              className={`min-h-9 px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${tab === key ? 'bg-academic-navy-deep text-white' : 'text-muted-foreground hover:text-foreground'}`}>
              {key === 'score' ? 'Score students' : 'Scoring guide'}
            </button>
          ))}
        </div>
      </header>

      {tab === 'guide' ? (
        rubric ? <RubricEditor rubric={rubric} canEdit={canEditRubric} onSaved={setRubric} /> : <p className="text-sm text-muted-foreground" role="status">Loading the scoring guide…</p>
      ) : (
        <>
          <section aria-label="Choose class and month" className="flex flex-col gap-4 border border-border bg-card p-4 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-sm">
              <Label htmlFor="participation-class">Class</Label>
              <select id="participation-class" className={`${selectClass} h-10`} value={classId} disabled={!classes?.length} onChange={(event) => setParam('class', event.target.value)}>
                {!classes && <option value="">Loading…</option>}
                {classes?.length === 0 && <option value="">No classes assigned to you</option>}
                {classes?.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.level}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <span id="participation-month-label" className="text-sm font-medium leading-none text-foreground">Month</span>
              <div className="flex items-center" role="group" aria-labelledby="participation-month-label">
                <Button variant="outline" size="icon" aria-label="Previous month" disabled={!month} onClick={() => setParam('month', shiftMonth(month, -1))}><ChevronLeft aria-hidden="true" /></Button>
                <p className="min-w-40 px-3 text-center text-sm font-semibold text-foreground" aria-live="polite">{month ? monthLabel(month) : '…'}</p>
                <Button variant="outline" size="icon" aria-label="Next month" disabled={!month || atLatest} onClick={() => setParam('month', shiftMonth(month, 1))}><ChevronRight aria-hidden="true" /></Button>
              </div>
            </div>
          </section>

          {guide && rubric && <GuidePanel criterion={guide} rubric={rubric} onClose={() => setGuide(null)} />}

          {loadError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 border border-destructive/40 bg-card p-4 text-sm">
              <p className="text-destructive">{loadError}</p>
              <Button variant="outline" size="sm" onClick={() => void loadSheet()}>Try again</Button>
            </div>
          ) : loading && rows.length === 0 ? (
            <p className="border border-border bg-card p-10 text-center text-sm text-muted-foreground" role="status">Loading students…</p>
          ) : classes?.length === 0 ? (
            <p className="border border-border bg-card p-10 text-center text-sm text-muted-foreground">You are not assigned to a class yet. Ask an administrator to add you to your class.</p>
          ) : rows.length === 0 ? (
            <p className="border border-border bg-card p-10 text-center text-sm text-muted-foreground">{selectedClass ? `${selectedClass.name} has no active students.` : 'Choose a class.'}</p>
          ) : (
            <>
              <div className={`hidden border border-border bg-card md:block ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[960px] table-fixed text-left text-sm">
                    <caption className="sr-only">Participation scores for {selectedClass?.name}, {monthLabel(month)}. Choose a column name to see its scoring guide.</caption>
                    <colgroup>
                      <col className="w-[190px]" />
                      {PARTICIPATION_CRITERIA.map((criterion) => <col key={criterion} />)}
                      <col className="w-[96px]" />
                      <col className="w-[52px]" />
                    </colgroup>
                    <thead className="border-b border-border bg-muted text-xs text-muted-foreground">
                      <tr>
                        <th scope="col" className="sticky left-0 z-[1] bg-muted px-4 py-2.5 font-semibold">Student</th>
                        {PARTICIPATION_CRITERIA.map((criterion) => (
                          <th key={criterion} scope="col" className="px-2 py-2.5 font-semibold">
                            <button type="button" onClick={() => setGuide(guide === criterion ? null : criterion)} aria-expanded={guide === criterion}
                              className="inline-flex items-center gap-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                              {CRITERION_LABELS[criterion]} <Info className="size-3.5 shrink-0" aria-hidden="true" />
                            </button>
                          </th>
                        ))}
                        <th scope="col" className="px-2 py-2.5 font-semibold">Total</th>
                        <th scope="col" className="px-2 py-2.5"><span className="sr-only">Comment</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rows.map((row) => {
                        const draft = drafts[row.studentId];
                        if (!draft) return null;
                        const total = scoreTotal(draftScores(draft, row.duty));
                        const dirty = !sameDraft(draft, draftFrom(row));
                        const error = rowErrors[row.studentId];
                        const open = openRow === row.studentId;
                        return [
                          <tr key={row.studentId} className={`align-top ${error ? 'bg-destructive/5' : dirty ? 'bg-warning/5' : ''}`}>
                            <th scope="row" className="sticky left-0 z-[1] bg-card px-4 py-3 font-medium text-foreground">
                              <Link to={`/participation/students/${row.studentId}`} className="hover:underline">{row.name}</Link>
                              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{row.studentCode}{row.boarding ? ' · Boarding' : ''}</span>
                              {dirty && <span className="mt-1 block text-[11px] font-medium text-warning">Not saved</span>}
                              {error && <span className="mt-1 block text-[11px] font-medium text-destructive">{error}</span>}
                            </th>
                            {PARTICIPATION_CRITERIA.map((criterion) => <td key={criterion} className="px-2 py-3">{scoreControls(row, draft, criterion, 'grid')}</td>)}
                            <td className="px-2 py-3">
                              <span className="font-semibold tabular-nums text-foreground">{totalLabel(total)}</span>
                              {total.rated > 0 && !total.complete && <span className="block text-[11px] text-muted-foreground">{total.rated} of 6 rated</span>}
                            </td>
                            <td className="px-1 py-3">
                              <Button variant={draft.comment ? 'outline' : 'ghost'} size="icon-lg" aria-expanded={open} aria-controls={`row-editor-${row.studentId}`}
                                aria-label={`${open ? 'Hide' : 'Show'} comment and reason for ${row.name}`} onClick={() => setOpenRow(open ? null : row.studentId)}>
                                <MessageSquareText aria-hidden="true" />
                              </Button>
                            </td>
                          </tr>,
                          open ? (
                            <tr key={`${row.studentId}-editor`} id={`row-editor-${row.studentId}`} className="bg-muted/30">
                              <td colSpan={9} className="px-4 py-4">{rowEditor(row, draft)}</td>
                            </tr>
                          ) : null,
                        ];
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <ul className="space-y-3 md:hidden">
                {rows.map((row) => {
                  const draft = drafts[row.studentId];
                  if (!draft) return null;
                  const total = scoreTotal(draftScores(draft, row.duty));
                  const dirty = !sameDraft(draft, draftFrom(row));
                  const error = rowErrors[row.studentId];
                  return (
                    <li key={row.studentId} className={`border bg-card p-4 ${error ? 'border-destructive/60' : dirty ? 'border-warning' : 'border-border'}`}>
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0">
                          <Link to={`/participation/students/${row.studentId}`} className="font-semibold text-foreground hover:underline">{row.name}</Link>
                          <p className="text-xs text-muted-foreground">{row.studentCode}{dirty ? ' · Not saved' : ''}</p>
                        </div>
                        <p className="shrink-0 font-semibold tabular-nums text-foreground">{totalLabel(total)}</p>
                      </div>
                      {error && <p className="mt-2 text-xs font-medium text-destructive">{error}</p>}
                      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
                        {PARTICIPATION_CRITERIA.map((criterion) => (
                          <div key={criterion} className="min-w-0 space-y-1">
                            <Label htmlFor={`card-${criterion}-${row.studentId}`} className="text-xs">{CRITERION_LABELS[criterion]}</Label>
                            {scoreControls(row, draft, criterion, 'card')}
                          </div>
                        ))}
                      </div>
                      <details className="mt-3 border-t border-border pt-3" open={!!error}>
                        <summary className="cursor-pointer text-sm font-medium text-primary">Comment and reason</summary>
                        <div className="mt-3">{rowEditor(row, draft)}</div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {rows.length > 0 && (
            <p className="text-xs leading-5 text-muted-foreground">
              Cooking and cleaning are the average of this month’s duty ratings on the Duties page. Missed or failed duties count as 1; excused ones are left out. Choose a number only to change that average, and give a reason.
            </p>
          )}
        </>
      )}

      {tab === 'score' && rows.length > 0 && (
        <div className="sticky bottom-0 z-20 border border-foreground bg-card py-3 pl-4 pr-4 sm:pr-20">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
              {changed.length ? `${changed.length} ${changed.length === 1 ? 'student has' : 'students have'} unsaved scores.` : rows.length ? `All scores for ${monthLabel(month)} are saved.` : ''}
            </p>
            <Button onClick={() => void saveAll()} disabled={!changed.length || saving}>
              {saving ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Save aria-hidden="true" />}
              {saving ? 'Saving…' : 'Save scores'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
