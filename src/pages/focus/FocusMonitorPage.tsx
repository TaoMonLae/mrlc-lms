import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Clock3, RefreshCw, Search, WifiOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SCHOOL_TIME_ZONE } from '@/shared/schoolTime';
import { useFocusMonitor, type FocusAction, type FocusRow } from './useFocusMonitor';

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: SCHOOL_TIME_ZONE, timeStyle: 'short' });
const contactClock = new Intl.DateTimeFormat('en-GB', { timeZone: SCHOOL_TIME_ZONE, timeStyle: 'medium' });
const views = {
  KIOSK: 'Kiosk window',
  FULLSCREEN: 'Browser full screen',
  WEB_APP: 'Installed web app',
  BROWSER: 'Browser view',
};
const routine = 4;
const eventNames: Record<string, string> = {
  LMS_LOST_FOCUS: 'LMS lost focus',
  FOCUS_RETURNED: 'Returned to LMS',
  FULLSCREEN_EXITED: 'Exited full screen',
  FULLSCREEN_ENTERED: 'Entered full screen',
  RELEASE_REQUESTED: 'Requested release',
  RELEASE_DENIED: 'Release request declined',
  TIME_CHANGED: 'Time changed',
  RELEASE_APPROVED: 'Released by staff',
};

function focusStatus(row: FocusRow, now: number) {
  const lastContact = Date.parse(row.lastHeartbeatAt ?? row.startedAt);
  const view = views[row.presentationMode];
  if (now - lastContact > 45_000)
    return {
      rank: 1,
      label: row.lastHeartbeatAt ? 'Contact lost' : 'No contact',
      detail: row.lastHeartbeatAt ? view : 'No device report',
      icon: WifiOff,
      color: 'text-destructive',
    };
  if (!row.lastHeartbeatAt)
    return {
      rank: routine,
      label: 'Connecting',
      detail: 'Waiting for device',
      icon: Clock3,
      color: 'text-muted-foreground',
    };
  if (!row.isFocused)
    return { rank: 2, label: 'LMS lost focus', detail: view, icon: AlertTriangle, color: 'text-warning' };
  if (row.presentationMode === 'BROWSER')
    return { rank: 3, label: 'Browser view', detail: 'LMS focused', icon: AlertTriangle, color: 'text-warning' };
  return { rank: routine, label: 'LMS focused', detail: view, icon: CheckCircle2, color: 'text-success' };
}

function queueEntry(row: FocusRow, now: number) {
  const status = focusStatus(row, now);
  return {
    row,
    status,
    rank: row.releaseRequestedAt ? 0 : status.rank,
    sortTime: Date.parse(row.releaseRequestedAt ?? row.endsAt),
    remaining: (Date.parse(row.endsAt) - now) / 60_000,
  };
}

const columns =
  'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3 px-4 xl:grid-cols-[1.2fr_1.1fr_6.5rem_6rem_16rem] xl:items-center';

function SessionRow({
  entry,
  disabled,
  saving,
  onAction,
}: {
  entry: ReturnType<typeof queueEntry>;
  disabled: boolean;
  saving: boolean;
  onAction: (action: FocusAction) => void;
}) {
  const { row, status, remaining } = entry;
  const [expanded, setExpanded] = useState(false);
  const requested = row.releaseRequestedAt;
  const StatusIcon = status.icon;
  return (
    <article aria-label={row.studentName} className="text-sm">
      <div className={columns + ' py-4'}>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 className="font-semibold">{row.studentName}</h2>
          <p className="text-muted-foreground">{row.className}</p>
          {requested && (
            <p className="mt-1 font-medium text-primary">
              Release requested at {clock.format(Date.parse(requested))}
            </p>
          )}
        </div>
        <div className="col-start-1 row-start-2 xl:col-auto xl:row-auto">
          <p className={'flex items-center gap-1.5 font-semibold ' + status.color}>
            <StatusIcon className="size-4 shrink-0" aria-hidden />
            {status.label}
          </p>
          <p className="text-muted-foreground">{status.detail}</p>
        </div>
        <div className="col-start-2 row-start-1 text-right tabular-nums xl:col-auto xl:row-auto xl:text-left">
          <p className="font-semibold">{Math.ceil(remaining)} min left</p>
          <p className="text-muted-foreground">Ends {clock.format(Date.parse(row.endsAt))}</p>
        </div>
        <div className="text-right tabular-nums xl:text-left">
          <p className="text-muted-foreground xl:sr-only">Last contact</p>
          {row.lastHeartbeatAt ? (
            <time dateTime={row.lastHeartbeatAt}>{contactClock.format(Date.parse(row.lastHeartbeatAt))}</time>
          ) : (
            'None yet'
          )}
        </div>
        <div className="col-span-full flex flex-wrap items-center gap-2 xl:col-auto xl:justify-end">
          {saving ? (
            <span role="status">Saving…</span>
          ) : (
            requested && (
              <>
                <Button size="sm" className="h-10 xl:h-9" disabled={disabled} onClick={() => onAction('release')}>
                  Approve
                </Button>
                <Button
                  size="sm"
                  className="h-10 xl:h-9"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => onAction('deny')}
                >
                  Decline
                </Button>
              </>
            )
          )}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-10 xl:ml-0 xl:h-9"
            aria-expanded={expanded}
            aria-controls={expanded ? 'details-' + row.id : undefined}
            onClick={() => setExpanded(!expanded)}
          >
            Details <ChevronDown aria-hidden className={expanded ? 'rotate-180' : ''} />
          </Button>
        </div>
      </div>
      {expanded && (
        <div
          id={'details-' + row.id}
          className="flex flex-wrap items-start justify-between gap-4 border-t bg-muted/40 px-4 py-4"
        >
          <section className="w-full max-w-sm">
            <h3 className="font-semibold">Recent activity</h3>
            <ul className="mt-2 space-y-1.5">
              {row.events.map((event) => (
                <li key={event.id} className="flex justify-between gap-3">
                  {eventNames[event.type] || event.type}
                  <time className="tabular-nums text-muted-foreground" dateTime={event.createdAt}>
                    {clock.format(Date.parse(event.createdAt))}
                  </time>
                </li>
              ))}
              <li className="flex justify-between gap-3">
                Session started{' '}
                <time className="tabular-nums text-muted-foreground" dateTime={row.startedAt}>
                  {clock.format(Date.parse(row.startedAt))}
                </time>
              </li>
            </ul>
          </section>
          <div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={disabled || remaining <= 15} onClick={() => onAction(-15)}>
                −15 min
              </Button>
              <Button variant="outline" disabled={disabled || remaining > 465} onClick={() => onAction(15)}>
                +15 min
              </Button>
              {!requested && (
                <Button variant="outline" disabled={disabled} onClick={() => onAction('release')}>
                  End session
                </Button>
              )}
            </div>
            {remaining <= 15 && <p className="mt-2 text-sm text-muted-foreground">15 minutes or less remain.</p>}
            {remaining > 465 && (
              <p className="mt-2 text-sm text-muted-foreground">The remaining time cannot exceed 8 hours.</p>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

export default function FocusMonitorPage() {
  const { rows, now, lastUpdated, loading, loadError, saving, actionError, refresh, update, dismissError } =
    useFocusMonitor();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'attention' | 'requests'>('all');
  const [release, setRelease] = useState<FocusRow | null>(null);
  const active = rows.map((row) => queueEntry(row, now)).filter((entry) => entry.remaining > 0);
  const filters = {
    all: { label: 'All', entries: active },
    attention: { label: 'Attention', entries: active.filter((entry) => entry.rank < routine) },
    requests: { label: 'Requests', entries: active.filter((entry) => entry.row.releaseRequestedAt) },
  };
  const search = query.trim().toLowerCase();
  const visible = filters[filter].entries
    .filter(({ row }) => [row.studentName, row.className].some((value) => value.toLowerCase().includes(search)))
    .sort(
      (a, b) => a.rank - b.rank || a.sortTime - b.sortTime || a.row.studentName.localeCompare(b.row.studentName),
    );
  const staleRelease =
    release &&
    !active.some(
      ({ row }) =>
        row.id === release.id &&
        row.endsAt === release.endsAt &&
        row.releaseRequestedAt === release.releaseRequestedAt,
    );

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-20">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold">Focus monitor</h1>
          <p className="mt-1 text-pretty text-sm text-muted-foreground">
            The LMS detects lost focus but can’t identify other tabs or apps. Students’ devices report their view,
            which doesn’t prove a device is locked.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {lastUpdated && (
            <p className="text-sm tabular-nums text-muted-foreground">
              Updated {contactClock.format(lastUpdated)} MYT
            </p>
          )}
          <Button variant="outline" disabled={loading || Boolean(saving)} onClick={() => void refresh()}>
            <RefreshCw aria-hidden />
            {loadError ? 'Retry' : 'Refresh'}
          </Button>
        </div>
      </header>
      {loadError && (
        <p role="alert" className="text-sm text-destructive">
          {loadError} {lastUpdated && 'Showing the last update. Refresh before making changes.'}
        </p>
      )}
      {actionError && (
        <div className="flex items-center justify-between gap-3 border bg-card px-4 py-2 text-sm">
          <p role="alert" className="text-destructive">
            {actionError}
          </p>
          <Button variant="ghost" size="icon" aria-label="Dismiss error" onClick={dismissError}>
            <X aria-hidden />
          </Button>
        </div>
      )}
      {!lastUpdated && !loadError && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading focus sessions…
        </p>
      )}
      {lastUpdated && (
        <section aria-label="Active focus sessions" className="rounded-sm border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
            <div role="group" aria-label="Filter sessions" className="flex flex-wrap gap-1">
              {(Object.keys(filters) as (keyof typeof filters)[]).map((key) => (
                <Button
                  key={key}
                  variant="ghost"
                  size="sm"
                  className="h-10 px-2 aria-pressed:bg-primary/10 aria-pressed:text-primary"
                  aria-pressed={key === filter}
                  onClick={() => setFilter(key)}
                >
                  {filters[key].label} <span className="tabular-nums">{filters[key].entries.length}</span>
                </Button>
              ))}
            </div>
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                aria-label="Search by student or class"
                placeholder="Search by student or class"
                className="pl-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>
          {rows.length === 250 && (
            <p className="border-b px-4 py-2 text-sm text-muted-foreground">
              Showing up to 250 sessions. Counts and search cover this list only.
            </p>
          )}
          {visible.length > 0 ? (
            <>
              <div
                aria-hidden
                className={
                  columns + ' hidden border-b bg-muted/50 py-2 text-xs font-semibold text-muted-foreground xl:grid'
                }
              >
                <span>Student</span>
                <span>Focus</span>
                <span>Time left</span>
                <span>Last contact</span>
                <span className="text-right">Actions</span>
              </div>
              <div className="divide-y">
                {visible.map((entry) => (
                  <SessionRow
                    key={entry.row.id}
                    entry={entry}
                    disabled={Boolean(saving || loadError)}
                    saving={saving === entry.row.id}
                    onAction={(action) => {
                      if (action === 'release') setRelease(entry.row);
                      else void update(entry.row, action);
                    }}
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-3 px-4 py-10 text-center text-sm">
              <p role="status">
                {!active.length
                  ? 'No active focus sessions in your classes.'
                  : search
                    ? 'No sessions match your search.'
                    : filter === 'requests'
                      ? 'No pending release requests.'
                      : 'No sessions need attention.'}
              </p>
              {(query || filter !== 'all') && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setQuery('');
                    setFilter('all');
                  }}
                >
                  Show all sessions
                </Button>
              )}
            </div>
          )}
        </section>
      )}
      {release && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setRelease(null);
          }}
        >
          <DialogContent className="shadow-none" showCloseButton={false}>
            <DialogHeader>
              <DialogTitle className="leading-snug [overflow-wrap:anywhere]">
                End the focus session for {release.studentName}?
              </DialogTitle>
              <DialogDescription className="[overflow-wrap:anywhere]">
                {release.className} · Scheduled to end at {clock.format(Date.parse(release.endsAt))} MYT.{' '}
                {release.releaseRequestedAt
                  ? 'Approving the request ends the session immediately.'
                  : 'This student has not requested release. Ending the session takes effect immediately.'}
              </DialogDescription>
            </DialogHeader>
            {(staleRelease || loadError) && (
              <p role="alert" className="text-destructive">
                This session may have changed. Close this dialog and review the latest session.
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setRelease(null)}>
                Cancel
              </Button>
              <Button
                disabled={Boolean(staleRelease || loadError || saving)}
                onClick={() => {
                  setRelease(null);
                  void update(release, 'release');
                }}
              >
                {release.releaseRequestedAt ? 'Approve release' : 'End session'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
