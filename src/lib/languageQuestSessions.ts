import type { LanguageQuestLessonPayload, LanguageQuestProfile } from '../types/languageQuest';

export interface AnswerResult {
  correct: boolean;
  correctOptionId: string;
  correctAnswer: string;
  pointsAwarded: number;
  profile: LanguageQuestProfile;
  unlockedRewardIds: string[];
}

export interface PendingAnswer {
  requestId: string;
  challengeId: string;
  body: Record<string, unknown>;
}

type Feedback = 'correct' | 'incorrect' | null;

export interface LessonCheckpoint {
  phase: 'concept' | 'learn' | 'vocabulary' | 'spelling' | 'sentence' | 'quiz';
  previewIndex: number;
  vocabularyIndex: number;
  vocabularySelectedText: string | null;
  vocabularyFeedback: Feedback;
  sentenceIndex: number;
  sentenceInput: string;
  sentenceFeedback: Feedback;
  spellingIndex: number;
  spellingInput: string;
  spellingFeedback: Feedback;
  queue: string[];
  pending: PendingAnswer[];
  index: number;
  selectedId: string | null;
  orderedIds: string[];
  matchedPairs: [string, string][];
  dictationAnswer: string;
  answer: AnswerResult | null;
  sessionPoints: number;
  combo: number;
  missedAnswers: Record<string, string>;
}

export interface SavedLesson {
  lesson: LanguageQuestLessonPayload;
  checkpoint: LessonCheckpoint | null;
  savedAt: number;
}

const prefix = (userId: string) => 'lq:session:1:' + encodeURIComponent(userId) + ':';

export function readLesson(userId: string, id: string): SavedLesson | null {
  try {
    const saved: SavedLesson = JSON.parse(localStorage.getItem(prefix(userId) + id) || 'null');
    if (saved?.lesson?.id !== id || !Array.isArray(saved.lesson.challenges) || !saved.lesson.challenges.length) return null;
    if (saved.checkpoint) {
      const { queue, index, pending } = saved.checkpoint;
      if (!Array.isArray(pending) || !Number.isInteger(index) || index < 0 || index > queue.length ||
        !queue.length || !queue.every(key => saved.lesson.challenges.some(item => item.id === key))) return null;
    }
    return saved;
  } catch {
    return null;
  }
}

export function savedLessons(userId: string) {
  try {
    const start = prefix(userId);
    return Object.keys(localStorage).filter(key => key.startsWith(start))
      .map(key => readLesson(userId, key.slice(start.length))).filter((row): row is SavedLesson => Boolean(row))
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function saveLesson(userId: string, lesson: LanguageQuestLessonPayload, checkpoint: LessonCheckpoint | null) {
  try {
    localStorage.setItem(prefix(userId) + lesson.id, JSON.stringify({ lesson, checkpoint, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function removeLesson(userId: string, id: string) {
  localStorage.removeItem(prefix(userId) + id);
}

export function sameLesson(saved: LanguageQuestLessonPayload, fresh: LanguageQuestLessonPayload) {
  return saved.id === fresh.id && saved.course.id === fresh.course.id && saved.revision === fresh.revision &&
    saved.challenges.length === fresh.challenges.length && saved.challenges.every((item, index) => {
      const current = fresh.challenges[index];
      return current.id === item.id && current.type === item.type && current.question === item.question &&
        current.options.length === item.options.length && item.options.every(option =>
          current.options.some(next => option.id === next.id && option.text === next.text));
    });
}

export function cacheQuestShell() {
  if (!import.meta.env.PROD || !navigator.serviceWorker || !navigator.onLine) return;
  const assets = performance.getEntriesByType('resource').flatMap(entry => {
    const url = new URL(entry.name, location.href);
    return url.origin === location.origin && url.pathname.startsWith('/assets/') && /\.(js|css)$/.test(url.pathname) ? [url.pathname] : [];
  });
  void navigator.serviceWorker.ready.then(registration => {
    registration.active?.postMessage({ type: 'SAVE_QUEST_SHELL', assets: [...new Set(assets)] });
  });
}
