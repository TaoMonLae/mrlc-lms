import { dailyStudyPlan } from '@/shared/languageQuestStudy';
import { removeLesson, savedLessons } from '@/src/lib/languageQuestSessions';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, BookOpen, Crown, Flame, Heart, LayoutGrid, Languages, Map, Search, Sparkles, Star, Trophy, WholeWord, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiGet } from '@/src/lib/api';
import type { LanguageQuestCourseSummary, LanguageQuestOverview } from '@/src/types/languageQuest';
import { useAuth } from '@/src/providers/AuthProvider';
import { LanguageQuestCourseFolders } from '@/src/components/games/LanguageQuestCourseFolder';
import { useLanguageQuestSupport } from '@/src/components/games/LanguageQuestSupport';
import { orderedLanguageQuestCategories } from '@/shared/languageQuestCourseCategories';
import { QuestDepthStage, QuestReveal, QuestStaggeredText } from '@/src/components/games/LanguageQuestMotion';

const LanguageQuestEngagement = lazy(() => import('@/src/components/games/LanguageQuestEngagement').then((module) => ({ default: module.LanguageQuestEngagement })));
const LanguageQuestLanguageAlbums = lazy(() => import('@/src/components/games/LanguageQuestEngagement').then((module) => ({ default: module.LanguageQuestLanguageAlbums })));
const LanguageQuestRewardTrack = lazy(() => import('@/src/components/games/LanguageQuestRewards').then((module) => ({ default: module.LanguageQuestRewardTrack })));
const LanguageQuestLegendaryVault = lazy(() => import('@/src/components/games/LanguageQuestLegendaryRewards').then((module) => ({ default: module.LanguageQuestLegendaryVault })));
const LanguageQuestAchievements = lazy(() => import('@/src/components/games/LanguageQuestAchievements').then((module) => ({ default: module.LanguageQuestAchievements })));

function TabLoading() {
  return <div role="status" className="py-8 text-center text-sm font-semibold text-[var(--lq-slate-caption)]">Loading your progress…</div>;
}

function HeroStat({ icon, value, label }: { icon: React.ReactNode; value: string | number; label: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3 px-3 py-3 sm:px-5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/25 bg-white/10">{icon}</span>
      <div className="min-w-0 leading-tight">
        <p className="truncate text-lg font-extrabold tabular-nums">{value}</p>
        <p className="truncate text-[9px] font-bold uppercase tracking-[0.14em] text-white/65">{label}</p>
      </div>
    </div>
  );
}

function HeartRefillBar({
  hearts,
  maxHearts,
  unlockedSurpriseCards,
  totalSurpriseCards,
}: {
  hearts: number;
  maxHearts: number;
  unlockedSurpriseCards: number;
  totalSurpriseCards: number;
}) {
  const low = hearts < maxHearts;
  return (
    <section className={`flex items-center justify-between gap-3 border-y px-1 py-3 ${low ? 'border-rose-200/90 bg-rose-50/70 dark:border-rose-500/25 dark:bg-rose-950/20' : 'border-[var(--lq-steel-border)] bg-white/45 dark:border-slate-700 dark:bg-slate-900/25'}`}>
      <div className="flex min-w-0 items-center gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${low ? 'bg-rose-600 text-white' : 'border border-[var(--lq-steel-border)] bg-white text-[var(--lq-slate-caption)] dark:border-slate-700 dark:bg-slate-900'}`}>
          <Heart className="h-4 w-4 fill-current" />
        </span>
        <p className="min-w-0 text-sm font-bold text-slate-700 dark:text-slate-200">
          {low
            ? 'Take a short review quiz to refill a heart and reveal a surprise card.'
            : `Hearts are full • ${unlockedSurpriseCards}/${totalSurpriseCards} surprise cards found`}
        </p>
      </div>
      <Link
        to={low ? '/games/language-quest/heart-refill' : '/games/language-quest/profile#quest-cards'}
        className={buttonVariants({
          size: 'sm',
          variant: low ? 'default' : 'outline',
          className: `min-h-11 rounded-full ${low ? 'bg-rose-700 text-white hover:bg-rose-800' : ''}`,
        })}
      >
        {low ? 'Refill a heart' : 'View cards'}
      </Link>
    </section>
  );
}

function CourseLibrary({ courses }: { courses: LanguageQuestCourseSummary[] }) {
  const { explanationLanguage, lq } = useLanguageQuestSupport();
  const [params] = useSearchParams();
  const [query, setQuery] = useState(() => (params.get('q') ?? '').slice(0, 160));
  const search = query.trim().toLocaleLowerCase();
  const matchingCourses = search
    ? courses.filter((course) => [course.title, course.description, course.language, course.category, course.code]
      .some((value) => value?.toLocaleLowerCase().includes(search)))
    : courses;
  const courseGroups = orderedLanguageQuestCategories(matchingCourses);

  return (
    <section id="course-library" className="scroll-mt-28" aria-labelledby="language-quest-course-library-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--lq-signal-blue)]">Continue learning</p>
          <h2 id="language-quest-course-library-title" className="mt-1 text-xl font-bold text-[var(--lq-charcoal)] dark:text-white">Choose a course</h2>
          <p lang={explanationLanguage} className="mt-1 text-sm text-[var(--lq-slate-caption)] dark:text-slate-300">{lq('progressSaved')}</p>
        </div>
      </div>

      {courses.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <Input
              type="search"
              aria-label="Search courses"
              placeholder="Search courses…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-11 rounded-xl border-[var(--lq-steel-border)] bg-white pl-10 pr-10 dark:border-slate-700 dark:bg-slate-900"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear course search"
                className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-signal-blue)] dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          {search && <p role="status" className="text-sm font-semibold text-[var(--lq-slate-caption)]">{matchingCourses.length} {matchingCourses.length === 1 ? 'course' : 'courses'} found</p>}
        </div>
      )}

      {courses.length === 0 ? (
        <div className="lq-card border border-dashed border-[var(--lq-steel-border)] p-12 text-center dark:border-slate-700">
          <BookOpen className="mx-auto h-11 w-11 text-[var(--lq-signal-blue)]/50" />
          <p className="mt-3 font-semibold text-[var(--lq-charcoal)] dark:text-slate-200">No published courses yet</p>
          <p className="mt-1 text-sm text-[var(--lq-slate-caption)]">A teacher or administrator can create the first course.</p>
        </div>
      ) : matchingCourses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--lq-steel-border)] bg-white/60 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900/40">
          <p className="font-bold text-[var(--lq-charcoal)] dark:text-white">No courses match “{query.trim()}”</p>
          <p className="mt-1 text-sm text-[var(--lq-slate-caption)]">Try a language, subject, or course name.</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => setQuery('')}>Show all courses</Button>
        </div>
      ) : (
        <LanguageQuestCourseFolders
          groups={courseGroups}
          idPrefix="learner-course-folder"
          courseGridClassName="!gap-4 !overflow-visible !border-0 !bg-transparent"
          renderCourse={(course) => (
            <article key={course.id} className="group min-w-0 rounded-2xl border-2 border-[#e5e5e5] bg-white p-5 shadow-[0_5px_0_#e5e5e5] transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-1 hover:border-[#b8e986] hover:shadow-[0_7px_0_#b8e986] dark:border-slate-700 dark:bg-slate-900 dark:shadow-[0_5px_0_#334155] dark:hover:border-[#58a700] dark:hover:shadow-[0_7px_0_#3f8f00]">
                <div className="flex items-start gap-4">
                  <div className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-[#b8e986] bg-[#f2ffe8] text-3xl shadow-[0_3px_0_#b8e986] dark:border-[#3f8f00] dark:bg-[#58cc02]/10 dark:shadow-[0_3px_0_#3f8f00]">
                    {course.imageEmoji || <BookOpen className="h-6 w-6" aria-hidden="true" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-black uppercase tracking-[0.14em] text-[#58a700]">{course.language}</span>
                    <h4 className="mt-1 text-lg font-black leading-tight text-[var(--lq-charcoal)] dark:text-white">{course.title}</h4>
                  </div>
                </div>
                <p className="mt-3 min-h-10 text-sm leading-5 text-[var(--lq-slate-caption)] dark:text-slate-300">{course.description || 'A new language adventure.'}</p>
                <div className="mt-4 flex items-center justify-between text-xs font-bold text-[var(--lq-slate-caption)]">
                  <span>{course.lessonCount} lessons</span>
                  <span>{course.progressPercent}% complete</span>
                </div>
                <Progress value={course.progressPercent} className="mt-2 [&_[data-slot=progress-track]]:h-3 [&_[data-slot=progress-track]]:rounded-full [&_[data-slot=progress-track]]:bg-[#e5e5e5] [&_[data-slot=progress-indicator]]:rounded-full [&_[data-slot=progress-indicator]]:bg-[#58cc02]" />
                <div className="mt-5 flex items-center gap-2">
                  <Link
                    to={course.completed && !course.certificateEligible && course.finalExam.available ? `/games/language-quest/courses/${course.id}/final-exam` : course.nextLessonId ? `/games/language-quest/lessons/${course.nextLessonId}` : `/games/language-quest/courses/${course.id}`}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-[#46a302] bg-[#58cc02] px-4 text-sm font-black text-white shadow-[0_4px_0_#46a302] outline-none transition-[transform,box-shadow,filter] duration-150 hover:-translate-y-0.5 hover:shadow-[0_5px_0_#46a302] hover:brightness-[1.03] active:translate-y-[3px] active:shadow-[0_1px_0_#46a302] focus-visible:ring-4 focus-visible:ring-[#58cc02]/25"
                  >
                    {course.certificateEligible ? 'Certificate earned' : course.completed && course.finalExam.available ? 'Take final exam' : course.completed ? 'Exam setup required' : course.nextLessonId ? (course.progressPercent > 0 ? 'Resume lesson' : 'Start course') : 'View course'}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  {course.progressPercent > 0 && (
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-11 w-11 shrink-0 rounded-xl border-2 border-[#84d8ff] text-[#1899d6] shadow-[0_3px_0_#84d8ff]"
                      aria-label="View course path"
                      title="View course path"
                      render={<Link to={`/games/language-quest/courses/${course.id}`} />}
                      nativeButton={false}
                    >
                      <Map className="h-4 w-4" />
                    </Button>
                  )}
                </div>
            </article>
          )}
        />
      )}
    </section>
  );
}

function StudyPlan({ userId, overview, next }: {
  userId: string;
  overview?: LanguageQuestOverview;
  next?: LanguageQuestCourseSummary;
}) {
  const [saved, setSaved] = useState(() => savedLessons(userId));
  const interrupted = saved.find(item => item.checkpoint?.pending.length) ?? saved.find(item => item.checkpoint);
  const resume = interrupted?.checkpoint ? {
    title: 'Resume ' + interrupted.lesson.title,
    reason: interrupted.checkpoint.pending.length
      ? interrupted.checkpoint.pending.length + ' waiting to sync'
      : interrupted.lesson.course.title + ' · ' + (interrupted.checkpoint.phase === 'quiz'
        ? 'Question ' + (interrupted.checkpoint.index + 1) + ' of ' + interrupted.checkpoint.queue.length
        : 'Continue ' + interrupted.checkpoint.phase + ' practice'),
    path: 'lessons/' + interrupted.lesson.id,
  } : undefined;
  const activity = overview?.studyActivity;
  const tasks = overview && activity ? dailyStudyPlan(activity, overview.profile.hearts, next?.nextLessonId ? {
    title: 'Study ' + next.title, path: 'lessons/' + next.nextLessonId,
  } : undefined, resume) : [];
  if (!activity && !saved.length) return null;
  return (
    <section className="min-w-0 border-y border-slate-200 py-4 text-slate-900 dark:border-slate-700 dark:text-white">
      {activity && <>
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h2 className="text-lg font-extrabold">Today’s study plan</h2>
          <p className="text-sm font-semibold tabular-nums text-slate-600 dark:text-slate-300">{activity.newAnswers} new {activity.newAnswers === 1 ? 'answer' : 'answers'} · {activity.reviews} {activity.reviews === 1 ? 'review' : 'reviews'}</p>
        </div>
        <ol className="mt-2 divide-y divide-slate-200 dark:divide-slate-700">
          {tasks.map((task, index) => <li key={task.path}>
            <Link to={'/games/language-quest/' + task.path} className="group flex items-center gap-3 py-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-100 font-bold text-blue-900 dark:bg-blue-950 dark:text-blue-200">{index + 1}</span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <strong className="block group-hover:underline">{task.title}</strong>
                <span className="text-sm text-slate-600 dark:text-slate-300">{task.reason}</span>
              </span>
              <ArrowRight className="size-5 shrink-0" />
            </Link>
          </li>)}
        </ol>
        {!tasks.length && <p className="py-2">You’re caught up for today. Choose any lesson for extra practice.</p>}
      </>}
      {saved.length > 0 && <details open={!overview} className="mt-2">
        <summary className="cursor-pointer py-2 text-sm font-bold">Offline lessons ({saved.length})</summary>
        <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">Opened lessons stay in this browser. Open a saved lesson online to sync answers. Audio may need internet.</p>
        {saved.map(({ lesson, checkpoint }) => (
          <div key={lesson.id} className="flex items-center justify-between gap-3 border-t py-2">
            <Link className="min-w-0 flex-1 py-2 text-sm font-bold hover:underline [overflow-wrap:anywhere]" to={'/games/language-quest/lessons/' + lesson.id}>
              {lesson.course.title} · {lesson.title}
              {!!checkpoint?.pending.length && <span className="block font-medium">{checkpoint.pending.length} waiting to sync</span>}
            </Link>
            <Button variant="outline" aria-label={'Remove ' + lesson.title + ' from device'} onClick={() => {
              if (checkpoint && !window.confirm('Remove the saved lesson, resume point and any unsent answers from this device?')) return;
              removeLesson(userId, lesson.id);
              setSaved(savedLessons(userId));
            }}>Remove</Button>
          </div>
        ))}
      </details>}
    </section>
  );
}

export default function LanguageQuestHome() {
  const { user } = useAuth();
  const { explanationLanguage, lq } = useLanguageQuestSupport();
  const [data, setData] = useState<LanguageQuestOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [activeTab, setActiveTab] = useState('learn');

  const load = () => {
    setLoading(true);
    setFailed(false);
    if (!navigator.onLine) {
      setFailed(true);
      setLoading(false);
      return;
    }
    apiGet<LanguageQuestOverview>('/api/language-quest/overview', { timeoutMs: 15000 })
      .then(setData)
      .catch((error: any) => {
        setFailed(true);
        toast.error(error?.message || 'Could not load Learning Quest');
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) {
    return (
      <div className="space-y-6 pb-10" aria-busy="true" aria-label="Loading Learning Quest">
        <div className="lq-home-hero overflow-hidden p-6 sm:p-8">
          <Skeleton className="h-4 w-32 rounded-full bg-white/20" />
          <Skeleton className="mt-5 h-10 w-80 max-w-full bg-white/20" />
          <Skeleton className="mt-4 h-4 w-full max-w-lg bg-white/15" />
          <Skeleton className="mt-2 h-4 w-2/3 max-w-md bg-white/15" />
          <div className="mt-8 grid grid-cols-2 divide-x divide-white/15 border-t border-white/15 pt-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, statIndex) => <Skeleton key={statIndex} className="mx-4 my-3 h-10 bg-white/15" />)}
          </div>
        </div>
        <div className="border-t border-[var(--lq-steel-border)] pt-6">
          <Skeleton className="h-6 w-44" />
          <div className="mt-5 flex gap-5 overflow-hidden">
            {Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-24 w-24 shrink-0 rounded-full" />)}
          </div>
          <div className="mt-7 grid gap-px overflow-hidden rounded-2xl border border-[var(--lq-steel-border)] bg-[var(--lq-steel-border)] md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, cardIndex) => (
              <div key={cardIndex} className="space-y-3 bg-white p-5 dark:bg-slate-900">
                  <div className="flex items-start gap-4">
                    <Skeleton className="h-14 w-14 shrink-0 rounded-full" />
                    <div className="flex-1 space-y-2 pt-1">
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-5 w-32" />
                    </div>
                  </div>
                  <Skeleton className="h-9 w-full rounded-xl" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (failed || !data) {
    if (user && savedLessons(user.id).length) return <div className="mx-auto max-w-2xl py-5">
      <h1 className="mb-4 text-2xl font-bold">Study on this device</h1>
      <StudyPlan userId={user.id} />
      <Button className="mt-4" onClick={load}>Reconnect to library</Button>
    </div>;
    return (
      <div className="border-y border-[var(--lq-steel-border)] bg-white/60 px-5 py-16 text-center dark:border-slate-700 dark:bg-slate-900/40">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full border-2 border-[var(--lq-steel-border)] text-[var(--lq-signal-blue)] dark:border-slate-700"><Languages className="h-8 w-8" /></span>
        <h1 className="mt-5 text-2xl font-extrabold text-[var(--lq-charcoal)] dark:text-white">Learning Quest is taking a short break</h1>
        <p className="mt-2 text-sm text-[var(--lq-slate-caption)]">Your progress is safe. Try loading the course library again.</p>
        <button type="button" className="lq-btn-primary mt-5" onClick={load}>Try Again</button>
      </div>
    );
  }

  const nextCourse = data.courses.find((course) => course.id === data.profile.activeCourseId && !course.completed)
    ?? data.courses.find((course) => course.progressPercent > 0 && !course.completed)
    ?? data.courses.find((course) => !course.completed)
    ?? data.courses[0];
  const nextHref = nextCourse?.nextLessonId
    ? `/games/language-quest/lessons/${nextCourse.nextLessonId}`
    : nextCourse
      ? `/games/language-quest/courses/${nextCourse.id}`
      : '#course-library';
  const learnerName = user?.name?.trim().split(/\s+/)[0] || 'Learner';

  return (
    <div className="min-w-0 max-w-full space-y-5 pb-8 sm:space-y-6 sm:pb-10">
      <section className="lq-home-hero relative overflow-hidden text-white">
        <div className="lq-hero-grid absolute inset-0 opacity-30" aria-hidden="true" />
        <div className="relative grid min-h-[390px] items-center gap-8 px-5 py-8 sm:px-8 sm:py-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,.85fr)] lg:px-10">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-white/70">
              <Sparkles className="h-3.5 w-3.5 text-[var(--lq-spring-mint)]" /> Your learning passport
            </p>
            <QuestStaggeredText
              text={`${learnerName}, your next small win is ready.`}
              className="mt-5 max-w-[14ch] text-balance text-[clamp(2.35rem,6vw,4.8rem)] font-extrabold leading-[0.94] tracking-[-0.055em] text-white"
            />
            <p lang={explanationLanguage} className="mt-5 max-w-xl text-pretty text-sm leading-6 text-white/78 sm:text-base sm:leading-7">
              {lq('journeySummary')}
            </p>
            {nextCourse && (
              <div className="mt-7 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                <Link to={nextHref} className="lq-btn-primary min-h-12 px-6">
                  {nextCourse.progressPercent > 0 ? 'Continue' : 'Start'} {nextCourse.title}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <p className="text-xs font-bold text-white/65">{nextCourse.progressPercent}% complete · {nextCourse.lessonCount} lessons</p>
                <Link to="/games/language-quest/leaderboard" className="lq-home-social-link">
                  Meet learning friends <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>

          <QuestDepthStage className="mx-auto hidden w-full max-w-sm lg:block">
            <div className="lq-home-passport relative aspect-[4/3] overflow-hidden p-6">
              <span className="absolute left-6 top-6 rounded bg-white px-3 py-1.5 text-xs font-extrabold text-[var(--lq-signal-blue)]">Hello, {learnerName}!</span>
              <img
                src="/icons/LanguageQuests_Graphics/Owl School 12.svg"
                alt="A friendly owl guide ready for the next lesson"
                width="320"
                height="240"
                className="lq-depth-2 absolute bottom-0 right-2 h-[82%] w-[82%] object-contain drop-shadow-2xl"
              />
              <span className="absolute bottom-5 left-5 grid h-16 w-16 place-items-center rounded-full border-4 border-white/25 bg-[var(--lq-spring-mint)] text-center text-xs font-extrabold leading-tight text-[var(--lq-charcoal)]">
                {nextCourse?.progressPercent ?? 0}%<br />done
              </span>
            </div>
          </QuestDepthStage>
        </div>

        <div className="relative grid grid-cols-2 divide-x divide-y divide-white/15 border-t border-white/15 bg-black/5 sm:divide-y-0 lg:grid-cols-4">
          <HeroStat icon={<Heart className="h-4 w-4 fill-current" />} value={`${data.profile.hearts}/${data.profile.maxHearts}`} label="Hearts" />
          <HeroStat icon={<Star className="h-4 w-4 fill-current" />} value={data.profile.points} label="Total XP" />
          <HeroStat icon={<Flame className="h-4 w-4 fill-current" />} value={data.profile.currentStreak} label="Day streak" />
          <HeroStat icon={<Trophy className="h-4 w-4" />} value={data.profile.bestStreak} label="Best streak" />
        </div>
      </section>

      {user && <StudyPlan userId={user.id} overview={data} next={nextCourse} />}

      <HeartRefillBar
        hearts={data.profile.hearts}
        maxHearts={data.profile.maxHearts}
        unlockedSurpriseCards={data.surpriseCards.unlockedCount}
        totalSurpriseCards={data.surpriseCards.totalCount}
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        <div className="border-b border-[var(--lq-steel-border)] dark:border-slate-700">
          <TabsList className="lq-mode-rail flex !h-auto w-full justify-start gap-1 overflow-x-auto bg-transparent p-0">
            <TabsTrigger value="learn" className="h-13 min-h-0 shrink-0 gap-2 rounded-none border-b-[3px] border-transparent px-4 font-extrabold text-[var(--lq-slate-caption)] after:hidden focus-visible:ring-2 focus-visible:ring-inset data-active:border-[var(--lq-signal-blue)] data-active:bg-transparent data-active:text-[var(--lq-signal-blue)]">
              <BookOpen className="h-4 w-4" /> Learn
            </TabsTrigger>
            <TabsTrigger value="missions" className="h-13 min-h-0 shrink-0 gap-2 rounded-none border-b-[3px] border-transparent px-4 font-extrabold text-[var(--lq-slate-caption)] after:hidden focus-visible:ring-2 focus-visible:ring-inset data-active:border-[var(--lq-signal-blue)] data-active:bg-transparent data-active:text-[var(--lq-signal-blue)]">
              <Flame className="h-4 w-4" /> Missions
            </TabsTrigger>
            <TabsTrigger value="cards" className="h-13 min-h-0 shrink-0 gap-2 rounded-none border-b-[3px] border-transparent px-4 font-extrabold text-[var(--lq-slate-caption)] after:hidden focus-visible:ring-2 focus-visible:ring-inset data-active:border-[var(--lq-signal-blue)] data-active:bg-transparent data-active:text-[var(--lq-signal-blue)]">
              <Trophy className="h-4 w-4" /> Quest Cards
            </TabsTrigger>
            <TabsTrigger value="vault" className="h-13 min-h-0 shrink-0 gap-2 rounded-none border-b-[3px] border-transparent px-4 font-extrabold text-[var(--lq-slate-caption)] after:hidden focus-visible:ring-2 focus-visible:ring-inset data-active:border-[var(--lq-signal-blue)] data-active:bg-transparent data-active:text-[var(--lq-signal-blue)]">
              <Crown className="h-4 w-4" /> Vault
            </TabsTrigger>
            <TabsTrigger value="albums" className="h-13 min-h-0 shrink-0 gap-2 rounded-none border-b-[3px] border-transparent px-4 font-extrabold text-[var(--lq-slate-caption)] after:hidden focus-visible:ring-2 focus-visible:ring-inset data-active:border-[var(--lq-signal-blue)] data-active:bg-transparent data-active:text-[var(--lq-signal-blue)]">
              <LayoutGrid className="h-4 w-4" /> Albums
            </TabsTrigger>
            <TabsTrigger value="achievements" className="h-13 min-h-0 shrink-0 gap-2 rounded-none border-b-[3px] border-transparent px-4 font-extrabold text-[var(--lq-slate-caption)] after:hidden focus-visible:ring-2 focus-visible:ring-inset data-active:border-[var(--lq-signal-blue)] data-active:bg-transparent data-active:text-[var(--lq-signal-blue)]">
              <Sparkles className="h-4 w-4" /> Awards
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="learn" className="space-y-5 outline-none">
          <QuestReveal><CourseLibrary courses={data.courses} /></QuestReveal>
          <div className="flex items-start gap-3 border-y border-[var(--lq-steel-border)] bg-white/45 px-1 py-4 dark:border-slate-700 dark:bg-slate-900/25">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--lq-steel-border)] bg-white text-[var(--lq-signal-blue)] dark:border-slate-700 dark:bg-slate-900"><WholeWord className="h-4 w-4" /></span>
            <div>
              <h2 lang={explanationLanguage} className="text-sm font-black text-slate-900 dark:text-white">{lq('sentenceFeatureTitle')}</h2>
              <p lang={explanationLanguage} className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-300">{lq('sentenceFeatureBody')}</p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="missions" className="outline-none">
          {activeTab === 'missions' && <Suspense fallback={<TabLoading />}><LanguageQuestEngagement onXpChanged={load} /></Suspense>}
        </TabsContent>

        <TabsContent value="cards" className="outline-none">
          {activeTab === 'cards' && <Suspense fallback={<TabLoading />}><LanguageQuestRewardTrack rewards={data.profile.rewards} bestStreak={data.profile.bestStreak} /></Suspense>}
        </TabsContent>

        <TabsContent value="vault" className="outline-none">
          {activeTab === 'vault' && <Suspense fallback={<TabLoading />}><LanguageQuestLegendaryVault rewards={data.profile.rewards} expanded learnerName={user?.name || 'Learning Quest Learner'} /></Suspense>}
        </TabsContent>

        <TabsContent value="albums" className="outline-none">
          {activeTab === 'albums' && <Suspense fallback={<TabLoading />}><LanguageQuestLanguageAlbums courses={data.courses} /></Suspense>}
        </TabsContent>

        <TabsContent value="achievements" className="outline-none">
          {activeTab === 'achievements' && <Suspense fallback={<TabLoading />}><LanguageQuestAchievements
            learnerName={user?.name || 'Learning Quest Learner'}
            profile={data.profile}
            courses={data.courses}
          /></Suspense>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
