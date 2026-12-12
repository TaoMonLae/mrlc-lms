import { LoadError } from '../../components/ui/load-error';
import { useRequest } from '../../hooks/useRequest';
import { apiSend } from '../../lib/api';
import { dateLabel } from '../../components/StudentLife';
import { Link } from 'react-router';
import { useState } from 'react';
import { CheckCircle2, Clock, ClipboardList, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { usePermissions } from '../../lib/permissions';
import { toast } from 'sonner';
import { dutyExpenseToday } from '../../../shared/dutyExpenses';

interface Assignment {
  id: string;
  scheduledDate: string;
  status: string;
  rating?: number | null;
  pointsEarned?: number | null;
  dutyDefinition: { name: string; type: string; durationMinutes?: number };
  roster: { name: string };
}

interface Statistics {
  totalAssigned: number;
  totalCompleted: number;
  totalSkippedOrFailed: number;
  completionRate: number;
  averageRating: number | null;
  totalPoints: number;
}

export default function StudentDutyView() {
  const { user } = usePermissions();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const { data, error, retry } = useRequest<{ statistics: Statistics; history: Assignment[] }>(
    user?.studentId ? '/api/duty-performance/' + user.studentId : undefined
  );
  const statistics = data?.statistics;
  const assignments = data?.history ?? [];

  const handleUpdateStatus = async (assignmentId: string, status: string) => {
    setUpdatingId(assignmentId);
    try {
      await apiSend('/api/duty-assignments/' + assignmentId, 'PUT', { status });
      toast.success(status === 'COMPLETED' ? 'Marked as completed!' : 'Duty updated');
      retry();
    } catch (error: any) {
      toast.error(error.message || 'Failed to update duty');
    } finally {
      setUpdatingId(null);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return 'bg-green-100 text-green-800';
      case 'IN_PROGRESS':
        return 'bg-blue-100 text-blue-800';
      case 'SKIPPED':
      case 'FAILED':
        return 'bg-red-100 text-red-800';
      case 'EXCUSED':
        return 'bg-muted text-foreground';
      default:
        return 'bg-amber-100 text-amber-800';
    }
  };

  const upcoming = assignments.filter((a) => a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS').reverse();
  const history = assignments.filter((a) => a.status !== 'ASSIGNED' && a.status !== 'IN_PROGRESS');
  const today = dutyExpenseToday();

  if (!user?.studentId) return <p role="alert">No student profile is linked to this account.</p>;
  if (error) return <LoadError title="My Duties" message={error} onRetry={retry} />;
  if (!data) {
    return <div className="flex justify-center items-center h-64">Loading...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">My Duties</h1>
        <p className="text-sm text-muted-foreground">Your assigned chores and duty history</p>
        <Link to="/council" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">Open Council team duties and weekly rotation →</Link>
      </div>

      {statistics && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Completion Rate</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{Math.round(statistics.completionRate)}%</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Completed</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">{statistics.totalCompleted}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Avg Rating</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {statistics.averageRating !== null ? statistics.averageRating.toFixed(1) : '—'}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1">
                <Trophy className="h-3 w-3" /> Points
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{statistics.totalPoints}</div>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-4 w-4" /> Upcoming
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No upcoming duties.</p>
          ) : (
            upcoming.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3 last:border-0 [overflow-wrap:anywhere]">
                <div>
                  <div className="font-medium text-sm">{a.dutyDefinition.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {dateLabel(a.scheduledDate)} · {a.roster.name}
                    {a.dutyDefinition.durationMinutes ? ` · ~${a.dutyDefinition.durationMinutes} min` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge className={getStatusColor(a.status)}>{a.status.replace('_', ' ')}</Badge>
                  {a.status === 'ASSIGNED' && a.scheduledDate.slice(0, 10) <= today && (
                    <Button size="sm" variant="outline" disabled={!!updatingId} onClick={() => handleUpdateStatus(a.id, 'IN_PROGRESS')}>
                      Start
                    </Button>
                  )}
                  {a.status === 'IN_PROGRESS' && a.scheduledDate.slice(0, 10) <= today && (
                    <Button size="sm" disabled={!!updatingId} onClick={() => handleUpdateStatus(a.id, 'COMPLETED')}>
                      <CheckCircle2 className="mr-1 h-3 w-3" /> Mark Done
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4" /> History
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No duty history yet.</p>
          ) : (
            history.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3 last:border-0 [overflow-wrap:anywhere]">
                <div>
                  <div className="font-medium text-sm">{a.dutyDefinition.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {dateLabel(a.scheduledDate)} · {a.roster.name}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {a.rating && <span className="text-amber-500 text-sm">{'★'.repeat(a.rating)}</span>}
                  <Badge className={getStatusColor(a.status)}>{a.status.replace('_', ' ')}</Badge>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
