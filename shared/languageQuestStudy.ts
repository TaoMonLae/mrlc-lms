export const questReportReasons = ['Incorrect answer', 'Unclear question', 'Audio problem', 'Translation error', 'Other'] as const;

export interface StudyActivity {
  day: string;
  newAnswers: number;
  reviews: number;
  weak: number;
  due: number;
}

export interface StudyTask {
  title: string;
  reason: string;
  path: string;
}

export function dailyStudyPlan(activity: StudyActivity, hearts: number, next?: { title: string; path: string }, resume?: StudyTask) {
  const tasks: StudyTask[] = [];
  if (!hearts) tasks.push({ title: 'Refill your hearts', reason: 'Get ready for new questions.', path: 'heart-refill' });
  if (resume) tasks.push(resume);
  if (activity.weak) tasks.push({
    title: 'Practise weak areas', path: 'mastery?mode=weak',
    reason: `${activity.weak} ${activity.weak === 1 ? 'card needs' : 'cards need'} another look after earlier mistakes.`,
  });
  if (activity.due && activity.reviews < 3) tasks.push({
    title: 'Review due cards', path: 'mastery?mode=chain',
    reason: `Review ${Math.min(3 - activity.reviews, activity.due)} more today to keep them fresh.`,
  });
  if (!resume && next && activity.newAnswers < 5) tasks.push({
    ...next, reason: `${activity.newAnswers} of 5 new questions cleared today.`,
  });
  return tasks;
}

interface Attempt {
  attempts: number;
  wrongAttempts: number;
  completed: boolean;
  lastAttemptAt: Date;
  challenge: { type: string; lesson: { title: string } };
}

export function recommendIntervention(rows: Attempt[], joinedAt: Date, now = new Date(), showLesson = true) {
  const day = 86400000;
  const recent = rows.filter(row => now.getTime() - row.lastAttemptAt.getTime() < 14 * day);
  const stuck = recent.filter(row => !row.completed && row.wrongAttempts >= 2)
    .sort((a, b) => b.wrongAttempts - a.wrongAttempts)[0];
  if (stuck) {
    const action = ({
      DICTATION: 'Play the recording slowly and write it together.',
      MINIMAL_PAIR_LISTENING: 'Compare the two sounds aloud before retrying.',
      MATCHING: 'Model one pair, then let the learner explain the next.',
      REORDER: 'Build the sentence together one phrase at a time.',
    } as Record<string, string>)[stuck.challenge.type] ?? 'Model a similar question and ask the learner to explain their choice.';
    return { evidence: `${stuck.wrongAttempts} misses on an unfinished question ${showLesson ? 'in “' + stuck.challenge.lesson.title + '”' : 'in practice'}.`, action };
  }
  const last = rows.reduce((time, row) => Math.max(time, row.lastAttemptAt.getTime()), joinedAt.getTime());
  if (now.getTime() - last >= 7 * day) {
    return {
      evidence: 'No lesson attempts in the past week.',
      action: 'Check for access problems and agree on one short lesson to try together.',
    };
  }
  const missed = recent.filter(row => row.wrongAttempts > 0);
  if (missed.length >= 3 && missed.length * 2 >= recent.length) {
    return {
      evidence: `Mistakes on ${missed.length} of ${recent.length} recently practised questions.`,
      action: 'Review two mistakes together, then try a short Weak Areas session.',
    };
  }
  return null;
}
