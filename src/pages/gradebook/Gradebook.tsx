import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { CalendarDays, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { apiSend } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';
import { formatDateOnly } from '../../lib/dates';
import { useGradeLeaveGuard } from '../../lib/useGradeLeaveGuard';
import { schoolDateKey } from '../../../shared/schoolTime';
import {
  MAX_GRADE_ITEM_MARKS,
  normalizeGradeItemTitle,
  parseCategoryWeight,
  parseGradeItemMaxMarks,
} from '../../../shared/gradebook';
import { CATEGORY_LABELS, gradeChanges, type Gradebook, type GradeDraft, type GradeItem } from './gradebookModel';
import { GradeSummary } from './GradeSummary';
import { GradeFilters, GradeLoadError } from './GradeFilters';
import { GradeEntry } from './GradeEntry';
import { useGradebookScope, useGradeQuery } from './useGradebook';

const tabStyle =
  'h-11 flex-none px-3 font-semibold text-muted-foreground data-active:text-primary dark:data-active:text-primary data-active:after:bg-primary after:bottom-0';
const emptyItem = () => ({ title: '', category: 'ASSIGNMENT', maxMarks: '100', date: schoolDateKey() });

export default function GradebookPage() {
  const { hasPermission } = usePermissions();
  const canManage = hasPermission('manage_grades');
  const scope = useGradebookScope();
  const { classId, classQuery, subjectId, params } = scope;
  const { data, loading, error, reload } = useGradeQuery<Gradebook>(classId ? `/api/gradebook?${params}` : null);
  const [section, setSection] = useState('summary');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [drafts, setDrafts] = useState<Record<string, GradeDraft>>({});
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [newItem, setNewItem] = useState(emptyItem);
  const [saving, setSaving] = useState('');
  const [writeError, setWriteError] = useState('');
  const writeInProgress = useRef(false);
  const writeAlert = useRef<HTMLDivElement>(null);

  const activeItem = data?.items.find((item) => item.id === selected) ?? data?.items.at(-1);
  const changes = gradeChanges(data?.rows ?? [], activeItem, drafts);
  const weights = { ...data?.weights, ...weightDrafts };
  const parsedWeights = Object.fromEntries(
    Object.entries(weights).map(([key, value]) => [key, parseCategoryWeight(value)]),
  );
  const weightTotal = Object.values(parsedWeights).reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const weightsAreValid = Object.values(parsedWeights).every((value) => value != null) && weightTotal > 0;
  const weightsChanged = Object.keys(weightDrafts).some((key) => parsedWeights[key] !== data?.weights[key]);
  const titleIsValid = normalizeGradeItemTitle(newItem.title) != null;
  const parsedMaxMarks = parseGradeItemMaxMarks(newItem.maxMarks);
  const canCreateItem = titleIsValid && parsedMaxMarks != null && newItem.date;
  const busy = Boolean(saving);
  const itemChanged =
    section === 'entry' &&
    (adding || Boolean(data && !activeItem)) &&
    Boolean(
      newItem.title ||
      newItem.maxMarks !== '100' ||
      newItem.category !== 'ASSIGNMENT' ||
      newItem.date !== schoolDateKey(),
    );
  const dirty = changes.changed.size > 0 || weightsChanged || itemChanged;
  const canLeave = useGradeLeaveGuard(dirty, busy, 'Discard your unsaved gradebook changes?');

  function clearDrafts() {
    setDrafts({});
    setWeightDrafts({});
    setNewItem(emptyItem());
    setAdding(false);
    setWriteError('');
  }

  function beforeChange() {
    if (!canLeave()) return false;
    clearDrafts();
    setQuery('');
    setSelected('');
    return true;
  }

  async function save(action: string, write: () => Promise<string>) {
    if (!data || writeInProgress.current) return;
    writeInProgress.current = true;
    setSaving(action);
    setWriteError('');
    try {
      const message = await write();
      clearDrafts();
      reload();
      toast.success(message);
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : 'Could not save. Please try again.');
      requestAnimationFrame(() => writeAlert.current?.focus());
    } finally {
      setSaving('');
      writeInProgress.current = false;
    }
  }

  function createItem() {
    if (!canCreateItem || !classId) return;
    void save('create', async () => {
      const created = await apiSend<GradeItem>('/api/grade-items', 'POST', {
        ...newItem,
        title: newItem.title.trim(),
        maxMarks: parsedMaxMarks,
        classId,
        subjectId: subjectId === 'all' ? null : subjectId,
      });
      setSelected(created.id);
      return 'Grade item added';
    });
  }

  function deleteItem() {
    if (!activeItem || dirty) return;
    const message = activeItem.homeworkId
      ? `Remove “${activeItem.title}” and its marks from the gradebook? The original homework, submissions and feedback will stay in Homework.`
      : `Delete “${activeItem.title}” and all its marks?`;
    if (!confirm(message)) return;
    void save('delete', async () => {
      await apiSend(`/api/grade-items/${activeItem.id}`, 'DELETE');
      setSelected('');
      return 'Grade item deleted';
    });
  }

  function saveEntries() {
    if (!activeItem || activeItem.homeworkId || changes.invalid.size || !changes.entries.length) return;
    void save('marks', async () => {
      const result = await apiSend<{ changed: number }>('/api/grades/bulk', 'POST', {
        gradeItemId: activeItem.id,
        expectedMaxMarks: activeItem.maxMarks,
        entries: changes.entries,
      });
      return `Saved ${result.changed} ${result.changed === 1 ? 'change' : 'changes'}`;
    });
  }

  function saveWeights() {
    if (!weightsAreValid || !weightsChanged) return;
    void save('weights', async () => {
      await apiSend('/api/category-weights', 'PUT', { classId, weights: parsedWeights });
      return 'Weights saved';
    });
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 pb-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Gradebook</h1>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
            {section === 'summary'
              ? 'Choose a student to see marks and feedback.'
              : section === 'entry'
                ? 'Record marks and feedback for one item at a time.'
                : 'Set how much each category counts toward the class grade.'}
          </p>
        </div>
        <GradeFilters scope={scope} disabled={busy} beforeChange={beforeChange} />
      </header>
      <Tabs
        value={section}
        onValueChange={(value) => {
          if (value === section || !canLeave()) return;
          clearDrafts();
          setSection(value);
        }}
        className="min-w-0 gap-0 overflow-hidden rounded-lg border border-border bg-card"
      >
        <div className="overflow-x-auto border-b border-border px-2">
          <TabsList
            variant="line"
            aria-label="Gradebook sections"
            className="group-data-horizontal/tabs:h-12 w-max justify-start gap-1"
          >
            <TabsTrigger className={tabStyle} value="summary">
              Summary
            </TabsTrigger>
            {canManage && (
              <TabsTrigger className={tabStyle} value="entry">
                Grade entry
              </TabsTrigger>
            )}
            {canManage && (
              <TabsTrigger className={tabStyle} value="weights">
                Weights
              </TabsTrigger>
            )}
          </TabsList>
        </div>
        {classQuery.error ? (
          <GradeLoadError error={classQuery.error} retry={classQuery.reload} />
        ) : classQuery.loading || loading ? (
          <p role="status" className="py-14 text-center text-muted-foreground">
            Loading gradebook…
          </p>
        ) : error ? (
          <GradeLoadError error={error} retry={reload} />
        ) : !data ? (
          <p className="p-6 text-sm text-muted-foreground">No classes available.</p>
        ) : (
          <>
            {writeError && (
              <div
                role="alert"
                ref={writeAlert}
                tabIndex={-1}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-destructive/5 px-4 py-3 text-sm"
              >
                <p>
                  {writeError} {dirty && 'Your edits are still here.'}
                </p>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (canLeave()) {
                      clearDrafts();
                      reload();
                    }
                  }}
                >
                  Reload grades
                </Button>
              </div>
            )}
            <TabsContent value="summary">
              <GradeSummary data={data} query={query} onSearch={setQuery} />
            </TabsContent>
            {canManage && (
              <TabsContent value="entry" className="min-w-0">
                <div className="flex items-end justify-between gap-3 p-4 pb-2">
                  <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-md">
                    <Label htmlFor="grade-item-picker">Grade item</Label>
                    <Select
                      value={activeItem?.id ?? ''}
                      onValueChange={(id) => {
                        if (!id || id === activeItem?.id || !canLeave()) return;
                        clearDrafts();
                        setSelected(id);
                      }}
                      disabled={busy || !activeItem}
                    >
                      <SelectTrigger id="grade-item-picker" className="min-h-11 w-full min-w-0">
                        <SelectValue placeholder="No grade items">
                          {activeItem && (
                            <span className="block min-w-0 truncate" title={activeItem.title}>
                              {activeItem.title}
                            </span>
                          )}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {data.items
                          .slice()
                          .reverse()
                          .map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              {item.title} · {CATEGORY_LABELS[item.category]} · {formatDateOnly(item.date)}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {activeItem && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        if (!canLeave()) return;
                        clearDrafts();
                        setAdding(!adding);
                      }}
                    >
                      {adding ? (
                        'Cancel'
                      ) : (
                        <>
                          <Plus className="size-4" />
                          Add item
                        </>
                      )}
                    </Button>
                  )}
                </div>
                {adding || !activeItem ? (
                  <fieldset disabled={busy} className="min-w-0 border-t border-border p-4">
                    <h2 className="text-lg font-semibold">New grade item</h2>
                    <p className="mb-4 text-sm text-muted-foreground">
                      {subjectId === 'all'
                        ? 'This item will count toward the class grade. Select a subject above to assign it to that subject.'
                        : 'This item will count toward the selected subject.'}
                    </p>
                    <form
                      className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 2xl:grid-cols-[minmax(16rem,2fr)_minmax(9rem,1fr)_minmax(8rem,.75fr)_minmax(9rem,.9fr)_auto]"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void createItem();
                      }}
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor="grade-item-title">Title</Label>
                        <Input
                          id="grade-item-title"
                          value={newItem.title}
                          maxLength={120}
                          autoFocus={adding}
                          aria-invalid={newItem.title.length > 0 && !titleIsValid}
                          onChange={(event) =>
                            setNewItem((current) => ({ ...current, title: event.target.value }))
                          }
                          placeholder="e.g. Algebra Quiz 1"
                          className="h-10"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="grade-item-category">Category</Label>
                        <Select
                          value={newItem.category}
                          onValueChange={(value) => setNewItem((current) => ({ ...current, category: value }))}
                        >
                          <SelectTrigger id="grade-item-category" className="min-h-11 w-full">
                            <SelectValue>{CATEGORY_LABELS[newItem.category]}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="grade-item-max-marks">Max marks</Label>
                        <Input
                          id="grade-item-max-marks"
                          type="number"
                          min="0"
                          max={MAX_GRADE_ITEM_MARKS}
                          step="any"
                          value={newItem.maxMarks}
                          aria-invalid={newItem.maxMarks.length > 0 && parsedMaxMarks == null}
                          onChange={(event) =>
                            setNewItem((current) => ({ ...current, maxMarks: event.target.value }))
                          }
                          className="h-10"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="grade-item-date">Date</Label>
                        <div className="relative">
                          <CalendarDays className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="grade-item-date"
                            type="date"
                            value={newItem.date}
                            onChange={(event) =>
                              setNewItem((current) => ({ ...current, date: event.target.value }))
                            }
                            className="h-10 pl-9"
                          />
                        </div>
                      </div>
                      <Button
                        type="submit"
                        size="lg"
                        disabled={saving === 'create' || !canCreateItem}
                        className="mt-auto h-10 rounded-lg bg-primary px-5 text-primary-foreground hover:bg-primary/90 "
                      >
                        {saving === 'create' ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Plus className="size-4" />
                        )}
                        {saving === 'create' ? 'Adding…' : 'Add item'}
                      </Button>
                    </form>
                  </fieldset>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 text-xs text-muted-foreground">
                      <p>
                        {CATEGORY_LABELS[activeItem.category]} · {formatDateOnly(activeItem.date)} ·{' '}
                        {scope.subjects.find((s) => s.id === activeItem.subjectId)?.name ||
                          (activeItem.subjectId ? 'Subject grade' : 'Class grade')}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {activeItem.homeworkId && (
                          <Link
                            className="font-semibold text-primary hover:underline"
                            to={`/teacher/homework/${activeItem.homeworkId}`}
                          >
                            Edit in homework
                          </Link>
                        )}
                        <Button variant="ghost" size="sm" disabled={busy || dirty} onClick={deleteItem}>
                          <Trash2 className="size-4" />
                          {activeItem.homeworkId ? 'Remove from gradebook' : 'Delete item'}
                        </Button>
                      </div>
                    </div>
                    <GradeEntry
                      key={activeItem.id}
                      item={activeItem}
                      rows={data.rows}
                      drafts={drafts}
                      setDrafts={setDrafts}
                      changes={changes}
                      busy={busy}
                    />
                    {!activeItem.homeworkId && data.rows.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card p-4 text-sm">
                        <span role="status">
                          {changes.invalid.size
                            ? `Correct ${changes.invalid.size} invalid ${changes.invalid.size === 1 ? 'mark' : 'marks'} before saving.`
                            : dirty
                              ? `${changes.changed.size} unsaved ${changes.changed.size === 1 ? 'change' : 'changes'}`
                              : 'No unsaved changes'}
                        </span>
                        <Button
                          disabled={busy || !changes.entries.length || changes.invalid.size > 0}
                          onClick={saveEntries}
                        >
                          {saving === 'marks' ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Save className="size-4" />
                          )}
                          {saving === 'marks' ? 'Saving…' : 'Save marks'}
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </TabsContent>
            )}
            {canManage && (
              <TabsContent value="weights">
                <section className="max-w-2xl p-5" aria-labelledby="category-weights-heading">
                  <h3 id="category-weights-heading" className="text-lg font-semibold text-foreground">
                    Category weights
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    Weights apply to the whole class across all subjects. Categories without marks are excluded.
                  </p>
                  <div className="mt-5 divide-y divide-border">
                    {Object.keys(CATEGORY_LABELS).map((category) => {
                      const weightIsInvalid = parseCategoryWeight(weights[category]) == null;
                      return (
                        <div key={category} className="grid grid-cols-[1fr_7rem] items-center gap-4 py-3">
                          <Label htmlFor={`weight-${category}`} className="text-foreground">
                            {CATEGORY_LABELS[category]}
                          </Label>
                          <div className="relative">
                            <Input
                              id={`weight-${category}`}
                              aria-invalid={weightIsInvalid}
                              aria-label={`${CATEGORY_LABELS[category]} weight percentage`}
                              disabled={busy}
                              type="number"
                              min={0}
                              max={100}
                              step={1}
                              value={weights[category] ?? 0}
                              onChange={(event) =>
                                setWeightDrafts((current) => ({ ...current, [category]: event.target.value }))
                              }
                              className="h-9 pr-8 text-right"
                            />
                            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                              %
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div
                    className={`mt-4 flex flex-col gap-3 rounded-sm border p-4 sm:flex-row sm:items-center sm:justify-between ${weightTotal === 100 ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200' : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'}`}
                  >
                    <div>
                      <p className="font-semibold">Total: {weightTotal}%</p>
                      <p className="mt-0.5 text-xs opacity-80">
                        {!weightsAreValid
                          ? 'Use whole numbers from 0 to 100 with at least one positive weight.'
                          : weightTotal === 100
                            ? 'Weights are balanced and ready to save.'
                            : 'Weights are scaled to 100% when calculating grades.'}
                      </p>
                    </div>
                    <Button
                      onClick={() => void saveWeights()}
                      disabled={busy || !weightsAreValid || !weightsChanged}
                      className="bg-primary text-primary-foreground hover:bg-primary/90 "
                    >
                      {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                      {busy ? 'Saving…' : 'Save weights'}
                    </Button>
                  </div>
                </section>
              </TabsContent>
            )}
          </>
        )}
      </Tabs>
    </div>
  );
}
