import {
  CRITERION_LABELS, MAX_PER_CRITERION, PARTICIPATION_CRITERIA, levelFor, monthLabel,
  type DutyAverage, type MonthScores, type ParticipationCriterion, type ScoreTotal,
} from '../../../shared/participation';

export type ParticipationSummaryData = {
  from: string;
  to: string;
  months: Array<{ month: string; scores: MonthScores; total: ScoreTotal; comment: string | null }>;
  averages: MonthScores;
  monthsRated: Record<ParticipationCriterion, number>;
  total: ScoreTotal;
  latestComment: { month: string; text: string; by: string | null } | null;
  detail?: Array<{ month: string; duty: Record<'cooking' | 'cleaning', DutyAverage>; overrideReason: string | null; ratedByName: string | null; updatedAt: string | null }>;
};

export const formatScore = (value: number | null) => (value === null ? '—' : Number.isInteger(value) ? String(value) : value.toFixed(1));

export function totalLabel(total: ScoreTotal) {
  if (total.rated === 0) return 'Not rated';
  return `${formatScore(total.total)} / ${total.max}`;
}

function ScoreBar({ value }: { value: number | null }) {
  if (value === null) return null;
  return (
    <span className="mt-1.5 block h-1.5 w-full max-w-28 bg-muted" aria-hidden="true">
      <span className="block h-full bg-primary" style={{ width: `${(value / MAX_PER_CRITERION) * 100}%` }} />
    </span>
  );
}

function rangeLabel(from: string, to: string) {
  return from === to ? monthLabel(from) : `${monthLabel(from)} to ${monthLabel(to)}`;
}

export function ParticipationSummaryView({ summary, showStaffDetail = false }: { summary: ParticipationSummaryData; showStaffDetail?: boolean }) {
  if (summary.months.length === 0) {
    return (
      <p className="border border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">
        No out-of-class scores for {rangeLabel(summary.from, summary.to)} yet.
      </p>
    );
  }
  const detailByMonth = new Map((summary.detail ?? []).map((row) => [row.month, row]));
  return (
    <div className="space-y-6">
      <section aria-labelledby="participation-averages" className="border border-border bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border px-5 py-4">
          <h3 id="participation-averages" className="font-semibold text-foreground">Average for {rangeLabel(summary.from, summary.to)}</h3>
          <p className="text-sm text-muted-foreground">
            <span className="text-lg font-semibold tabular-nums text-foreground">{totalLabel(summary.total)}</span>
            {!summary.total.complete && summary.total.rated > 0 && <span> · {summary.total.rated} of 6 areas rated</span>}
          </p>
        </div>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Average score in each area, out of 5</caption>
          <thead className="border-b border-border bg-muted text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-5 py-2.5 font-semibold">Area</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Average out of 5</th>
              <th scope="col" className="hidden px-3 py-2.5 font-semibold sm:table-cell">Months scored</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {PARTICIPATION_CRITERIA.map((criterion) => {
              const value = summary.averages[criterion];
              return (
                <tr key={criterion}>
                  <th scope="row" className="px-5 py-3 font-medium text-foreground">{CRITERION_LABELS[criterion]}</th>
                  <td className="px-3 py-3">
                    <span className="font-semibold tabular-nums text-foreground">{formatScore(value)}</span>
                    {value !== null && <span className="ml-2 text-xs text-muted-foreground">{levelFor(value)}</span>}
                    <ScoreBar value={value} />
                  </td>
                  <td className="hidden px-3 py-3 tabular-nums text-muted-foreground sm:table-cell">{summary.monthsRated[criterion] || 'Not rated'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {summary.latestComment && (
        <figure className="border border-border bg-card px-5 py-4">
          <blockquote className="text-sm leading-6 text-foreground">{summary.latestComment.text}</blockquote>
          <figcaption className="mt-2 text-xs text-muted-foreground">
            {summary.latestComment.by ? `${summary.latestComment.by}, ` : ''}{monthLabel(summary.latestComment.month)}
          </figcaption>
        </figure>
      )}

      <section aria-labelledby="participation-months" className="border border-border bg-card">
        <h3 id="participation-months" className="border-b border-border px-5 py-4 font-semibold text-foreground">Month by month</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <caption className="sr-only">Scores for each month, out of 5, with the monthly total</caption>
            <thead className="border-b border-border bg-muted text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="sticky left-0 bg-muted px-5 py-2.5 font-semibold">Month</th>
                {PARTICIPATION_CRITERIA.map((criterion) => <th key={criterion} scope="col" className="px-3 py-2.5 font-semibold">{CRITERION_LABELS[criterion]}</th>)}
                <th scope="col" className="px-3 py-2.5 font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...summary.months].reverse().map((row) => {
                const detail = detailByMonth.get(row.month);
                return (
                  <tr key={row.month} className="align-top">
                    <th scope="row" className="sticky left-0 bg-card px-5 py-3 font-medium text-foreground">
                      {monthLabel(row.month)}
                      {row.comment && <p className="mt-1 max-w-56 text-xs font-normal leading-5 text-muted-foreground">{row.comment}</p>}
                    </th>
                    {PARTICIPATION_CRITERIA.map((criterion) => {
                      const duty = (criterion === 'cooking' || criterion === 'cleaning') ? detail?.duty[criterion] : undefined;
                      return (
                        <td key={criterion} className="px-3 py-3 tabular-nums text-foreground">
                          {formatScore(row.scores[criterion])}
                          {duty && duty.counted > 0 && (
                            <span className="block text-xs text-muted-foreground">{duty.counted} {duty.counted === 1 ? 'duty' : 'duties'}{duty.missed ? `, ${duty.missed} missed` : ''}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-3 font-semibold tabular-nums text-foreground">{totalLabel(row.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {showStaffDetail && (summary.detail ?? []).some((row) => row.overrideReason) && (
          <ul className="space-y-1 border-t border-border px-5 py-4 text-xs text-muted-foreground">
            {(summary.detail ?? []).filter((row) => row.overrideReason).map((row) => (
              <li key={row.month}><span className="font-medium text-foreground">{monthLabel(row.month)}:</span> duty score changed by {row.ratedByName || 'staff'}: {row.overrideReason}</li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs leading-5 text-muted-foreground">
        Scores describe life outside lessons: duties, using English, being on campus, activities and respect. They are not part of academic grades or GED readiness.
      </p>
    </div>
  );
}
