import { Link } from 'react-router';
import { AlertTriangle, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { CATEGORY_LABELS, findStudents, type Gradebook } from './gradebookModel';

export function StudentSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="relative block w-full sm:max-w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        className="h-11 pl-9"
        aria-label="Find a student"
        placeholder="Find a student by name or ID"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function GradeSummary({
  data,
  query,
  onSearch,
}: {
  data: Gradebook;
  query: string;
  onSearch: (value: string) => void;
}) {
  const rows = findStudents(data.rows, query);
  const warnings = rows.filter((row) => row.warning).length;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <StudentSearch value={query} onChange={onSearch} />
        <span role="status" className="text-sm tabular-nums text-muted-foreground">
          {rows.length} of {data.rows.length} students{warnings > 0 && ` · ${warnings} below passing`}
        </span>
      </div>
      {!rows.length ? (
        <p className="p-8 text-center text-sm text-muted-foreground">
          {query ? 'No students match your search.' : 'No students in this class.'}
        </p>
      ) : (
        <div className="max-h-[65dvh] overflow-auto" role="region" aria-label="Student grades" tabIndex={0}>
          <table className="w-full text-right text-sm tabular-nums">
            <thead className="sticky top-0 z-20 bg-muted text-xs text-muted-foreground">
              <tr className="[&>th]:whitespace-nowrap [&>th]:px-3 sm:[&>th]:px-4 [&>th]:py-3 [&>th]:font-semibold">
                <th scope="col" className="sticky left-0 z-10 bg-muted text-left">
                  Student
                </th>
                <th scope="col">Overall</th>
                <th scope="col">Grade</th>
                {data.categories.map((c) => (
                  <th key={c} scope="col" className="hidden sm:table-cell">
                    {CATEGORY_LABELS[c] ?? c}
                  </th>
                ))}
                <th scope="col" className="hidden sm:table-cell">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr
                  key={row.studentId}
                  className="group hover:bg-muted/50 focus-within:bg-muted/50 [&>td]:px-3 sm:[&>td]:px-4 [&>td]:py-3"
                >
                  <th
                    scope="row"
                    className="sticky left-0 z-10 min-w-28 max-w-60 bg-card px-4 py-3 text-left font-normal group-focus-within:bg-muted group-hover:bg-muted sm:min-w-52"
                  >
                    <Link
                      to={`/gradebook/students/${row.studentId}`}
                      className="font-semibold text-primary underline-offset-4 hover:underline [overflow-wrap:anywhere]"
                    >
                      {row.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">{row.code}</span>
                    <div className="mt-1 space-y-1 text-xs sm:hidden">
                      <span className="text-muted-foreground">
                        {data.categories
                          .filter((category) => row.categoryAverages[category] != null)
                          .map(
                            (category) =>
                              `${CATEGORY_LABELS[category] ?? category} ${row.categoryAverages[category]}%`,
                          )
                          .join(' · ') || 'No marks yet'}
                      </span>
                      {row.warning && <span className="block font-semibold text-destructive">Below passing</span>}
                    </div>
                  </th>
                  <td className="font-semibold">{row.overall != null ? `${row.overall}%` : '—'}</td>
                  <td className="font-semibold">{row.letter || '—'}</td>
                  {data.categories.map((c) => (
                    <td key={c} className="hidden sm:table-cell">
                      {row.categoryAverages[c] != null ? `${row.categoryAverages[c]}%` : '—'}
                    </td>
                  ))}
                  <td className="hidden whitespace-nowrap text-xs sm:table-cell">
                    {row.warning ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-destructive">
                        <AlertTriangle className="size-4" /> Below passing
                      </span>
                    ) : row.overall != null ? (
                      'On track'
                    ) : (
                      'No grade yet'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
