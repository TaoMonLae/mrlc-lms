import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Search, UserPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UserAvatar } from '@/components/ui/user-avatar';
import { StudentCsvImport } from '../../components/students/StudentCsvImport';
import { TableSkeleton } from '../../components/ui/loading-skeleton';
import { useAuth } from '../../providers/AuthProvider';
import { useRequest } from '../../hooks/useRequest';
import { studentCouncilRoleLabel } from '../../../shared/studentCouncil';
import { studentStatuses, studentClassLabels } from '../../../shared/studentRecords';
import {
  blankFilters,
  type DirectoryStudent,
  filterStudents,
  studentName,
  studentDate,
  studentStatus,
} from './studentDirectory';
import { StudentActions } from './StudentActions';

const pageSize = 50;
const selectStyle =
  'h-10 min-w-0 w-full rounded-sm border border-input bg-card px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';
const columns = 'md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_7rem_6rem_2.5rem] md:items-center md:gap-3';

export default function StudentsList() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const { state: previous } = useLocation();
  const [state, setState] = useState<{ filters: typeof blankFilters; page: number }>(() => ({
    filters: previous?.filters ?? blankFilters,
    page: previous?.page ?? 1,
  }));
  const navigate = useNavigate();
  const { filters } = state;
  const { data, error, retry } = useRequest<DirectoryStudent[]>('/api/students');
  const classes = useMemo(() => {
    const items = new Map(data?.flatMap((s) => (s.class ? [[s.class.id, s.class] as const] : [])));
    return studentClassLabels(
      [...items.values()].sort(
        (a, b) => a.name.localeCompare(b.name) || String(b.academicYear).localeCompare(String(a.academicYear)),
      ),
    );
  }, [data]);
  const matches = useMemo(() => filterStudents(data ?? [], filters), [data, filters]);
  const total = matches.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(state.page, pageCount);
  const start = (page - 1) * pageSize;
  const filtering = Boolean(filters.search.trim() || filters.status || filters.classId);
  function change(values: Partial<typeof blankFilters>, page = 1) {
    const next = { filters: { ...filters, ...values }, page };
    setState(next);
    navigate('/students', { replace: true, state: next });
  }
  function paginate(next: number) {
    change({}, next);
    document.getElementById('student-search')?.focus();
    document.getElementById('main-content')?.scrollTo({ top: 0 });
  }
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Students</h1>
          <p role="status" className="mt-1 text-sm text-muted-foreground tabular-nums">
            {data
              ? (filtering
                  ? total + ' of ' + data.length + ' students'
                  : data.length + (data.length === 1 ? ' student' : ' students')) +
                (isAdmin ? '' : ' in your classes')
              : error
                ? 'Directory unavailable'
                : 'Loading students…'}
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <StudentCsvImport onImported={retry} />
            <Button nativeButton={false} render={<Link to="/students/new" state={state} />}>
              <UserPlus />
              Add student
            </Button>
          </div>
        )}
      </header>
      <div className="rounded-sm border border-border bg-card">
        <div className="grid grid-cols-2 gap-2 p-3 sm:p-4 lg:flex lg:items-center lg:gap-3">
          <div className="relative col-span-2 min-w-0 lg:flex-1">
            <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
            <Input
              id="student-search"
              type="search"
              aria-label="Search students"
              placeholder="Search by name, ID, class or role"
              value={filters.search}
              onChange={(e) => change({ search: e.target.value })}
              className="h-10 bg-card pl-9"
            />
          </div>
          <select
            aria-label="Class"
            className={selectStyle + ' lg:w-52'}
            value={filters.classId}
            onChange={(e) => change({ classId: e.target.value })}
          >
            <option value="">All classes</option>
            <option value="none">Unassigned</option>
            {filters.classId && filters.classId !== 'none' && !classes.has(filters.classId) && (
              <option value={filters.classId}>Selected class</option>
            )}
            {[...classes].map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Student status"
            className={selectStyle + ' lg:w-40'}
            value={filters.status}
            onChange={(e) => change({ status: e.target.value })}
          >
            <option value="">All statuses</option>
            {[...new Set([...studentStatuses, ...(data ?? []).map((s) => s.status || 'none')])].map((status) => (
              <option key={status} value={status}>
                {status === 'none' ? 'Not recorded' : studentStatus(status)}
              </option>
            ))}
          </select>
          {filtering && (
            <Button variant="ghost" className="col-span-2" onClick={() => change(blankFilters)}>
              Clear filters
            </Button>
          )}
        </div>
        {error ? (
          <div role="alert" className="space-y-3 border-t border-border px-4 py-10 text-center text-sm">
            <p>Couldn’t load students. {error}</p>
            <Button variant="outline" onClick={retry}>
              Try again
            </Button>
          </div>
        ) : !data ? (
          <TableSkeleton />
        ) : !total ? (
          <div className="space-y-2 border-t border-border px-4 py-12 text-center">
            <h2 className="font-semibold">{filtering ? 'No matching students' : 'No students yet'}</h2>
            <p className="text-sm text-muted-foreground">
              {filtering
                ? 'Try another name or clear the filters.'
                : isAdmin
                  ? 'Add a student or import a CSV file to start the directory.'
                  : 'Your assigned students will appear here.'}
            </p>
          </div>
        ) : (
          <>
            <div
              aria-hidden="true"
              className={
                columns +
                ' hidden border-y border-border bg-muted/50 px-4 py-2.5 text-sm font-medium text-muted-foreground'
              }
            >
              <span>Student</span>
              <span>Class</span>
              <span>Enrolled</span>
              <span>Status</span>
            </div>
            <ul
              aria-label="Student directory"
              className="divide-y divide-border border-t border-border md:border-0"
            >
              {matches.slice(start, start + pageSize).map((student) => {
                const name = studentName(student);
                const role = studentCouncilRoleLabel(student.studentCouncilRole);
                const preferred =
                  student.preferredName && student.preferredName !== name ? student.preferredName : null;
                const url = '/students/' + student.id;
                const year = student.class?.academicYear;
                return (
                  <li
                    key={student.id}
                    className={
                      columns +
                      ' relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 px-4 py-3 text-sm hover:bg-muted/30 focus-within:bg-muted/30 [overflow-wrap:anywhere]'
                    }
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        className="size-10 shrink-0"
                        name={name}
                        src={student.user?.profilePhotoUrl || student.profilePhotoUrl}
                      />
                      <div className="min-w-0">
                        <Link
                          to={url}
                          state={state}
                          className="font-semibold text-foreground after:absolute after:inset-0 hover:text-primary hover:underline focus-visible:underline"
                        >
                          {name}
                        </Link>
                        {preferred && <span className="text-muted-foreground"> ({preferred})</span>}
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {[student.studentCode, student.gender ? studentStatus(student.gender) : null, role]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </div>
                    <div className="col-start-1 pl-[3.25rem] md:col-auto md:pl-0">
                      {student.class?.name || 'Unassigned'}
                      {year && <span className="ml-1 text-xs text-muted-foreground md:ml-0 md:block">{year}</span>}
                    </div>
                    <div className="col-start-1 pl-[3.25rem] text-xs text-muted-foreground tabular-nums md:col-auto md:pl-0 md:text-sm">
                      <span className="md:hidden">Enrolled </span>
                      {studentDate(student.enrollmentDate)}
                    </div>
                    <span
                      className={
                        'col-start-2 row-start-2 self-center justify-self-end font-medium md:col-auto md:row-auto md:justify-self-start ' +
                        (student.status === 'ACTIVE'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : student.status === 'ON_LEAVE'
                            ? 'text-amber-800 dark:text-amber-400'
                            : 'text-muted-foreground')
                      }
                    >
                      {studentStatus(student.status)}
                    </span>
                    <div className="relative col-start-2 row-start-1 justify-self-end md:col-auto md:row-auto">
                      {isAdmin ? (
                        <StudentActions student={student} onSaved={retry} />
                      ) : (
                        <ChevronRight aria-hidden className="pointer-events-none size-4 text-muted-foreground" />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {pageCount > 1 && (
              <nav
                aria-label="Directory pages"
                className="flex items-center justify-between border-t border-border px-4 py-3 text-sm tabular-nums"
              >
                <span>
                  {start + 1}–{Math.min(start + pageSize, total)} of {total}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Previous page"
                    disabled={page === 1}
                    onClick={() => paginate(page - 1)}
                  >
                    <ChevronLeft />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Next page"
                    disabled={page === pageCount}
                    onClick={() => paginate(page + 1)}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
