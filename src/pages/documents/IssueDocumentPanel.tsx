import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useApiList } from '../../hooks/useApiList';
import { Check, ChevronsUpDown, Loader2, Search, User, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApiError, apiSend } from '../../lib/api';
import { schoolDateKey } from '../../../shared/schoolTime';
import { shiftMonth } from '../../../shared/participation';
import { officialDocumentParticipationWindow, officialDocumentViewPath } from '@/shared/officialDocuments';
import { DOCUMENT_TYPE_LABELS, documentTypeNoun } from './documentLabels';

export type StudentOption = { id: string; name: string; code: string; className: string | null };
export type ClassOption = { id: string; name: string; studentCount: number };
type Mode = 'student' | 'class';

const LARGE_CLASS_THRESHOLD = 30;
const inputClass =
  'h-9 min-w-0 w-full rounded-sm border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35';

export default function IssueDocumentPanel({
  termSuggestions,
  isAdmin,
  onIssued,
  onClose,
}: {
  termSuggestions: string[];
  isAdmin: boolean;
  onIssued: () => void;
  onClose: () => void;
}) {
  const studentList = useApiList<StudentOption>('/api/documents/eligible-students');
  const classList = useApiList<ClassOption>('/api/documents/eligible-classes');
  const { data: students } = studentList;
  const { data: classes } = classList;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const [result, setResult] = useState<{ error: boolean; message: React.ReactNode } | null>(null);
  const termListId = useId();
  const [mode, setMode] = useState<Mode>('student');
  const [studentId, setStudentId] = useState('');
  const [classId, setClassId] = useState('');
  const [type, setType] = useState('REPORT_CARD');
  const [term, setTerm] = useState('');
  const latestMonth = schoolDateKey().slice(0, 7);
  const [participationFrom, setParticipationFrom] = useState(shiftMonth(latestMonth, -2));
  const [participationTo, setParticipationTo] = useState(latestMonth);
  const participationBody = type === 'REPORT_CARD' ? { participationFrom, participationTo } : {};
  const [busy, setBusy] = useState(false);
  const [confirmLarge, setConfirmLarge] = useState(false);

  const options = mode === 'student' ? studentList : classList;
  const invalidPeriod =
    type === 'REPORT_CARD' && !officialDocumentParticipationWindow(participationFrom, participationTo);
  const student = students.find((s) => s.id === studentId);
  const klass = classes.find((c) => c.id === classId);
  const count = mode === 'class' ? (klass?.studentCount ?? 0) : 1;
  const ready =
    !invalidPeriod && !options.loading && !options.error && (mode === 'student' ? !!student : count > 0);
  const noun = documentTypeNoun(type, count);
  const termText = term.trim();

  useEffect(() => {
    setConfirmLarge(false);
    setResult(null);
  }, [mode, classId, studentId, type, term, participationFrom, participationTo]);

  const summary =
    mode === 'student' ? (
      student ? (
        <>
          <strong className="text-foreground">{student.name}</strong> · {student.code}
          {termText && ` · ${termText}`}
        </>
      ) : (
        'Choose a student to continue.'
      )
    ) : klass ? (
      <>
        <strong className="text-foreground">{klass.name}</strong> · {count} active{' '}
        {count === 1 ? 'student' : 'students'}
        {termText && ` · ${termText}`}. Existing documents for this period will be skipped.
      </>
    ) : isAdmin ? (
      'Choose a class to continue.'
    ) : (
      'Choose one of the classes you teach.'
    );

  const issue = async () => {
    if (!ready || busy) return;
    if (mode === 'class' && count >= LARGE_CLASS_THRESHOLD && !confirmLarge) {
      setConfirmLarge(true);
      return;
    }
    setBusy(true);
    try {
      if (mode === 'student') {
        const doc = await apiSend<{ id: string; type: string; documentNumber: string }>('/api/documents', 'POST', {
          type,
          studentId,
          term: termText || undefined,
          ...participationBody,
        });
        setResult({
          error: false,
          message: (
            <>
              {doc.documentNumber} issued for {student!.name}.{' '}
              <Link className="font-semibold text-primary underline" to={officialDocumentViewPath(doc)}>
                Open document
              </Link>
            </>
          ),
        });
      } else {
        const r = await apiSend<{ generated: number; skipped: number; failed: number; className: string }>(
          '/api/documents/bulk',
          'POST',
          { type, classId, term: termText || undefined, ...participationBody },
        );
        setResult({
          error: r.failed > 0,
          message: (
            <>
              <strong>{r.className}</strong> · {r.generated} issued · {r.skipped} already issued · {r.failed}{' '}
              failed.{r.failed > 0 && ' Retry to issue only missing documents.'}
            </>
          ),
        });
      }
      setConfirmLarge(false);
      onIssued();
    } catch (e) {
      const existing = e instanceof ApiError ? e.data?.existingDocument : null;
      setConfirmLarge(false);
      setResult({
        error: true,
        message: existing ? (
          <>
            An active copy already exists for this period.{' '}
            <Link className="font-semibold text-primary underline" to={officialDocumentViewPath(existing)}>
              Open {existing.documentNumber}
            </Link>
          </>
        ) : e instanceof Error ? (
          e.message
        ) : (
          'Could not issue the document. Try again.'
        ),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="issue-heading" className="rounded-sm border border-border bg-card">
      <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3">
        <h2
          ref={heading}
          tabIndex={-1}
          id="issue-heading"
          className="scroll-mt-20 outline-none text-lg font-semibold text-foreground"
        >
          Issue a document
        </h2>
        <Button variant="ghost" size="icon-sm" disabled={busy} onClick={onClose} aria-label="Close issue panel">
          <X />
        </Button>
      </div>

      <div className="space-y-5 px-4 py-4 sm:px-5" inert={busy} aria-busy={busy}>
        <div
          role="group"
          aria-label="Issue to"
          className="inline-flex max-w-full flex-wrap rounded-sm border border-border bg-muted p-[2px]"
        >
          {(
            [
              ['student', 'One student', User],
              ['class', 'Whole class', Users],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-sm px-2 sm:px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${mode === value ? 'bg-card text-primary' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Icon className="size-4" aria-hidden /> {label}
            </button>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="recipient">{mode === 'student' ? 'Student' : 'Class'}</Label>
            {options.loading ? (
              <p role="status" className="py-2 text-sm text-muted-foreground">
                Loading {mode === 'student' ? 'students' : 'classes'}…
              </p>
            ) : options.error ? (
              <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
                Could not load {mode === 'student' ? 'students' : 'classes'}.{' '}
                <Button variant="outline" size="sm" onClick={options.reload}>
                  Retry
                </Button>
              </div>
            ) : !options.data.length ? (
              <p className="py-2 text-sm text-muted-foreground">
                No {mode === 'student' ? 'active students' : 'eligible classes'} available.
              </p>
            ) : mode === 'student' ? (
              <StudentPicker students={students} value={studentId} onChange={setStudentId} />
            ) : (
              <Select value={classId} onValueChange={(v) => setClassId(v ?? '')}>
                <SelectTrigger
                  id="recipient"
                  className="w-full min-w-0 overflow-hidden rounded-sm data-[size=default]:h-9"
                >
                  <SelectValue placeholder="Choose a class">
                    {klass ? `${klass.name} · ${klass.studentCount} active` : 'Choose a class'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} · {c.studentCount} active student{c.studentCount === 1 ? '' : 's'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="issue-type">Document</Label>
            <Select value={type} onValueChange={(v) => v && setType(v)}>
              <SelectTrigger
                id="issue-type"
                className="w-full min-w-0 overflow-hidden rounded-sm data-[size=default]:h-9"
              >
                <SelectValue>{DOCUMENT_TYPE_LABELS[type]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(DOCUMENT_TYPE_LABELS).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 min-w-0">
            <Label htmlFor={`${termListId}-input`}>
              Term or period <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <input
              id={`${termListId}-input`}
              list={termListId}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Defaults to academic year"
              maxLength={100}
              className={inputClass}
            />
            <datalist id={termListId}>
              {termSuggestions.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
        </div>

        {type === 'REPORT_CARD' && (
          <fieldset className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-[repeat(2,minmax(0,12rem))_minmax(0,1fr)] lg:items-end">
            <legend className="mb-2 text-sm font-medium text-foreground">Out-of-class participation months</legend>
            <label className="min-w-0 space-y-1.5 text-sm text-foreground">
              <span className="block">From</span>
              <input
                type="month"
                required
                aria-invalid={invalidPeriod}
                aria-describedby="period-description"
                value={participationFrom}
                max={participationTo}
                onChange={(e) => setParticipationFrom(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="min-w-0 space-y-1.5 text-sm text-foreground">
              <span className="block">To</span>
              <input
                type="month"
                required
                aria-invalid={invalidPeriod}
                aria-describedby="period-description"
                value={participationTo}
                min={participationFrom}
                max={latestMonth}
                onChange={(e) => setParticipationTo(e.target.value)}
                className={inputClass}
              />
            </label>
            <p id="period-description" className="col-span-2 text-sm text-muted-foreground lg:col-span-1">
              {invalidPeriod ? (
                <span role="alert" className="font-medium text-destructive">
                  Select 1 to 24 consecutive months ending no later than this month.
                </span>
              ) : (
                'Only participation scores use this range. Grades and attendance reflect current records.'
              )}
            </p>
          </fieldset>
        )}

        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 wrap-anywhere text-sm text-muted-foreground" aria-live="polite">
            {result ? (
              <p
                role={result.error ? 'alert' : 'status'}
                className={result.error ? 'text-destructive' : 'text-foreground'}
              >
                {result.message}
              </p>
            ) : (
              <>
                {summary}
                {confirmLarge && (
                  <p className="font-semibold text-foreground">Confirm issuance for the whole class.</p>
                )}
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {confirmLarge && (
              <Button variant="outline" onClick={() => setConfirmLarge(false)}>
                Back
              </Button>
            )}
            <Button
              onClick={issue}
              className="max-w-full h-auto min-h-10 whitespace-normal"
              disabled={!ready || busy || (!!result && !result.error)}
            >
              {busy && <Loader2 className="animate-spin" />}
              {busy
                ? 'Issuing…'
                : result && !result.error
                  ? 'Done'
                  : confirmLarge
                    ? `Confirm ${count} ${noun}`
                    : mode === 'class'
                      ? 'Issue to class'
                      : `Issue ${noun}`}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Searchable student picker: type a name, student ID or class. */
function StudentPicker({
  students,
  value,
  onChange,
}: {
  students: StudentOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const selected = students.find((s) => s.id === value);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? students.filter((s) => `${s.name} ${s.code} ${s.className ?? ''}`.toLowerCase().includes(q))
      : students;
    return list.slice(0, 60);
  }, [students, query]);

  useEffect(() => {
    setActive(0);
  }, [query, open]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            id="recipient"
            type="button"
            className="flex h-9 w-full items-center justify-between gap-2 rounded-sm border border-input bg-card px-3 text-left text-sm focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35"
          />
        }
      >
        {selected ? (
          <span className="min-w-0 truncate text-foreground">
            {selected.name} <span className="text-muted-foreground">· {selected.code}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">Search by name or student ID</span>
        )}
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--anchor-width) max-w-[calc(100vw-2rem)] border-0 bg-transparent p-0 shadow-none"
      >
        {/* The box is drawn here so it always grows with the result list. */}
        <div className="overflow-hidden rounded-sm border border-border bg-popover text-popover-foreground ">
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((i) => Math.max(0, Math.min(i + 1, matches.length - 1)));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((i) => Math.max(i - 1, 0));
                } else if (e.key === 'Enter' && matches[active]) {
                  e.preventDefault();
                  choose(matches[active].id);
                }
              }}
              placeholder="Name, student ID or class"
              aria-label="Search students"
              role="combobox"
              aria-expanded="true"
              aria-controls="student-picker-list"
              aria-activedescendant={matches[active] ? `student-opt-${matches[active].id}` : undefined}
              className="h-10 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>
          <div
            ref={listRef}
            id="student-picker-list"
            role="listbox"
            aria-label="Students"
            className="max-h-[min(18rem,40dvh)] overflow-y-auto p-1"
          >
            {matches.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">No student matches “{query}”.</p>
            )}
            {matches.map((s, i) => (
              <div
                key={s.id}
                id={`student-opt-${s.id}`}
                data-index={i}
                role="option"
                aria-selected={s.id === value}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(s.id)}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-sm px-2.5 py-2 text-sm ${i === active ? 'bg-accent text-accent-foreground' : ''}`}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium text-foreground">{s.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {s.code}
                    {s.className ? ` · ${s.className}` : ''}
                  </span>
                </span>
                {s.id === value && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
              </div>
            ))}
            {students.length > matches.length && !query && (
              <p className="px-2.5 py-2 text-xs text-muted-foreground">
                Showing the first 60 students. Type to search all {students.length}.
              </p>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
