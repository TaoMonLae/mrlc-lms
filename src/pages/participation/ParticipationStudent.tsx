import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { apiGet } from '../../lib/api';
import { ParticipationSummaryView, type ParticipationSummaryData } from '../../components/participation/ParticipationSummary';
import { ParticipationRangePicker, useParticipationRange } from '../../components/participation/ParticipationRangePicker';

type StudentResponse = {
  student: { id: string; name: string; studentCode: string; className: string | null };
  summary: ParticipationSummaryData;
};

export default function ParticipationStudent() {
  const { studentId } = useParams();
  const range = useParticipationRange();
  const [data, setData] = useState<StudentResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!studentId) return;
    setError(null);
    try {
      setData(await apiGet<StudentResponse>(`/api/participation/students/${studentId}?${range.query}`));
    } catch (err: any) {
      setError(err.message || 'Scores could not be loaded.');
    }
  }, [studentId, range.query]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="mx-auto max-w-[1180px] space-y-6">
      <Link to="/participation" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Participation scores
      </Link>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.035em] text-foreground">{data?.student.name ?? 'Student'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{data ? [data.student.studentCode, data.student.className].filter(Boolean).join(' · ') : ' '}</p>
        </div>
        <ParticipationRangePicker range={range} />
      </header>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 border border-destructive/40 bg-card p-4 text-sm">
          <p className="text-destructive">{error}</p>
          <Button variant="outline" size="sm" onClick={() => void load()}>Try again</Button>
        </div>
      ) : data ? (
        <ParticipationSummaryView summary={data.summary} showStaffDetail />
      ) : (
        <p className="text-sm text-muted-foreground" role="status">Loading scores…</p>
      )}
    </div>
  );
}
