import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useApiList } from '../../hooks/useApiList';
import { LoadError } from '../../components/ui/load-error';
import { dateLabel, FilterBar, readable, studentLabel, type StudentOption } from '../../components/StudentLife';
import { schoolDateKey } from '../../../shared/schoolTime';
import { usePermissions } from '../../lib/permissions';

type DutyAssignment = {
  id: string;
  status: string;
  dutyDefinition: { name: string };
  student: StudentOption;
  roster: { id: string; name: string; status: string };
};

type DutyRoster = {
  id: string;
  name: string;
  status: string;
  startDate: string;
  endDate: string;
};

export default function DutiesDashboard() {
  const { hasPermission } = usePermissions();
  const [filter, setFilter] = useState('all');
  const today = schoolDateKey();
  const rosters = useApiList<DutyRoster>('/api/duty-rosters');
  const duties = useApiList<DutyAssignment>('/api/duty-assignments?startDate=' + today + '&endDate=' + today);
  const scheduled = duties.data.filter((item) => item.roster.status !== 'DRAFT');
  const pending = scheduled.filter((item) => ['ASSIGNED', 'IN_PROGRESS'].includes(item.status));
  const completed = scheduled.filter((item) => item.status === 'COMPLETED');
  const visible = filter === 'pending' ? pending : filter === 'completed' ? completed : scheduled;
  const active = rosters.data.filter((item) => ['PUBLISHED', 'ACTIVE'].includes(item.status));
  const drafts = rosters.data.filter((item) => item.status === 'DRAFT');
  const remaining = rosters.data.filter((item) => ['COMPLETED', 'ARCHIVED'].includes(item.status));

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Student Duties</h1>
          <p className="mt-1 text-sm text-muted-foreground">Review today’s assignments and manage duty rosters.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" render={<Link to="/duties/definitions" />} nativeButton={false}>
            Duty Types
          </Button>
          <Button render={<Link to="/duties/rosters" />} nativeButton={false}>
            {hasPermission('manage_duties') ? 'Manage Rosters' : 'View Rosters'}
          </Button>
        </div>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)]">
        <section className="min-w-0 rounded-lg border bg-card">
          <div className="flex flex-wrap items-baseline justify-between gap-2 p-4">
            <h2 className="text-lg font-bold">Today’s schedule</h2>
            <time className="text-sm text-muted-foreground" dateTime={today}>
              {dateLabel(today)}
            </time>
          </div>
          {duties.error ? (
            <LoadError message={duties.error} onRetry={duties.reload} />
          ) : duties.loading ? (
            <p className="p-4" role="status">
              Loading duties…
            </p>
          ) : (
            <>
              <div className="px-3 pb-3">
                <FilterBar
                  label="Duty status"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'all', label: 'All', count: scheduled.length },
                    { value: 'pending', label: 'Pending', count: pending.length },
                    { value: 'completed', label: 'Completed', count: completed.length },
                  ]}
                />
              </div>
              {!visible.length && (
                <p className="border-t px-4 py-10 text-center text-sm text-muted-foreground" role="status">
                  {!scheduled.length
                    ? 'No published duties scheduled for today.'
                    : filter === 'pending'
                      ? 'No duties waiting to be completed.'
                      : 'No duties completed yet.'}
                </p>
              )}
              <ul>
                {visible.map((item) => (
                  <li key={item.id} className="border-t">
                    <Link
                      to={'/duties/rosters/' + item.roster.id}
                      className="flex items-center justify-between gap-3 p-4 text-sm hover:bg-muted/40"
                    >
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        <p className="font-semibold">{item.dutyDefinition.name}</p>
                        <p>{studentLabel(item.student)}</p>
                        <p className="text-xs text-muted-foreground">{item.roster.name}</p>
                      </div>
                      <Badge
                        variant="outline"
                        className={
                          item.status === 'COMPLETED'
                            ? 'text-success'
                            : ['SKIPPED', 'FAILED'].includes(item.status)
                              ? 'text-destructive'
                              : 'text-foreground'
                        }
                      >
                        {readable(item.status)}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <section className="min-w-0 rounded-lg border bg-card">
          <div className="p-4">
            <h2 className="text-lg font-bold">Rosters</h2>
            {!rosters.error && !rosters.loading && (
              <p className="mt-1 text-sm text-muted-foreground">
                {active.length} active · {drafts.length} in draft
              </p>
            )}
          </div>
          {rosters.error ? (
            <LoadError message={rosters.error} onRetry={rosters.reload} />
          ) : rosters.loading ? (
            <p className="p-4" role="status">
              Loading rosters…
            </p>
          ) : !rosters.data.length ? (
            <p className="border-t p-4 text-sm text-muted-foreground">No rosters yet.</p>
          ) : (
            [...active, ...drafts, ...remaining].slice(0, 6).map((item) => (
              <Link
                key={item.id}
                to={'/duties/rosters/' + item.id}
                className="flex items-center justify-between gap-2 border-t px-4 py-3 text-sm hover:bg-muted/40"
              >
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="font-semibold">{item.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {readable(item.status)} · {dateLabel(item.startDate)} – {dateLabel(item.endDate)}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))
          )}
          <Link
            to="/duties/performance"
            className="flex items-center gap-2 border-t p-4 text-sm font-medium text-primary hover:underline"
          >
            <Trophy className="size-4" />
            View duty leaderboard
          </Link>
        </section>
      </div>
    </div>
  );
}
