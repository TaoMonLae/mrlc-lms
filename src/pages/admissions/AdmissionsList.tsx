import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ChevronRight, Search, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { qs } from '../../lib/api';
import { useRequest } from '../../hooks/useRequest';
import { usePermissions } from '../../lib/permissions';
import ApplicationForm from './ApplicationForm';
import {
  type ApplicationRow,
  checklistSummary,
  decisions,
  Field,
  label,
  Loading,
  RequestError,
  schoolDate,
  schoolDateTime,
  selectStyle,
  stages,
  Status,
} from './admissionUi';

const statuses = [
  ...stages.slice(0, 2),
  'INTERVIEW_SCHEDULED',
  'UNDER_REVIEW',
  ...decisions,
  'ENROLLED',
  'WITHDRAWN',
  'NEW',
];
const emptyFilters = { query: '', status: '', level: '' };
const row =
  'grid min-w-0 items-center gap-x-4 gap-y-2 px-4 sm:px-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.35fr)_1rem]';

export default function AdmissionsList() {
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission } = usePermissions();
  const [creating, setCreating] = useState(false);
  const [filters, setFilters] = useState<typeof emptyFilters>(location.state?.admissionFilters || emptyFilters);
  const { query, status, level } = filters;
  const [search, setSearch] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const { data, error, retry } = useRequest<ApplicationRow[]>('/api/admissions' + qs({ q: search }));
  const levels = Array.from(new Set([level, ...(data || []).map((a) => a.targetLevel)].filter(Boolean))).sort();
  const matches = data?.filter(
    (app) => (!status || app.status === status) && (!level || app.targetLevel === level),
  );
  const filtered = Boolean(query || status || level);
  const loading = !error && (!matches || query.trim() !== search);
  const state = { admissionFilters: filters };

  if (creating)
    return (
      <ApplicationForm
        onCancel={() => setCreating(false)}
        onSaved={(app) => {
          toast.success('Application submitted');
          navigate('/admissions/' + app.id, { state });
        }}
      />
    );

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Admissions</h1>
        {hasPermission('manage_admissions') && (
          <Button type="button" size="lg" onClick={() => setCreating(true)}>
            <UserPlus aria-hidden />
            New application
          </Button>
        )}
      </header>
      <section aria-label="Applications" className="min-w-0 rounded-sm border border-border bg-card">
        <div className="grid grid-cols-2 gap-3 p-4 sm:p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="col-span-2 lg:col-span-1">
            <Field title="Search applications">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  type="search"
                  placeholder="Name, guardian, number or ID"
                  className="h-11 pl-9"
                  value={query}
                  onChange={(e) => setFilters({ ...filters, query: e.target.value })}
                />
              </div>
            </Field>
          </div>
          <Field title="Status">
            <select
              className={selectStyle}
              value={status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            >
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field title="Target level">
            <select
              className={selectStyle}
              value={level}
              onChange={(e) => setFilters({ ...filters, level: e.target.value })}
            >
              <option value="">All levels</option>
              {levels.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="flex min-h-11 items-center justify-between gap-2 px-4 pb-2 text-sm sm:px-5">
          <p role="status" className="font-medium tabular-nums">
            {loading
              ? 'Loading applications…'
              : error
                ? 'Applications unavailable'
                : matches.length + ' application' + (matches.length === 1 ? '' : 's')}
          </p>
          {filtered && (
            <Button
              type="button"
              variant="ghost"
              className="text-primary"
              onClick={() => {
                setFilters(emptyFilters);
                setSearch('');
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
        {error ? (
          <RequestError message={error} retry={retry} />
        ) : loading ? (
          <Loading />
        ) : !matches.length ? (
          <div className="border-t border-border px-5 py-8 text-sm text-muted-foreground">
            {filtered
              ? 'No matches. Try another name or clear the filters.'
              : 'No applications yet. New applications will appear here.'}
          </div>
        ) : (
          <>
            <div
              aria-hidden
              className={
                row +
                ' hidden border-t border-border bg-muted/50 py-2 text-sm font-medium text-muted-foreground xl:grid'
              }
            >
              <span>Applicant</span>
              <span>Target level</span>
              <span>Documents</span>
              <span>Status</span>
            </div>
            <ul className="divide-y divide-border border-t border-border">
              {matches.map((app) => (
                <li key={app.id}>
                  <Link
                    to={'/admissions/' + app.id}
                    state={state}
                    className={
                      row +
                      ' grid-cols-[minmax(0,1fr)_1rem] py-4 text-sm [overflow-wrap:anywhere] hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring'
                    }
                  >
                    <div className="space-y-0.5">
                      <div className="text-base font-semibold leading-relaxed">{app.applicantName}</div>
                      <div className="text-muted-foreground">{app.applicationNo || 'No application number'}</div>
                      {app.guardianName && (
                        <div className="text-muted-foreground">Guardian · {app.guardianName}</div>
                      )}
                    </div>
                    <span className="col-start-1 xl:col-start-auto">
                      <span className="text-muted-foreground xl:hidden">Level · </span>
                      {app.targetLevel || 'Not specified'}
                    </span>
                    <div className="col-start-1 xl:col-start-auto">
                      <span className="text-muted-foreground xl:hidden">Documents · </span>
                      {checklistSummary(app.documents)}
                    </div>
                    <div className="col-start-1 space-y-1 xl:col-start-auto">
                      <Status status={app.status} />
                      <div className="text-muted-foreground tabular-nums">
                        {app.status === 'INTERVIEW_SCHEDULED' && app.interviewAt
                          ? schoolDateTime(app.interviewAt)
                          : 'Submitted ' + schoolDate(app.submittedAt)}
                      </div>
                    </div>
                    <ChevronRight
                      aria-hidden
                      className="col-start-2 row-start-1 size-4 text-muted-foreground xl:col-start-auto xl:row-start-auto"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
