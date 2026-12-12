import { LoadError } from '../../components/ui/load-error';
import { useRequest } from '../../hooks/useRequest';
import { dateLabel } from '../../components/StudentLife';
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface LeaderboardEntry {
  student: { id: string; studentCode: string; preferredName?: string; user?: { firstName: string; lastName: string } };
  totalAssigned: number;
  totalCompleted: number;
  completionRate: number;
  totalPoints: number;
  averageRating: number | null;
}

function studentLabel(student: LeaderboardEntry['student']) {
  if (student.preferredName) return student.preferredName;
  if (student.user) return `${student.user.firstName} ${student.user.lastName}`;
  return student.studentCode;
}

export default function DutyPerformancePage() {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [query, setQuery] = useState('');
  const { data, error, retry } = useRequest<{ leaderboard: LeaderboardEntry[]; period: {startDate:string; endDate:string} }>(
    '/api/duty-performance/leaderboard?' + query
  );
  const loading = !data && !error;
  const leaderboard = data?.leaderboard ?? [];
  const invalid = Boolean(startDate && endDate && startDate > endDate);
  const fetchLeaderboard = () => {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (params.toString() === query) retry();
    else setQuery(params.toString());
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div className="flex items-center gap-4">
        <Button aria-label="Back" variant="ghost" size="sm" render={<Link to="/duties" />} nativeButton={false}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Trophy className="h-5 w-5" /> Duty Performance
          </h1>
          <p className="text-sm text-muted-foreground">Top performers by points and completion rate (last 90 days by default)</p>
        </div>
      </div>

      <Card>
        <CardContent className="pt-6 flex flex-col sm:flex-row gap-4 sm:items-end">
          <div className="space-y-2 flex-1">
            <Label htmlFor="start">Start Date</Label>
            <Input id="start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="space-y-2 flex-1">
            <Label htmlFor="end">End Date</Label>
            <Input id="end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
          <Button disabled={invalid || loading} onClick={fetchLeaderboard}>Apply</Button>
        </CardContent>
      </Card>

      {invalid && <p role="alert" className="text-sm text-destructive">Choose an end date on or after the start date.</p>}
      {data?.period && <p role="status" className="text-sm text-muted-foreground">Showing {dateLabel(data.period.startDate)} – {dateLabel(data.period.endDate)}</p>}
      {error ? <LoadError message={error} onRetry={retry}/> : <Card>
        <CardContent className="p-0">
          {!loading && leaderboard.length > 0 && <ol className="divide-y md:hidden">
            {leaderboard.map((entry,index) => <li key={entry.student.id} className="space-y-1 p-4 text-sm tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{index+1}. {studentLabel(entry.student)}</span>
                <strong className="shrink-0">{entry.totalPoints} pts</strong>
              </div>
              <p className="text-muted-foreground">{entry.totalCompleted} of {entry.totalAssigned} completed ({Math.round(entry.completionRate)}%)</p>
              <p className="text-muted-foreground">Average rating {entry.averageRating?.toFixed(1) ?? '—'}</p>
            </li>)}
          </ol>}
          <div className={leaderboard.length ? 'hidden md:block' : ''}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>Student</TableHead>
                <TableHead>Assigned</TableHead>
                <TableHead>Completed</TableHead>
                <TableHead>Completion Rate</TableHead>
                <TableHead>Avg Rating</TableHead>
                <TableHead>Points</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Loading...</TableCell>
                </TableRow>
              ) : leaderboard.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No duty activity in this period.</TableCell>
                </TableRow>
              ) : (
                leaderboard.map((entry, index) => (
                  <TableRow key={entry.student.id}>
                    <TableCell className="font-medium">{index + 1}</TableCell>
                    <TableCell>{studentLabel(entry.student)}</TableCell>
                    <TableCell>{entry.totalAssigned}</TableCell>
                    <TableCell>{entry.totalCompleted}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{Math.round(entry.completionRate)}%</Badge>
                    </TableCell>
                    <TableCell>{entry.averageRating !== null ? entry.averageRating.toFixed(1) : '—'}</TableCell>
                    <TableCell className="font-semibold">{entry.totalPoints}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>}
    </div>
  );
}
