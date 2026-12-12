import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import GedStageTracker, { type GedReadinessItem } from '@/components/ged/GedStageTracker';
import BadgeShelf from '@/components/badges/BadgeShelf';
import { DailyQuestCard } from '../../components/daily-quest/DailyQuestCard';
import { WordTrailCard } from '../../components/word-trail/WordTrailCard';
import { LoadError } from '../../components/ui/load-error';
import { useRequest } from '../../hooks/useRequest';
import { formatMoney } from '../../lib/locale';
import { displayDeadline } from '../../lib/workDeadlines';
import { schoolDateKey } from '@/shared/schoolTime';

interface StudentDashData {
  className: string;
  academicYear?: string;
  currency: string;
  stats: {
    attendanceRate: number | null;
    examAverage: number;
    feeBalance: number;
    feeBalances?: { currency: string; balance: number }[];
    classSize: number;
  };
  upcomingExams: { id: string; title: string; subject: string; date: string; opensAt?: string; type: string }[];
  recentResults: { id: string; title: string; subject: string; score: string; grade: string; date: string }[];
  gedReadiness?: GedReadinessItem[];
}

type Announcement = { id: string; title: string; status?: string; createdAt?: string; className?: string; audience: string };
type Resource = { id: string; title: string; subjectName?: string; type: string };

function DashboardSection({ title, path, children }: { title: string; path?: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-lg border border-border bg-card">
    <div className="flex items-center justify-between gap-3 px-4 py-2">
      <h2 className="py-2 text-lg font-semibold">{title}</h2>
      {path && <Link to={path} className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline">
        View all<span className="sr-only"> {title}</span><ChevronRight className="size-4" aria-hidden />
      </Link>}
    </div>
    <div className="divide-y divide-border border-t border-border text-sm">{children}</div>
  </section>;
}

function DashboardRow({ path, title, detail, children }: { path: string; title: string; detail: string; children?: ReactNode }) {
  return <Link to={path} className="group flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-muted/50">
    <div className="min-w-0 flex-[1_1_9rem] wrap-anywhere">
      <p className="font-semibold text-primary group-hover:underline">{title}</p>
      <p className="mt-1 text-muted-foreground">{detail}</p>
    </div>
    {children}
  </Link>;
}

function SchoolUpdates() {
  const news = useRequest<Announcement[]>('/api/announcements');
  const library = useRequest<Resource[]>('/api/library');
  const announcements = news.data?.filter(item => !item.status || item.status === 'ACTIVE').slice(0, 4);
  const resources = library.data?.slice(0, 3);
  return <>
    <DashboardSection title="Announcements" path="/announcements">
      {news.error ? <LoadError message="Could not load announcements." onRetry={news.retry} /> :
        !announcements?.length ? <p className="p-4 text-muted-foreground">{announcements ? 'No announcements right now.' : 'Loading announcements…'}</p> :
        announcements.map(item => <DashboardRow key={item.id} path={'/announcements/' + item.id} title={item.title}
          detail={[item.createdAt && displayDeadline(schoolDateKey(new Date(item.createdAt))), item.className || item.audience].filter(Boolean).join(' · ')} />)}
    </DashboardSection>
    <DashboardSection title="New in Library" path="/student/library">
      {library.error ? <LoadError message="Could not load library resources." onRetry={library.retry} /> :
        !resources?.length ? <p className="p-4 text-muted-foreground">{resources ? 'No resources yet.' : 'Loading resources…'}</p> :
        resources.map(item => <DashboardRow key={item.id} path={'/library/' + encodeURIComponent(item.id)} title={item.title}
          detail={[item.subjectName, item.type].filter(Boolean).join(' · ')} />)}
    </DashboardSection>
  </>;
}

export default function StudentDashboard() {
  const { data: dash, error, retry } = useRequest<StudentDashData>('/api/student/dashboard');
  if (error || (dash !== undefined && !dash?.stats)) return <LoadError title="Student Dashboard" message="Could not load your dashboard." onRetry={retry} />;
  if (!dash) return <p role="status">Loading your dashboard…</p>;

  const { stats, currency, recentResults, upcomingExams } = dash;
  const balances = stats.feeBalances ?? [{ currency, balance: stats.feeBalance }];
  const due = balances.filter(row => row.balance > 0);
  const metrics = [
    { title: 'Daily attendance', value: stats.attendanceRate == null ? 'No records' : stats.attendanceRate + '%', to: '/student/attendance' },
    { title: 'Exam average', value: recentResults.length ? stats.examAverage + '%' : 'No scores', to: '/student/results' },
    { title: 'Fee balance', value: due.length ? due.map(row => formatMoney(row.balance, row.currency, { code: balances.length > 1 })).join(' · ') : 'Nothing due', to: '/student/fees' },
    { title: 'Class size', value: stats.classSize || 'Unassigned' },
  ];

  return <div className="space-y-6 pb-12">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 wrap-anywhere">
        <h1 className="text-2xl font-bold tracking-tight">Student Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">{[dash.className, dash.academicYear].filter(Boolean).join(' · ')}</p>
      </div>
      <Button variant="outline" nativeButton={false} render={<Link to="/student/profile" />}><User aria-hidden />My Profile</Button>
    </header>
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
      {metrics.map(metric => {
        const content = <>
          <span className="flex items-center justify-between gap-1 text-sm text-muted-foreground">{metric.title}
            {metric.to && <ChevronRight className="size-4 shrink-0 text-primary" aria-hidden />}</span>
          <span className="mt-1 block text-lg font-semibold tabular-nums wrap-anywhere">{metric.value}</span>
        </>;
        return metric.to ? <Link key={metric.title} to={metric.to}
          className="bg-card p-4 hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">{content}</Link>
          : <div key={metric.title} className="bg-card p-4">{content}</div>;
      })}
    </div>
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-6">
        <DashboardSection title="Upcoming Exams" path="/student/exams">
          {!upcomingExams.length && <p className="p-4 text-muted-foreground">No upcoming exams scheduled.</p>}
          {upcomingExams.map(exam => <DashboardRow key={exam.id} path="/student/exams" title={exam.title || exam.subject}
            detail={[exam.subject !== exam.title && exam.subject, exam.type.replaceAll('_', ' '), exam.opensAt ? 'Opens ' + displayDeadline(exam.opensAt, true) : displayDeadline(exam.date)].filter(Boolean).join(' · ')} />)}
        </DashboardSection>
        <DashboardSection title="Recent Results" path="/student/results">
          {!recentResults.length && <p className="p-4 text-muted-foreground">No scores released yet.</p>}
          {recentResults.map(result => <DashboardRow key={result.id} path={'/exam2/attempts/' + encodeURIComponent(result.id) + '/result'}
            title={result.title || result.subject} detail={[result.subject !== result.title && result.subject, displayDeadline(result.date)].filter(Boolean).join(' · ')}>
            <div className="flex items-center gap-3 tabular-nums"><span>{result.score}</span><strong>Grade {result.grade}</strong></div>
          </DashboardRow>)}
        </DashboardSection>
        {dash.gedReadiness?.length > 0 && <DashboardSection title="GED Readiness">
          <div className="p-4"><GedStageTracker readiness={dash.gedReadiness} compact showStats={false} /></div>
        </DashboardSection>}
      </div>
      <div className="min-w-0 space-y-6"><SchoolUpdates /></div>
    </div>
    <DailyQuestCard />
    <WordTrailCard />
    <BadgeShelf />
  </div>;
}
