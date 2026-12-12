import { useState, type Dispatch, type SetStateAction } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { StudentSearch } from './GradeSummary';
import {
  findStudents,
  gradeDraft,
  type gradeChanges,
  type GradeDraft,
  type GradeItem,
  type GradeRow,
} from './gradebookModel';

interface Props {
  item: GradeItem;
  rows: GradeRow[];
  drafts: Record<string, GradeDraft>;
  setDrafts: Dispatch<SetStateAction<Record<string, GradeDraft>>>;
  changes: ReturnType<typeof gradeChanges>;
  busy: boolean;
}

export function GradeEntry({ item, rows, drafts, setDrafts, changes, busy }: Props) {
  const [query, setQuery] = useState('');
  const visible = findStudents(rows, query);
  const readOnly = Boolean(item.homeworkId);
  const hiddenErrors = changes.invalid.size > visible.filter((row) => changes.invalid.has(row.studentId)).length;
  if (!rows.length)
    return <p className="border-t border-border p-6 text-sm text-muted-foreground">No students in this class.</p>;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground">
        <StudentSearch value={query} onChange={setQuery} />
        {hiddenErrors ? (
          <Button variant="link" onClick={() => setQuery('')}>
            Show all invalid marks
          </Button>
        ) : (
          <p>
            {readOnly ? 'Marks and feedback are synced from homework.' : 'Blank means unmarked. A zero counts.'}
          </p>
        )}
      </div>
      <div className="max-h-[48dvh] overflow-y-auto" role="region" aria-label="Grade entry">
        <div className="sticky top-0 z-10 hidden grid-cols-[minmax(0,1fr)_8rem_minmax(0,1.6fr)] gap-4 bg-muted px-4 py-3 text-xs font-semibold text-muted-foreground md:grid">
          <span>Student</span>
          <span className="text-right">Marks / {item.maxMarks}</span>
          <span>Teacher comment</span>
        </div>
        <ul className="divide-y divide-border">
          {visible.map((row) => {
            const id = row.studentId;
            const draft = drafts[id] ?? gradeDraft(row.grades[item.id]);
            const invalid = changes.invalid.has(id);
            const change = (patch: Partial<GradeDraft>) =>
              setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] ?? draft), ...patch } }));
            return (
              <li
                key={id}
                className="grid grid-cols-[1fr_7rem] items-center gap-x-4 gap-y-2 px-4 py-3 text-sm hover:bg-muted/40 focus-within:bg-accent/40 md:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1.6fr)]"
              >
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="block font-semibold">{row.name}</span>
                  <span className="text-xs text-muted-foreground">{row.code}</span>
                  {changes.changed.has(id) && (
                    <span className="ml-2 text-xs font-medium text-primary">Edited</span>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-end gap-1 tabular-nums">
                    {readOnly ? (
                      <span>{draft.marks || '—'}</span>
                    ) : (
                      <Input
                        aria-label={`Marks for ${row.name}`}
                        aria-invalid={invalid}
                        aria-describedby={invalid ? `error-${id}` : undefined}
                        inputMode="decimal"
                        disabled={busy}
                        value={draft.marks}
                        onChange={(e) => change({ marks: e.target.value })}
                        className="h-11 text-right tabular-nums md:h-10"
                      />
                    )}
                    <span className="text-xs text-muted-foreground md:hidden">/{item.maxMarks}</span>
                  </div>
                  {invalid && (
                    <p id={`error-${id}`} className="mt-1 text-right text-xs text-destructive">
                      Use 0–{item.maxMarks}
                    </p>
                  )}
                </div>
                <div className="col-span-2 md:col-span-1">
                  {readOnly ? (
                    <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{draft.comment || '—'}</span>
                  ) : (
                    <Input
                      aria-label={`Comment for ${row.name}`}
                      value={draft.comment}
                      maxLength={500}
                      disabled={busy}
                      onChange={(e) => change({ comment: e.target.value })}
                      placeholder="Optional feedback"
                      className="h-11 md:h-10"
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!visible.length && (
          <p className="p-6 text-center text-sm text-muted-foreground">No students match your search.</p>
        )}
      </div>
    </>
  );
}
