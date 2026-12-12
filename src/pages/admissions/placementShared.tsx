import type { ReactNode } from 'react';
import { SCHOOL_TIME_ZONE } from '../../../shared/schoolTime';
import { NavLink } from 'react-router';
import { Check, X } from 'lucide-react';
import {
  PLACEMENT_BAND_GRADES,
  PLACEMENT_BAND_LABELS,
  PLACEMENT_LEVEL_LABELS,
  PLACEMENT_SECTIONS,
  type PlacementLevel,
  type SectionScore,
} from '../../../shared/placementTest';

export const levelTone: Record<PlacementLevel, string> = {
  GED: 'border-success/50 bg-success/10 text-foreground',
  PRE_GED: 'border-primary/50 bg-primary/10 text-foreground',
  BELOW_PRE_GED: 'border-warning/50 bg-warning/10 text-foreground',
};

export function LevelBadge({ level, muted }: { level: PlacementLevel; muted?: boolean }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-sm border px-2 py-0.5 text-xs font-semibold ${muted ? 'border-border bg-transparent text-muted-foreground' : levelTone[level]}`}
    >
      {PLACEMENT_LEVEL_LABELS[level]}
    </span>
  );
}

export function SubjectScores({ scores }: { scores: SectionScore[] }) {
  return (
    <div className="@container">
      <ul className="mt-4 divide-y divide-border border-y border-border text-sm">
        {scores.map((score) => (
          <li
            key={score.section}
            className="grid gap-3 py-3 @xl:grid-cols-[minmax(0,1fr)_minmax(16rem,1.5fr)] @xl:items-center"
          >
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 font-semibold">
                <span>
                  {PLACEMENT_SECTIONS.find((section) => section.id === score.section)?.title ?? score.section}
                </span>
                <span className="tabular-nums">
                  {score.correct}/{score.total}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <LevelBadge level={score.level} />
                {score.answered < score.total && <span>{score.total - score.answered} blank</span>}
              </div>
            </div>
            <dl className="grid grid-cols-3 gap-2 @xl:text-right">
              {score.bands.map((band) => (
                <div key={band.band}>
                  <dt
                    className="text-xs font-medium text-muted-foreground"
                    title={PLACEMENT_BAND_GRADES[band.band]}
                  >
                    {PLACEMENT_BAND_LABELS[band.band]}
                  </dt>
                  <dd className="inline-flex items-center gap-1 tabular-nums">
                    {band.correct}/{band.total}
                    {band.mastered ? (
                      <Check className="size-4 text-success" aria-label="reached" />
                    ) : (
                      <X className="size-4 text-muted-foreground" aria-label="not reached" />
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        Foundation covers {PLACEMENT_BAND_GRADES.FOUNDATION}, Pre-GED {PLACEMENT_BAND_GRADES.PRE_GED}, and GED{' '}
        {PLACEMENT_BAND_GRADES.GED}.
      </p>
    </div>
  );
}

export const statusLabel: Record<string, string> = {
  NEW: 'New',
  REVIEWED: 'Reviewed',
  CONTACTED: 'Contacted',
  ARCHIVED: 'Archived',
};

const sections = [
  { to: '/placement-results', label: 'Results', end: true },
  { to: '/placement-results/questions', label: 'Question bank', end: false },
  { to: '/placement-results/settings', label: 'Settings', end: false },
];

export function PlacementNav() {
  return (
    <nav aria-label="Placement test" className="flex flex-wrap gap-1 border-b border-border">
      {sections.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            `-mb-px inline-flex min-h-11 items-center border-b-2 px-2 sm:px-3 text-sm font-medium transition-colors ${isActive ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function PlacementHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <PlacementNav />
    </div>
  );
}

const placementDateFormat = new Intl.DateTimeFormat('en-MY', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: SCHOOL_TIME_ZONE,
});

export function placementDate(value: string) {
  return placementDateFormat.format(new Date(value));
}
