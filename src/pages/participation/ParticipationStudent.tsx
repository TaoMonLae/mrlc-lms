import { useRequest } from '../../hooks/useRequest';
import { Link, useParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ParticipationSummaryView, type ParticipationSummaryData } from '../../components/participation/ParticipationSummary';
import { ParticipationRangePicker, useParticipationRange } from '../../components/participation/ParticipationRangePicker';

type StudentResponse = {
  student: { id: string; name: string; studentCode: string; className: string | null };
  summary: ParticipationSummaryData;
};

export default function ParticipationStudent() {
  const { studentId } = useParams();
  const range = useParticipationRange();
  const { data, error, retry } = useRequest<StudentResponse>(`/api/participation/students/${studentId}?${range.query}`);

  return (
    <div className="mx-auto max-w-[1180px] space-y-6">
      <Link to="/participation" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Participation scores
      </Link>
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{data?.student.name ?? 'Student'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{data ? [data.student.studentCode, data.student.className].filter(Boolean).join(' · ') : ' '}</p>
        </div>
        <ParticipationRangePicker range={range} />
      </header>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 border border-destructive/40 bg-card p-4 text-sm">
          <p className="text-destructive">{error}</p>
          <Button variant="outline" size="sm" onClick={retry}>Try again</Button>
        </div>
      ) : data ? (
        <ParticipationSummaryView summary={data.summary} showStaffDetail />
      ) : (
        <p className="text-sm text-muted-foreground" role="status">Loading scores…</p>
      )}
    </div>
  );
}
