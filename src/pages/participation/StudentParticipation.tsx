import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { apiGet } from '../../lib/api';
import { ParticipationSummaryView, type ParticipationSummaryData } from '../../components/participation/ParticipationSummary';
import { ParticipationRangePicker, useParticipationRange } from '../../components/participation/ParticipationRangePicker';

export default function StudentParticipation() {
  const range = useParticipationRange();
  const [summary, setSummary] = useState<ParticipationSummaryData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setSummary((await apiGet<{ summary: ParticipationSummaryData }>(`/api/student/participation?${range.query}`)).summary);
    } catch (err: any) {
      setError(err.message || 'Your scores could not be loaded.');
    }
  }, [range.query]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="mx-auto max-w-[1180px] space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.035em] text-foreground">My participation</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Each month your teachers score how you take part in school life, from 1 to 5: duties, speaking English, being on campus, activities and respect.
          </p>
        </div>
        <ParticipationRangePicker range={range} />
      </header>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 border border-destructive/40 bg-card p-4 text-sm">
          <p className="text-destructive">{error}</p>
          <Button variant="outline" size="sm" onClick={() => void load()}>Try again</Button>
        </div>
      ) : summary ? (
        <ParticipationSummaryView summary={summary} />
      ) : (
        <p className="text-sm text-muted-foreground" role="status">Loading your scores…</p>
      )}
    </div>
  );
}
