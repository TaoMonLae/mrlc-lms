import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowUpDown, Check, ChevronDown, Download, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { useRequest } from '../../hooks/useRequest';
import { SCHOOL_TIME_ZONE } from '@/shared/schoolTime';
import { COMPLETION_PERCENT, filterReaders, isFinished, readingTotals, type Reader } from '@/shared/ebookReading';

const date = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: SCHOOL_TIME_ZONE,
});
const lastRead = (value: string | null) => (value ? date.format(new Date(value)) : 'No activity');
function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  if (hours) return hours + 'h ' + minutes + 'm';
  return minutes ? minutes + 'm ' + (seconds % 60) + 's' : seconds + 's';
}

const statuses = [
  ['all', 'All activity'],
  ['reading', 'In progress'],
  ['completed', 'Completed'],
  ['unstarted', 'Not started'],
];
const sorts = [
  ['recent', 'Last active'],
  ['time', 'Reading time'],
  ['name', 'Student A–Z'],
  ['finished', 'Most completed'],
];
type Rows = ReturnType<typeof filterReaders>;

function Filter({
  label,
  value,
  change,
  choices,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  choices: string[][];
}) {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        if (next) change(next);
      }}
    >
      <SelectTrigger className="h-11! min-w-0 flex-1 bg-card sm:max-w-52" aria-label={label}>
        {label === 'Sort students' && <ArrowUpDown />}
        <SelectValue className="truncate" />
      </SelectTrigger>
      <SelectContent>
        {choices.map(([key, name]) => (
          <SelectItem key={key} value={key}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function StudentRow({ student }: { student: Rows[number] }) {
  const { books, name, className, studentCode, completedBooks, totalReadingSeconds, lastReadAt } = student;
  const label = (
    <span className="min-w-0 space-y-1 break-words">
      <span className="block font-semibold">{name}</span>
      <span className="block text-muted-foreground">{[className, studentCode].filter(Boolean).join(' · ')}</span>
    </span>
  );
  if (!books.length)
    return (
      <div className="flex items-center justify-between gap-3 py-4">
        {label}
        <span className="shrink-0 text-muted-foreground">Not started</span>
      </div>
    );
  return (
    <details className="group">
      <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 rounded-md py-4 hover:bg-muted/50 focus-visible:outline-primary lg:grid-cols-[minmax(0,1fr)_9rem_8rem_11rem_1.5rem] [&::-webkit-details-marker]:hidden">
        {label}
        <span className="col-start-1 row-start-2 text-muted-foreground lg:col-auto lg:row-auto">
          {completedBooks} of {books.length} completed
        </span>
        <span className="col-start-2 row-start-1 text-right font-medium lg:col-auto lg:row-auto lg:text-left">
          {duration(totalReadingSeconds)}
        </span>
        <span className="col-start-1 text-muted-foreground lg:col-auto">{lastRead(lastReadAt)}</span>
        <ChevronDown
          aria-hidden="true"
          className="col-start-2 row-start-2 size-4 justify-self-end text-muted-foreground group-open:rotate-180 lg:col-auto lg:row-auto"
        />
      </summary>
      <ul className="mb-3 divide-y rounded-lg bg-muted/50 px-3 sm:px-4">
        {books.map((book) => (
          <li
            key={book.ebook.id}
            className="grid items-center gap-x-4 gap-y-2 py-4 md:grid-cols-[minmax(0,1fr)_9rem_11rem]"
          >
            <div className="min-w-0 break-words">
              <strong className="block font-semibold">{book.ebook.title}</strong>
              <span className="text-muted-foreground">
                {[book.ebook.author, book.ebook.format].filter(Boolean).join(' · ')}
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                {isFinished(book) ? (
                  <span className="inline-flex items-center gap-1 font-medium text-primary">
                    <Check className="size-4" />
                    Completed
                  </span>
                ) : (
                  'In progress'
                )}
                {book.percent != null && <span>{book.percent}%</span>}
              </div>
              {book.percent != null && (
                <progress
                  aria-label={book.ebook.title + ' progress'}
                  max="100"
                  value={book.percent}
                  className="block h-1.5 w-full ebook-progress"
                />
              )}
            </div>
            <div className="space-y-1">
              <p>
                {duration(book.totalReadingSeconds)} · {book.openCount} {book.openCount === 1 ? 'open' : 'opens'}
              </p>
              <p className="text-muted-foreground">{lastRead(book.lastOpenedAt)}</p>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function EbookAnalytics() {
  const { data, error, retry } = useRequest<{ students: Reader[] }>('/api/ebooks/analytics');
  const [query, setQuery] = useState('');
  const [classId, setClass] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('recent');
  const [exporting, setExporting] = useState(false);
  const classes = useMemo(() => {
    const names = new Map<string, string>();
    data?.students.forEach((student) => names.set(student.classId ?? 'unassigned', student.className));
    return [
      ['all', 'All classes'],
      ...Array.from(names).sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true })),
    ];
  }, [data]);
  const rows = useMemo(
    () =>
      filterReaders(data?.students ?? [], classId, status, query).sort((a, b) => {
        if (sort === 'time') return b.totalReadingSeconds - a.totalReadingSeconds;
        if (sort === 'finished') return b.completedBooks - a.completedBooks;
        if (sort === 'name') return a.name.localeCompare(b.name);
        return (b.lastReadAt ?? '').localeCompare(a.lastReadAt ?? '');
      }),
    [data, classId, status, query, sort],
  );
  const totals = readingTotals(rows);
  const filtered = classId !== 'all' || status !== 'all' || !!query.trim();
  const metrics = [
    ['Active readers', totals.activeStudents],
    ['Books started', totals.booksStarted],
    ['Completed', totals.booksCompleted],
    ['Reading time', duration(totals.totalReadingSeconds)],
  ] as const;
  async function download() {
    setExporting(true);
    try {
      const { exportReportToExcel } = await import('../../lib/exportReport');
      await exportReportToExcel({
        title: 'Reading analytics',
        filename: 'reading-analytics',
        subtitle: [
          classes.find(([id]) => id === classId)?.[1],
          statuses.find(([id]) => id === status)?.[1],
          query.trim(),
          'All time · MYT',
        ]
          .filter(Boolean)
          .join(' · '),
        summary: metrics.map(([label, value]) => ({ label, value: String(value) })),
        sections: [
          {
            columns: [
              'Student',
              'Student ID',
              'Class',
              'Book',
              'Author',
              'Status',
              'Progress (%)',
              'Seconds',
              'Opens',
              'Last active (MYT)',
            ],
            rows: rows.flatMap((row) =>
              (row.books.length ? row.books : [null]).map((book) => [
                row.name,
                row.studentCode ?? '',
                row.className,
                book?.ebook.title ?? '',
                book?.ebook.author ?? '',
                !book ? 'Not started' : isFinished(book) ? 'Completed' : 'In progress',
                book?.percent ?? '',
                book?.totalReadingSeconds ?? 0,
                book?.openCount ?? 0,
                book ? lastRead(book.lastOpenedAt) : '',
              ]),
            ),
          },
        ],
      });
    } catch {
      toast.error('Could not export reading analytics. Try again.');
    } finally {
      setExporting(false);
    }
  }
  return (
    <div className="mx-auto max-w-7xl space-y-5 tabular-nums">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reading analytics</h1>
          <p className="text-sm text-muted-foreground">E-library activity for current students · All time · MYT</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button nativeButton={false} render={<Link to="/elibrary" />} variant="outline">
            <ArrowLeft />
            E-library
          </Button>
          <Button disabled={!rows.length || exporting} onClick={download}>
            <Download />
            {exporting ? 'Exporting…' : 'Export Excel'}
          </Button>
        </div>
      </header>
      {error ? (
        <div role="alert" className="space-y-3 rounded-xl border bg-card p-5">
          <p>Could not load reading activity. {error}</p>
          <Button variant="outline" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : !data ? (
        <p role="status">Loading reading activity…</p>
      ) : !data.students.length ? (
        <p className="rounded-xl border bg-card p-5">No current students are available for this report.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 basis-full md:flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                className="h-11 bg-card px-10"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search reading activity"
                placeholder="Student, ID, book or author"
              />
              {query && (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Clear search"
                  className="absolute top-0 right-0 size-11"
                  onClick={() => setQuery('')}
                >
                  <X />
                </Button>
              )}
            </div>
            <Filter label="Class" value={classId} change={setClass} choices={classes} />
            <Filter label="Reading status" value={status} change={setStatus} choices={statuses} />
            {filtered && (
              <Button
                variant="ghost"
                onClick={() => {
                  setQuery('');
                  setClass('all');
                  setStatus('all');
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
          <section className="rounded-xl border bg-card px-4 text-sm sm:px-5" aria-label="Reading activity">
            <dl className="grid grid-cols-2 gap-4 border-b py-5 sm:grid-cols-4">
              {metrics.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-xl font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex items-center justify-between gap-2 py-3">
              <h2 className="text-lg font-semibold" aria-live="polite">
                {rows.length} {rows.length === 1 ? 'student' : 'students'}
              </h2>
              <Filter label="Sort students" value={sort} change={setSort} choices={sorts} />
            </div>
            {rows.length ? (
              <div className="divide-y border-t">
                {rows.map((student) => (
                  <StudentRow key={student.userId} student={student} />
                ))}
              </div>
            ) : (
              <p className="border-t py-6" role="status">
                No students match these filters.
              </p>
            )}
            <p className="border-t py-3 text-sm text-muted-foreground">
              Each book counts once per student. Reaching {COMPLETION_PERCENT}% marks it complete.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
