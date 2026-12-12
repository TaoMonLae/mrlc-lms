import { useAuth } from '@/src/providers/AuthProvider';
import { ReportQuestion } from '@/src/components/games/LanguageQuestReports';
import { cacheQuestShell, readLesson, removeLesson, saveLesson, sameLesson, type AnswerResult, type LessonCheckpoint, type PendingAnswer } from '@/src/lib/languageQuestSessions';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import confetti from 'canvas-confetti';
import { ArrowLeft, BookA, BookOpen, ChevronRight, Flame, Headphones, Heart, Lightbulb, ListChecks, Mic, PartyPopper, PencilLine, SpellCheck2, Square, Star, Volume2, VolumeX } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { ApiError, apiGet, apiSend } from '@/src/lib/api';
import type { LanguageQuestChallenge, LanguageQuestLessonPayload, LanguageQuestLessonPreview, LanguageQuestProfile } from '@/src/types/languageQuest';
import {
  languageQuestChallengeSupportsStudyCard,
  languageQuestCourseMode,
  languageQuestCourseUsesStudyCards,
  normalizeSentenceAnswer,
  requeueMissedLanguageQuestChallenge,
} from '@/shared/languageQuest';
import { containsHanCharacters, isChineseLanguage } from '@/shared/languageQuestLanguage';
import {
  buildLanguageQuestVocabularyQuestions,
  uniqueLanguageQuestVocabularyCards,
} from '@/shared/languageQuestVocabularyPractice';
import { useLanguageQuestSupport } from '@/src/components/games/LanguageQuestSupport';
import { LanguageQuestPinyinText } from '@/src/components/games/LanguageQuestPinyinText';
import { LanguageQuestContentText } from '@/src/components/games/LanguageQuestContentText';
import { LanguageQuestQuestionText } from '@/src/components/games/LanguageQuestQuestionText';
import { LanguageQuestPhaseStepper } from '@/src/components/games/LanguageQuestPhaseStepper';
import { LanguageQuestReorderTiles } from '@/src/components/games/LanguageQuestReorderTiles';
import { LanguageQuestMatchingBoard } from '@/src/components/games/LanguageQuestMatchingBoard';
import { LanguageQuestCompanion } from '@/src/components/games/LanguageQuestCompanion';
import { LanguageQuestRewardReveal } from '@/src/components/games/LanguageQuestRewards';
import { LanguageQuestScienceConcept, LanguageQuestStimulus, type ScienceVisual } from '@/src/components/games/LanguageQuestScienceConcept';
import { languageQuestConceptStimulus } from '@/shared/languageQuestGedExam';
import { useLanguageQuestPreferences } from '@/src/components/games/LanguageQuestPreferences';
import { playLanguageQuestSuccessSound } from '@/src/lib/languageQuestAudio';
import {
  cancelLanguageQuestVoice,
  speakLanguageQuestVoice,
} from '@/src/lib/languageQuestVoice';
import {
  languageQuestSpeechInputSupported,
  languageQuestSpeechLocale,
  listenForLanguageQuestSpeech,
  type LanguageQuestSpeechSession,
} from '@/src/lib/languageQuestSpeechInput';

// A quick-access mute toggle repeated in every lesson-phase header, right
// next to the exit button, so sound can be turned off mid-lesson without a
// trip to the Profile preferences page.
function SoundToggleButton({ soundEnabled, onToggle }: { soundEnabled: boolean; onToggle: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onToggle}
      aria-label={soundEnabled ? 'Mute lesson sounds' : 'Unmute lesson sounds'}
      title={soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
      className="size-11 text-slate-600 hover:text-slate-800 dark:text-slate-300"
    >
      {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
    </Button>
  );
}

const CHALLENGE_GUIDANCE: Partial<Record<LanguageQuestChallenge['type'], { title: string; description: string }>> = {
  CLOZE: {
    title: 'Complete the blank',
    description: 'Read the whole sentence, then choose the option that makes its meaning and grammar complete.',
  },
  ODD_ONE_OUT: {
    title: 'Find the outsider',
    description: 'Compare every option and choose the one that does not belong to the same meaning group or pattern.',
  },
  REORDER: {
    title: 'Build the sentence',
    description: 'Tap the word tiles in the order they should appear. Tap a placed tile to move it back.',
  },
  MATCHING: {
    title: 'Connect the pairs',
    description: 'Choose two tiles that belong together. Continue until every word has its matching partner.',
  },
  MINIMAL_PAIR_LISTENING: {
    title: 'Listen for the difference',
    description: 'Play the audio carefully and focus on the sound that changes between the similar choices.',
  },
  DICTATION: {
    title: 'Type what you hear',
    description: 'Play the audio as often as you need, then type the complete word or sentence you heard.',
  },
  GRAMMAR_TRANSFORM: {
    title: 'Transform the sentence',
    description: 'Keep the original meaning in mind while applying the requested grammar change.',
  },
};

const MATH_CHALLENGE_GUIDANCE: Partial<Record<LanguageQuestChallenge['type'], { title: string; description: string }>> = {
  CLOZE: {
    title: 'Complete the maths statement',
    description: 'Work out the missing number, symbol, or expression, then choose the value that makes the statement true.',
  },
  ODD_ONE_OUT: {
    title: 'Find the outsider',
    description: 'Compare the values or properties of every option and choose the one that does not follow the same rule.',
  },
  REORDER: {
    title: 'Put them in order',
    description: 'Solve or compare each tile first, then tap the tiles in the requested order. Tap a placed tile to move it back.',
  },
  MATCHING: {
    title: 'Connect equivalent pairs',
    description: 'Choose two tiles with the same value or matching maths relationship. Continue until every pair is connected.',
  },
  GRAMMAR_TRANSFORM: {
    title: 'Choose the equivalent form',
    description: 'Keep the original value or relationship unchanged while applying the requested mathematical transformation.',
  },
};

const guidanceStorageKey = (type: LanguageQuestChallenge['type'], mode: 'language' | 'math' | 'science') => `lq-challenge-guidance-v2:${mode}:${type}`;

async function lessonAnswerMatches(answer: string, modelText: string): Promise<boolean> {
  const normalizedAnswer = normalizeSentenceAnswer(answer);
  if (!normalizedAnswer) return false;
  if (normalizedAnswer === normalizeSentenceAnswer(modelText)) return true;
  if (!containsHanCharacters(modelText)) return false;
  // pinyin-pro is sizeable; only load it when a learner actually checks a
  // Hanzi answer that did not already match directly.
  const { languageQuestAnswerMatches } = await import('@/shared/languageQuestPinyin');
  return languageQuestAnswerMatches(answer, modelText);
}

interface TeacherPreview {
  draft: { title: string; language: string; accentColor: string; lesson: unknown };
  exit: () => void;
}

const previewEndpoint = '/api/language-quest/manage/preview';

export default function LanguageQuestLesson({ teacherPreview }: { teacherPreview?: TeacherPreview }) {
  const { user } = useAuth();
  const route = useParams<{ lessonId: string }>();
  const lessonId = teacherPreview ? 'preview' : route.lessonId;
  if (!lessonId || !user) return null;
  return <>
    {teacherPreview && (
      <aside className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 border-b py-3 text-sm">
        <p><strong>Learner preview</strong> · XP, hearts and progress stay unchanged.</p>
        <Button variant="outline" onClick={teacherPreview.exit}>Back to editor</Button>
      </aside>
    )}
    <LessonPlayer key={user.id + ':' + lessonId} userId={user.id} lessonId={lessonId} teacherPreview={teacherPreview} />
  </>;
}

function LessonPlayer({ teacherPreview, userId, lessonId }: { teacherPreview?: TeacherPreview; userId: string; lessonId: string }) {
  const [pending, setPending] = useState<PendingAnswer[]>([]);
  const [online, setOnline] = useState(navigator.onLine);
  const [syncError, setSyncError] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [previewDraft] = useState(teacherPreview?.draft);
  const loadLesson = async (signal?: AbortSignal, replay = false) => {
    if (previewDraft) return apiSend<LanguageQuestLessonPayload>(previewEndpoint, 'POST', previewDraft, { signal });
    const cached = readLesson(userId, lessonId);
    if (cached && !navigator.onLine) return cached.lesson;
    try {
      return await apiGet<LanguageQuestLessonPayload>('/api/language-quest/lessons/' + lessonId, { signal, timeoutMs: 15000 });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof ApiError && error.status < 500) {
        if ([403, 404].includes(error.status)) removeLesson(userId, lessonId);
        throw error;
      }
      if (!cached || replay) throw error;
      setOnline(false);
      return cached.lesson;
    }
  };

  useEffect(() => {
    const reconnect = () => { setOnline(true); setSyncError(''); };
    const disconnect = () => setOnline(false);
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', disconnect);
    return () => {
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', disconnect);
    };
  }, []);
  const { explanationLanguage, lq } = useLanguageQuestSupport();
  const { soundEnabled, setSoundEnabled, reducedMotion, voiceProvider } = useLanguageQuestPreferences();
  const [lesson, setLesson] = useState<LanguageQuestLessonPayload | null>(null);
  const [quizChallenges, setQuizChallenges] = useState<LanguageQuestChallenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [matchedPairs, setMatchedPairs] = useState<[string, string][]>([]);
  const [dictationAnswer, setDictationAnswer] = useState('');
  const [answer, setAnswer] = useState<AnswerResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [missedAnswers, setMissedAnswers] = useState<Record<string, string>>({});
  const [replaying, setReplaying] = useState(false);
  const [sessionPoints, setSessionPoints] = useState(0);
  const [profile, setProfile] = useState<LanguageQuestProfile | null>(null);
  const [phase, setPhase] = useState<'concept' | 'learn' | 'vocabulary' | 'spelling' | 'sentence' | 'quiz'>('learn');
  const [hintRevealed, setHintRevealed] = useState(false);
  const [preview, setPreview] = useState<LanguageQuestLessonPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [vocabularyIndex, setVocabularyIndex] = useState(0);
  const [vocabularySelectedText, setVocabularySelectedText] = useState<string | null>(null);
  const [vocabularyFeedback, setVocabularyFeedback] = useState<'correct' | 'incorrect' | null>(null);
  const [combo, setCombo] = useState(0);
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const [sentenceInput, setSentenceInput] = useState('');
  const [sentenceFeedback, setSentenceFeedback] = useState<'correct' | 'incorrect' | null>(null);
  const [spellingIndex, setSpellingIndex] = useState(0);
  const [spellingInput, setSpellingInput] = useState('');
  const [spellingFeedback, setSpellingFeedback] = useState<'correct' | 'incorrect' | null>(null);
  const [listening, setListening] = useState(false);
  const speechSessionRef = useRef<LanguageQuestSpeechSession | null>(null);
  const [unlockedRewardId, setUnlockedRewardId] = useState<string | null>(null);
  const [rewardRevealOpen, setRewardRevealOpen] = useState(false);
  const [guidanceType, setGuidanceType] = useState<LanguageQuestChallenge['type'] | null>(null);
  const speak = (value: string, language: string) => {
    void speakLanguageQuestVoice(value, language, voiceProvider).then((result) => {
      if (result === 'unavailable') toast.info('Speech is not supported by this browser');
    });
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    loadLesson(controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) return;
        if (!previewDraft && navigator.onLine) {
          cacheQuestShell();
          void import('./LanguageQuestHome').then(cacheQuestShell).catch(() => {});
        }
        const saved = previewDraft ? null : readLesson(userId, lessonId);
        const valid = saved && sameLesson(saved.lesson, payload);
        const checkpoint = valid ? saved.checkpoint : null;
        if (saved?.checkpoint && !valid) toast.info('This lesson changed. Starting the updated version. Previous unsent answers cannot be graded.');
        if (checkpoint) {
          const order = new Map(saved!.lesson.challenges.flatMap(item => item.options.map((option, i) => [option.id, i] as const)));
          payload.challenges = payload.challenges.map(item => ({
            ...item, options: [...item.options].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)),
          }));
        }
        setLesson(payload);
        setQuizChallenges(payload.challenges);
        setProfile(payload.profile);
        setPreview({
          id: payload.id,
          title: payload.title,
          description: payload.description,
          course: payload.course,
          cards: payload.cards,
        });
        setPreviewLoading(false);
        if (checkpoint) {
          setResumed(true);
          const questions = new Map(payload.challenges.map(item => [item.id, item]));
          setQuizChallenges(checkpoint.queue.map(id => questions.get(id)!));
          setPhase(checkpoint.phase);
          setPreviewIndex(checkpoint.previewIndex);
          setVocabularyIndex(checkpoint.vocabularyIndex);
          setVocabularySelectedText(checkpoint.vocabularySelectedText);
          setVocabularyFeedback(checkpoint.vocabularyFeedback);
          setSentenceIndex(checkpoint.sentenceIndex);
          setSentenceInput(checkpoint.sentenceInput);
          setSentenceFeedback(checkpoint.sentenceFeedback);
          setSpellingIndex(checkpoint.spellingIndex);
          setSpellingInput(checkpoint.spellingInput);
          setSpellingFeedback(checkpoint.spellingFeedback);
          setPending(checkpoint.pending);
          setIndex(checkpoint.index);
          setSelectedId(checkpoint.selectedId);
          setOrderedIds(checkpoint.orderedIds);
          setMatchedPairs(checkpoint.matchedPairs);
          setDictationAnswer(checkpoint.dictationAnswer);
          setAnswer(checkpoint.answer);
          setSessionPoints(checkpoint.sessionPoints);
          setCombo(checkpoint.combo);
          setMissedAnswers(checkpoint.missedAnswers);
          return;
        }
        if (payload.conceptIntro) setPhase('concept');
        else if (!languageQuestCourseUsesStudyCards(payload.course.language)) setPhase('quiz');
      })
      .catch((error: any) => {
        if (error?.name !== 'AbortError') {
          setPreview(null);
          setPreviewLoading(false);
          setLoadError(error?.message || 'Could not load the lesson');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
      cancelLanguageQuestVoice();
      speechSessionRef.current?.stop();
    };
  }, [lessonId, userId, retry, previewDraft]);

  // Nothing to teach (or the preview failed to load) — go straight to the quiz.
  useEffect(() => {
    if (phase === 'learn' && !previewLoading && (!preview || preview.cards.length === 0)) {
      setPhase('quiz');
    }
  }, [phase, previewLoading, preview]);

  const challenge = quizChallenges[index];
  const progressPercent = quizChallenges.length
    ? Math.round((Math.min(index, quizChallenges.length) / quizChallenges.length) * 100)
    : 0;
  const syncing = Boolean(online && pending.length && !syncError);
  const endOfQueue = Boolean(lesson && quizChallenges.length && index >= quizChallenges.length);
  const finished = endOfQueue && !pending.length;
  const checkpoint = useMemo<LessonCheckpoint>(() => ({
    phase, previewIndex, vocabularyIndex, vocabularySelectedText, vocabularyFeedback,
    sentenceIndex, sentenceInput, sentenceFeedback, spellingIndex, spellingInput, spellingFeedback,
    pending, index, selectedId, orderedIds, matchedPairs, dictationAnswer, answer, sessionPoints,
    combo, missedAnswers, queue: quizChallenges.map(item => item.id),
  }), [phase, previewIndex, vocabularyIndex, vocabularySelectedText, vocabularyFeedback,
    sentenceIndex, sentenceInput, sentenceFeedback, spellingIndex, spellingInput, spellingFeedback,
    pending, index, selectedId, orderedIds, matchedPairs, dictationAnswer, answer, sessionPoints,
    combo, missedAnswers, quizChallenges]);

  useEffect(() => {
    if (!lesson || previewDraft || loading || !profile) return;
    setStorageFailed(!saveLesson(userId, { ...lesson, profile }, finished ? null : checkpoint));
  }, [lesson, previewDraft, loading, profile, finished, checkpoint, userId]);

  useEffect(() => {
    if (!syncing || !lesson || previewDraft || loading) return;
    const item = pending[0];
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      setSyncError('Checking this answer took too long. Please retry.');
    }, 20000);
    apiSend<AnswerResult>('/api/language-quest/challenges/' + item.challengeId + '/answer', 'POST', {
      ...item.body, requestId: item.requestId, revision: lesson.revision,
    }, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setProfile(result.profile);
      setSessionPoints(points => points + result.pointsAwarded);
      if (!result.correct) {
        const missed = lesson.challenges.find(question => question.id === item.challengeId);
        if (missed) setQuizChallenges(queue => [...queue, missed]);
        setMissedAnswers(previous => ({ ...previous, [item.challengeId]: result.correctAnswer }));
        setCombo(0);
      }
      setPending(queue => queue.slice(1));
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.data?.profile) setProfile(error.data.profile);
      setSyncError(error?.message || 'Reconnect to check your saved answers.');
    });
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [syncing, pending, lesson, previewDraft, loading]);

  const cards = preview?.cards ?? [];
  const card = cards[previewIndex];
  const practiceCards = useMemo(
    () => uniqueLanguageQuestVocabularyCards(cards),
    [cards],
  );
  const sentenceCards = useMemo(
    () => practiceCards.filter((candidate) => candidate.text.trim().split(/\s+/).length >= 2),
    [practiceCards],
  );
  const spellingCards = practiceCards;
  const vocabularyQuestions = useMemo(
    () => buildLanguageQuestVocabularyQuestions(
      practiceCards,
      lesson?.challenges
        .filter((candidate) => languageQuestChallengeSupportsStudyCard(candidate.type))
        .flatMap((candidate) => candidate.options) ?? [],
    ),
    [lesson, practiceCards],
  );
  const vocabularyQuestion = vocabularyQuestions[vocabularyIndex];
  const sentenceCard = sentenceCards[sentenceIndex];
  const spellingCard = spellingCards[spellingIndex];
  const usesStudyCards = Boolean(lesson && languageQuestCourseUsesStudyCards(lesson.course.language));
  const courseMode = lesson ? languageQuestCourseMode(lesson.course.language) : 'language';
  const isMathematics = courseMode === 'mathematics';
  const isEvidenceCourse = courseMode === 'science' || courseMode === 'social-studies' || courseMode === 'rla';
  // Science and Social Studies questions refer to the lesson's table, graph,
  // or timeline. As on the GED, that source stays on screen while answering.
  const questionStimulus = useMemo(
    () => (courseMode === 'science' || courseMode === 'social-studies')
      ? languageQuestConceptStimulus(lesson?.conceptIntro) as ScienceVisual | null
      : null,
    [courseMode, lesson?.conceptIntro],
  );
  const isSubjectCourse = courseMode !== 'language';
  const guidanceMode = isMathematics ? 'math' : isEvidenceCourse ? 'science' : 'language';
  const challengeGuidance = isMathematics ? MATH_CHALLENGE_GUIDANCE : CHALLENGE_GUIDANCE;
  // Practising an already-completed challenge is how hearts get refilled, so
  // only gate challenges the learner hasn't cleared yet (matches the server
  // check in the answer endpoint).
  const outOfHearts = Boolean(challenge && !challenge.completed && (profile?.hearts ?? 1) <= 0);

  useEffect(() => {
    if (phase !== 'quiz' || !challenge || !challengeGuidance[challenge.type]) {
      setGuidanceType(null);
      return;
    }
    try {
      setGuidanceType(window.localStorage.getItem(guidanceStorageKey(challenge.type, guidanceMode)) ? null : challenge.type);
    } catch {
      setGuidanceType(challenge.type);
    }
  }, [challenge?.type, challengeGuidance, guidanceMode, phase]);

  // A revealed hint only makes sense for the challenge it belongs to.
  useEffect(() => {
    setHintRevealed(false);
  }, [challenge?.id]);

  const dismissGuidance = () => {
    if (!guidanceType) return;
    try {
      window.localStorage.setItem(guidanceStorageKey(guidanceType, guidanceMode), 'seen');
    } catch {
      // Dismiss for this session even when browser storage is unavailable.
    }
    setGuidanceType(null);
  };

  const optionLetters = useMemo(() => ['A', 'B', 'C', 'D', 'E', 'F'], []);
  const speechSupported = useMemo(() => languageQuestSpeechInputSupported(), []);
  const celebrate = (options: Parameters<typeof confetti>[0]) => {
    if (!reducedMotion) void confetti(options);
  };

  const startPractice = () => {
    celebrate({ particleCount: 60, spread: 65, origin: { y: 0.7 }, colors: [lesson?.course.accentColor || '#7c3aed', '#ffffff'] });
    setPhase(vocabularyQuestions.length ? 'vocabulary' : spellingCards.length ? 'spelling' : sentenceCards.length ? 'sentence' : 'quiz');
    if (vocabularyQuestions.length) return;
    const firstSpellingCard = spellingCards[0];
    if (firstSpellingCard && lesson) {
      speak(firstSpellingCard.audioText || firstSpellingCard.text, lesson.course.language);
    }
  };

  // Leaving the concept intro falls into whichever flow this course normally
  // uses next -- straight to the quiz for courses with no study cards (like
  // Mathematics), or the usual flashcard "Learn" step otherwise.
  const startFromConcept = () => {
    setPhase(usesStudyCards ? 'learn' : 'quiz');
  };

  const continueAfterVocabulary = () => {
    setPhase(spellingCards.length ? 'spelling' : sentenceCards.length ? 'sentence' : 'quiz');
    const firstSpellingCard = spellingCards[0];
    if (firstSpellingCard && lesson) {
      speak(firstSpellingCard.audioText || firstSpellingCard.text, lesson.course.language);
    }
  };

  const checkVocabulary = () => {
    if (!vocabularyQuestion || !vocabularySelectedText || vocabularyFeedback) return;
    const correct = vocabularySelectedText === vocabularyQuestion.correctText;
    setVocabularyFeedback(correct ? 'correct' : 'incorrect');
    if (correct) {
      if (soundEnabled) playLanguageQuestSuccessSound();
      celebrate({
        particleCount: 24,
        spread: 42,
        origin: { y: 0.72 },
        scalar: 0.68,
        colors: [lesson?.course.accentColor || '#7c3aed', '#22c55e'],
      });
    }
  };

  const continueVocabulary = () => {
    if (!vocabularyFeedback) return;
    if (vocabularyFeedback === 'incorrect') {
      setVocabularySelectedText(null);
      setVocabularyFeedback(null);
      return;
    }
    if (vocabularyIndex + 1 < vocabularyQuestions.length) {
      setVocabularyIndex((current) => current + 1);
      setVocabularySelectedText(null);
      setVocabularyFeedback(null);
      return;
    }
    continueAfterVocabulary();
  };

  const continueAfterSpelling = () => {
    setPhase(sentenceCards.length ? 'sentence' : 'quiz');
  };

  // Optional spoken-answer input: the recognized transcript just gets typed
  // into the same spelling input, so it's graded by the exact same
  // pinyin/Hanzi-aware matching -- no separate speech-scoring path to keep
  // in sync with checkSpelling(). Originally Chinese-only; now offered for
  // every course language (languageQuestSpeechLocale() covers all of them).
  const toggleSpellingListening = () => {
    if (listening) {
      speechSessionRef.current?.stop();
      return;
    }
    if (!lesson) return;
    const session = listenForLanguageQuestSpeech(languageQuestSpeechLocale(lesson.course.language), {
      onResult: (transcript) => {
        if (transcript.trim()) {
          setSpellingInput(transcript.trim());
          setSpellingFeedback(null);
        }
      },
      onEnd: () => setListening(false),
      onError: (message) => {
        toast.error(message);
        setListening(false);
      },
    });
    if (!session) {
      toast.info('Voice input is not supported by this browser');
      return;
    }
    speechSessionRef.current = session;
    setListening(true);
  };

  // Same pattern as toggleSpellingListening(), for the sentence-building
  // input instead.
  const toggleSentenceListening = () => {
    if (listening) {
      speechSessionRef.current?.stop();
      return;
    }
    if (!lesson) return;
    const session = listenForLanguageQuestSpeech(languageQuestSpeechLocale(lesson.course.language), {
      onResult: (transcript) => {
        if (transcript.trim()) {
          setSentenceInput(transcript.trim());
          setSentenceFeedback(null);
        }
      },
      onEnd: () => setListening(false),
      onError: (message) => {
        toast.error(message);
        setListening(false);
      },
    });
    if (!session) {
      toast.info('Voice input is not supported by this browser');
      return;
    }
    speechSessionRef.current = session;
    setListening(true);
  };

  const checkSpelling = async () => {
    if (!spellingCard || !spellingInput.trim()) return;
    const correct = await lessonAnswerMatches(spellingInput, spellingCard.text);
    setSpellingFeedback(correct ? 'correct' : 'incorrect');
    if (correct) {
      if (soundEnabled) playLanguageQuestSuccessSound();
      celebrate({ particleCount: 30, spread: 48, origin: { y: 0.72 }, scalar: 0.72, colors: [lesson?.course.accentColor || '#7c3aed', '#f59e0b'] });
    }
  };

  const continueSpelling = () => {
    if (spellingFeedback !== 'correct') return;
    if (spellingIndex + 1 < spellingCards.length) {
      const nextIndex = spellingIndex + 1;
      setSpellingIndex(nextIndex);
      setSpellingInput('');
      setSpellingFeedback(null);
      const nextCard = spellingCards[nextIndex];
      if (nextCard && lesson) speak(nextCard.audioText || nextCard.text, lesson.course.language);
      return;
    }
    continueAfterSpelling();
  };

  const checkSentence = async () => {
    if (!sentenceCard || !sentenceInput.trim()) return;
    const correct = await lessonAnswerMatches(sentenceInput, sentenceCard.text);
    setSentenceFeedback(correct ? 'correct' : 'incorrect');
    if (correct) {
      if (soundEnabled) playLanguageQuestSuccessSound();
      celebrate({ particleCount: 28, spread: 45, origin: { y: 0.72 }, scalar: 0.7, colors: [lesson?.course.accentColor || '#7c3aed'] });
    }
  };

  const continueSentence = () => {
    if (sentenceFeedback !== 'correct') return;
    if (sentenceIndex + 1 < sentenceCards.length) {
      setSentenceIndex((current) => current + 1);
      setSentenceInput('');
      setSentenceFeedback(null);
      return;
    }
    setPhase('quiz');
  };

  const isReorder = challenge?.type === 'REORDER';
  const isMatching = challenge?.type === 'MATCHING';
  const isDictation = challenge?.type === 'DICTATION';
  const isListening = challenge?.type === 'MINIMAL_PAIR_LISTENING';
  const answerLocked = Boolean(answer) || checking;
  const canCheck = isReorder
    ? orderedIds.length === (challenge?.options.length ?? -1)
    : isMatching
      ? matchedPairs.length * 2 === (challenge?.options.length ?? -1)
      : isDictation
        ? dictationAnswer.trim().length > 0
        : Boolean(selectedId);

  const checkAnswer = async () => {
    if (!challenge || !canCheck || checking || answer || syncing || syncError) return;
    setChecking(true);
    try {
      const body = isReorder
        ? { orderedOptionIds: orderedIds }
        : isMatching
          ? { matchedPairs }
          : isDictation
            ? { typedAnswer: dictationAnswer }
            : { optionId: selectedId };
      const requestId = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(18)), byte => byte.toString(16).padStart(2, '0')).join('');
      const next: LessonCheckpoint = {
        ...checkpoint, pending: [...pending, { requestId, challengeId: challenge.id, body }],
        index: index + 1, selectedId: null, orderedIds: [], matchedPairs: [], dictationAnswer: '',
      };
      const persisted = !previewDraft && lesson && profile && saveLesson(userId, { ...lesson, profile }, next);
      const deferAnswer = () => {
        if (!persisted) {
          setStorageFailed(true);
          toast.error('Free up storage or reconnect to check this answer.');
          return;
        }
        setPending(next.pending);
        setIndex(next.index);
        setSelectedId(null);
        setOrderedIds([]);
        setMatchedPairs([]);
        setDictationAnswer('');
      };
      if (!online && !previewDraft) {
        deferAnswer();
        return;
      }
      let result: AnswerResult;
      try {
        result = previewDraft
          ? await apiSend<AnswerResult>(previewEndpoint, 'POST', { ...previewDraft, challengeId: challenge.id, answer: body })
          : await apiSend<AnswerResult>('/api/language-quest/challenges/' + challenge.id + '/answer', 'POST', {
              ...body, requestId, revision: lesson?.revision,
            });
      } catch (error) {
        if (previewDraft || !(error instanceof TypeError)) {
          if (persisted && lesson && profile) saveLesson(userId, { ...lesson, profile }, checkpoint);
          throw error;
        }
        setOnline(false);
        deferAnswer();
        return;
      }
      setAnswer(result);
      setProfile(result.profile);
      if (result.correct) {
        if (soundEnabled) playLanguageQuestSuccessSound();
        setSessionPoints((current) => current + result.pointsAwarded);
        setCombo((current) => current + 1);
        celebrate({ particleCount: 40, spread: 55, origin: { y: 0.65 }, scalar: 0.8, colors: [lesson?.course.accentColor || '#7c3aed'] });
        const newestRewardId = result.unlockedRewardIds.at(-1);
        if (newestRewardId) {
          setUnlockedRewardId(newestRewardId);
          setRewardRevealOpen(true);
          celebrate({
            particleCount: 150,
            spread: 95,
            origin: { y: 0.58 },
            colors: ['#fbbf24', '#a855f7', '#22d3ee', '#f472b6'],
          });
        }
      } else {
        setCombo(0);
      }
    } catch (error: any) {
      if (error instanceof ApiError && error.code === 'OUT_OF_HEARTS') {
        if (error.data?.profile) setProfile(error.data.profile);
        toast.error(error.message);
      } else {
        toast.error(error?.message || 'Could not check that answer');
      }
    } finally {
      setChecking(false);
    }
  };

  const continueLesson = () => {
    if (!answer) return;
    cancelLanguageQuestVoice();
    setHintRevealed(false);
    if (!answer.correct) {
      setMissedAnswers(current => ({ ...current, [challenge.id]: answer.correctAnswer }));
      setQuizChallenges((current) => requeueMissedLanguageQuestChallenge(current, index));
    }
    setIndex((current) => current + 1);
    setSelectedId(null);
    setOrderedIds([]);
    setMatchedPairs([]);
    setDictationAnswer('');
    setAnswer(null);
  };

  // Re-fetch the lesson before replaying it: the local `lesson.challenges[].completed`
  // flags and `profile.hearts` were only ever set on the initial page load and never
  // updated as challenges were answered in this session, so without a refetch they'd
  // stay stale (e.g. still reporting `completed: false` for challenges just cleared).
  // That stale state feeds `outOfHearts` below and can misjudge whether a replay
  // should be allowed, diverging from the server's authoritative state.
  const practiseAgain = async () => {
    if (!lessonId || replaying) return;
    setReplaying(true);
    try {
      const payload = await loadLesson(undefined, true);
      setResumed(false);
      setPreview(payload);
      setPhase(payload.conceptIntro ? 'concept' : languageQuestCourseUsesStudyCards(payload.course.language) && payload.cards.length ? 'learn' : 'quiz');
      setLesson(payload);
      setQuizChallenges(payload.challenges);
      setProfile(payload.profile);
    } catch (error: any) {
      toast.error(error?.message || 'Could not refresh the lesson');
      return;
    } finally {
      setReplaying(false);
    }
    setPreviewIndex(0);
    setVocabularyIndex(0);
    setVocabularySelectedText(null);
    setVocabularyFeedback(null);
    setSpellingIndex(0);
    setSpellingInput('');
    setSpellingFeedback(null);
    setSentenceIndex(0);
    setSentenceInput('');
    setSentenceFeedback(null);
    setIndex(0);
    setSessionPoints(0);
    setMissedAnswers({});
    setSelectedId(null);
    setOrderedIds([]);
    setMatchedPairs([]);
    setDictationAnswer('');
    setAnswer(null);
    setCombo(0);
    setUnlockedRewardId(null);
    setRewardRevealOpen(false);
  };

  // Celebrate finishing the lesson with a bigger burst.
  useEffect(() => {
    if (!finished) return;
    celebrate({ particleCount: 140, spread: 90, origin: { y: 0.6 }, colors: [lesson?.course.accentColor || '#7c3aed', '#f59e0b', '#10b981'] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  // Keyboard shortcuts: arrows/space to browse flashcards in learn mode,
  // number or letter keys to pick an answer and Enter to confirm/continue
  // in quiz mode. Keeps the pace up for learners who'd rather not reach for
  // the mouse every time.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (target?.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="menu"]')) return;
      if (target?.closest('button, a, summary, [role="button"]') && ['Enter', ' '].includes(event.key)) return;
      if (loading || !lesson || checking || rewardRevealOpen || syncing || syncError) return;

      if (phase === 'concept') {
        if (event.key === 'Enter' || event.key === 'ArrowRight') {
          event.preventDefault();
          startFromConcept();
        }
        return;
      }

      if (phase === 'learn') {
        if (event.key === 'ArrowRight' || event.key === 'Enter') {
          event.preventDefault();
          if (previewIndex + 1 < cards.length) setPreviewIndex((current) => current + 1);
          else if (cards.length) startPractice();
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          setPreviewIndex((current) => Math.max(0, current - 1));
        } else if (event.key === ' ' && card) {
          event.preventDefault();
          speak(card.audioText || card.text, lesson.course.language);
        }
        return;
      }

      if (phase === 'vocabulary' && vocabularyQuestion) {
        const letterIndex = optionLetters.indexOf(event.key.toUpperCase());
        const numberIndex = Number(event.key) - 1;
        const optionIndex = letterIndex >= 0 ? letterIndex : numberIndex;
        if (!vocabularyFeedback && optionIndex >= 0 && optionIndex < vocabularyQuestion.options.length) {
          event.preventDefault();
          setVocabularySelectedText(vocabularyQuestion.options[optionIndex].text);
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          if (vocabularyFeedback) continueVocabulary();
          else if (vocabularySelectedText) checkVocabulary();
        }
        return;
      }

      if (phase === 'sentence' && event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        if (sentenceFeedback === 'correct') continueSentence();
        else checkSentence();
        return;
      }

      if (phase === 'spelling' && event.key === ' ' && spellingCard) {
        event.preventDefault();
        speak(spellingCard.audioText || spellingCard.text, lesson.course.language);
        return;
      }

      if (phase === 'quiz' && challenge && !finished && (!outOfHearts || answer)) {
        // REORDER/MATCHING/DICTATION have no single "option N" to jump to
        // with a letter/number key -- they're answered by tapping tiles or
        // typing below -- but Enter to check/continue still makes sense once
        // an answer is complete.
        if (challenge.type !== 'REORDER' && challenge.type !== 'MATCHING' && challenge.type !== 'DICTATION') {
          const letterIndex = optionLetters.indexOf(event.key.toUpperCase());
          const numberIndex = Number(event.key) - 1;
          const optionIndex = letterIndex >= 0 ? letterIndex : numberIndex;
          if (!answer && optionIndex >= 0 && optionIndex < challenge.options.length) {
            event.preventDefault();
            setSelectedId(challenge.options[optionIndex].id);
            return;
          }
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          if (answer) continueLesson();
          else if (canCheck && !checking) checkAnswer();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, online, syncing, syncError, checkpoint, loading, lesson, rewardRevealOpen, previewIndex, cards.length, card, vocabularyQuestion, vocabularyFeedback, vocabularySelectedText, challenge, answer, selectedId, orderedIds, matchedPairs, dictationAnswer, canCheck, finished, outOfHearts, optionLetters, checking, sentenceFeedback, sentenceInput, sentenceCard, sentenceCards.length, sentenceIndex, spellingCard]);

  if (loading) {
    return <div className="grid min-h-[520px] place-items-center"><div className="h-11 w-11 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" /></div>;
  }

  if (!lesson) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-surface-raised dark:bg-surface-indigo">
        <p className="font-semibold text-slate-900 dark:text-white">{loadError || 'This lesson is unavailable.'}</p>
        <Button className="mt-4 mr-2" onClick={() => setRetry(n => n + 1)}>Try again</Button>
        {!teacherPreview && <Button className="mt-4" variant="outline" render={<Link to="/games/language-quest" />} nativeButton={false}>Back to Learning Quest</Button>}
      </div>
    );
  }

  const exitButton = teacherPreview
    ? <Button variant="ghost" size="icon" aria-label="Exit preview" onClick={teacherPreview.exit}><ArrowLeft /></Button>
    : <Button variant="ghost" size="icon" aria-label="Exit lesson" render={<Link to={online ? '/games/language-quest/courses/' + lesson.course.id : '/games/language-quest'} />} nativeButton={false}><ArrowLeft /></Button>;
  const saveStatus = teacherPreview ? null : (
    <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm font-medium text-slate-600 dark:text-slate-300">
      <span role="status">{storageFailed ? 'Device storage unavailable. Reconnect to keep progress.' : online ?
        (resumed ? 'Resumed on this device' : 'Saved on this device') :
        'Offline · ' + pending.length + ' waiting to sync. Audio may need internet.'}</span>
      {!online && <Button variant="outline" onClick={() => { setOnline(true); setSyncError(''); }}>Reconnect</Button>}
    </div>
  );

  if (syncing || syncError || (endOfQueue && pending.length)) {
    return <section className="mx-auto max-w-xl space-y-4 py-12 text-center">
      <h1 className="text-2xl font-black">{syncing ? 'Checking saved answers' : 'Answers saved on this device'}</h1>
      <p role="status">{pending.length} waiting to sync. Missed questions will return for practice.</p>
      {syncError && <p role="alert">{syncError}</p>}
      {!syncing && <Button onClick={() => { setOnline(true); setSyncError(''); }}>Retry sync</Button>}
      {profile?.hearts === 0 && <Link className="block underline" to={'/games/language-quest/heart-refill?resume=' + lesson.id}>Refill hearts</Link>}
      <Link className="block underline" to="/games/language-quest">Back to Learning Quest</Link>
    </section>;
  }

  if (phase === 'concept') {
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-3xl flex-col pb-6">
        {saveStatus}
        <header className="flex items-center gap-3 py-2 sm:gap-5">
          {exitButton}
          <SoundToggleButton soundEnabled={soundEnabled} onToggle={() => setSoundEnabled(!soundEnabled)} />
          <div className="flex-1" />
          <Button variant="ghost" size="sm" className="text-slate-400 hover:text-slate-600" onClick={startFromConcept}>Skip to practice</Button>
        </header>
        <main className="flex flex-1 flex-col justify-center py-8">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-sky-600 dark:text-sky-300">
            <BookOpen className="h-4 w-4" /> Before you practice
          </p>
          <h1 className="mt-4 text-2xl font-black leading-tight text-slate-900 dark:text-white sm:text-3xl">{lesson.title}</h1>
          <div className="mt-6 space-y-4 rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-violet-50 p-6 shadow-lg shadow-sky-950/5 dark:border-sky-500/20 dark:from-sky-950/30 dark:via-slate-900 dark:to-violet-950/20 sm:p-7">
            <LanguageQuestScienceConcept source={lesson.conceptIntro || ''} />
          </div>
          <Button className="mt-8 w-full sm:w-auto" onClick={startFromConcept}>Start practice</Button>
        </main>
      </div>
    );
  }

  if (phase === 'learn') {
    const learnProgress = cards.length ? Math.round((previewIndex / cards.length) * 100) : 0;
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-3xl flex-col pb-6">
        {saveStatus}
        <header className="flex items-center gap-3 py-2 sm:gap-5">
          {exitButton}
          <SoundToggleButton soundEnabled={soundEnabled} onToggle={() => setSoundEnabled(!soundEnabled)} />
          <Progress value={learnProgress} className="flex-1 [&_[data-slot=progress-track]]:h-3 [&_[data-slot=progress-indicator]]:bg-sky-500" />
          <Button variant="ghost" size="sm" className="text-slate-400 hover:text-slate-600" onClick={startPractice}>Skip learning</Button>
        </header>
        <LanguageQuestPhaseStepper phase="learn" hasVocabulary={vocabularyQuestions.length > 0} hasSpelling={spellingCards.length > 0} hasSentence={sentenceCards.length > 0} accentColor={lesson.course.accentColor} />

        <main className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          {previewLoading || !card ? (
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-sky-200 border-t-sky-500" />
          ) : (
            <>
              <p className="rounded-full border border-sky-200/80 bg-sky-50/80 px-4 py-1.5 text-xs font-black uppercase tracking-[0.2em] text-sky-700 shadow-sm dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300">
                Learn • {previewIndex + 1} of {cards.length}
              </p>
              <button
                type="button"
                onClick={() => speak(card.audioText || card.text, lesson.course.language)}
                style={{
                  borderColor: `${lesson.course.accentColor}70`,
                  boxShadow: `0 24px 70px -42px ${lesson.course.accentColor}`,
                }}
                className="group relative isolate mt-6 flex w-full max-w-md flex-col items-center gap-4 overflow-hidden rounded-[2rem] border-2 bg-gradient-to-br from-white via-sky-50/70 to-violet-100/70 px-8 pb-10 pt-16 text-center shadow-xl transition duration-300 hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-400/35 dark:from-slate-900 dark:via-slate-900 dark:to-violet-950/70 sm:px-12 sm:pb-12 sm:pt-16"
              >
                <span className="pointer-events-none absolute -right-12 -top-10 h-36 w-36 rounded-full bg-sky-300/25 blur-2xl dark:bg-sky-500/10" />
                <span className="pointer-events-none absolute -bottom-14 -left-10 h-36 w-36 rounded-full bg-fuchsia-300/25 blur-2xl dark:bg-fuchsia-500/10" />
                <img
                  src="/icons/LanguageQuests_Graphics/Owl School 14.svg"
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-6 -right-5 h-28 w-28 object-contain opacity-15 transition duration-300 group-hover:-translate-y-1 group-hover:rotate-3 group-hover:scale-105 dark:opacity-10"
                />
                <span className="absolute left-5 top-5 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white/80 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-sky-700 shadow-sm backdrop-blur dark:border-sky-500/25 dark:bg-slate-950/55 dark:text-sky-300">
                  <Headphones className="h-3.5 w-3.5" /> Listen card
                </span>
                {card.emoji && <span className="relative text-6xl drop-shadow-md" aria-hidden="true">{card.emoji}</span>}
                <span className="relative text-xl font-black text-slate-950 dark:text-white sm:text-2xl">
                  <LanguageQuestPinyinText text={card.text} pinyin={card.pinyin} size="lg" />
                </span>
                <span
                  className="relative flex items-center gap-2 rounded-full px-4 py-2 text-xs font-black text-white shadow-lg transition group-hover:scale-105"
                  style={{ backgroundColor: lesson.course.accentColor }}
                >
                  <Volume2 className="h-4 w-4" /> Tap to listen
                </span>
              </button>
              <aside className="mt-6 w-full max-w-xl overflow-hidden rounded-3xl border border-sky-200/80 bg-gradient-to-br from-sky-100/90 via-white/90 to-violet-100/80 p-2 text-left shadow-lg shadow-sky-900/5 dark:border-sky-500/25 dark:from-sky-950/35 dark:via-slate-900/85 dark:to-violet-950/35">
                <div className="flex items-center gap-3 px-3 py-2">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 to-violet-600 text-white shadow-lg shadow-sky-500/20">
                    <Lightbulb className="h-5 w-5" />
                  </span>
                  <div>
                    <p lang={explanationLanguage} className="text-xs font-black uppercase tracking-[0.16em] text-sky-800 dark:text-sky-200">{lq('whenToUse')}</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">Meaning, context, and a useful example</p>
                  </div>
                </div>
                <div className="rounded-2xl border border-white/80 bg-white/80 px-5 py-4 shadow-sm dark:border-white/5 dark:bg-slate-950/45">
                  <p className="text-sm font-semibold leading-7 text-slate-700 dark:text-slate-200">{card.prompt}</p>
                </div>
                {explanationLanguage === 'my' && (
                  <p lang="my" className="mx-2 mt-2 rounded-xl border border-violet-200/70 bg-violet-50/80 px-4 py-3 text-sm leading-7 text-slate-700 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-slate-200">{lq('burmesePromptFallback')}</p>
                )}
                {explanationLanguage === 'mnw' && (
                  <p lang="mnw" className="mx-2 mt-2 rounded-xl border border-violet-200/70 bg-violet-50/80 px-4 py-3 text-sm leading-7 text-slate-700 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-slate-200">{lq('monPromptFallback')}</p>
                )}
                <p lang={explanationLanguage} className="flex items-center gap-2 px-3 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <Volume2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" /> {lq('listenSay')}
                </p>
              </aside>
            </>
          )}
        </main>

        <footer className="-mx-4 mt-auto border-t border-slate-200 px-4 py-4 sm:-mx-6 sm:px-6 dark:border-surface-raised">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
            <Button variant="outline" onClick={() => setPreviewIndex((current) => Math.max(0, current - 1))} disabled={previewIndex === 0}>
              Back
            </Button>
            {previewIndex + 1 < cards.length ? (
              <button type="button" className="lq-btn-primary" onClick={() => setPreviewIndex((current) => current + 1)} disabled={!card}>
                Next
              </button>
            ) : (
              <button type="button" className="lq-btn-primary" onClick={startPractice} disabled={!card}>
                Start practice
              </button>
            )}
          </div>
        </footer>
      </div>
    );
  }

  if (phase === 'vocabulary' && vocabularyQuestion) {
    const vocabularyProgress = Math.round((vocabularyIndex / vocabularyQuestions.length) * 100);
    const questionsThisRound = vocabularyQuestions.filter(
      (candidate) => candidate.round === vocabularyQuestion.round,
    );
    const roundPosition = questionsThisRound.findIndex(
      (candidate) => candidate.id === vocabularyQuestion.id,
    ) + 1;

    return (
      <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-3xl flex-col pb-6">
        {saveStatus}
        <header className="flex items-center gap-3 py-2 sm:gap-5">
          {exitButton}
          <SoundToggleButton soundEnabled={soundEnabled} onToggle={() => setSoundEnabled(!soundEnabled)} />
          <Progress value={vocabularyProgress} className="flex-1 [&_[data-slot=progress-track]]:h-3 [&_[data-slot=progress-indicator]]:bg-violet-600" />
          <span className="text-xs font-bold text-slate-500">
            {roundPosition}/{questionsThisRound.length}
          </span>
        </header>
        <LanguageQuestPhaseStepper phase="vocabulary" hasVocabulary={vocabularyQuestions.length > 0} hasSpelling={spellingCards.length > 0} hasSentence={sentenceCards.length > 0} accentColor={lesson.course.accentColor} />

        <main className="flex flex-1 flex-col justify-center py-8">
          <div className="flex flex-wrap items-center gap-2">
            <span lang={explanationLanguage} className="inline-flex items-center gap-2 rounded-full bg-violet-100 px-3 py-1.5 text-xs font-black uppercase tracking-wider text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
              <ListChecks className="h-4 w-4" /> {lq('vocabularyTitle')}
            </span>
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-slate-500 dark:border-surface-raised dark:bg-surface-indigo dark:text-slate-300">
              Round {vocabularyQuestion.round + 1} of {vocabularyQuestion.totalRounds}
            </span>
          </div>
          <h1 lang={explanationLanguage} className="mt-4 text-2xl font-black leading-tight text-slate-900 dark:text-white sm:text-3xl">
            {lq('vocabularyHeading')}
          </h1>
          <p lang={explanationLanguage} className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 dark:text-slate-300">
            {lq('vocabularyInstruction')}
          </p>

          <section className="mt-6 rounded-3xl border border-violet-200/80 bg-gradient-to-br from-violet-50 via-white to-sky-50 p-5 shadow-lg shadow-violet-950/5 dark:border-violet-500/20 dark:from-violet-950/35 dark:via-slate-900 dark:to-sky-950/30 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">Meaning clue</p>
                <h2 className="mt-2 max-w-2xl text-lg font-black leading-7 text-slate-900 dark:text-white sm:text-xl">
                  {vocabularyQuestion.card.practicePrompt}
                </h2>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0 rounded-full"
                onClick={() => speak(vocabularyQuestion.card.practicePrompt, lesson.course.language)}
                aria-label="Read vocabulary clue aloud"
              >
                <Volume2 className="h-4 w-4" />
              </Button>
            </div>
          </section>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {vocabularyQuestion.options.map((option, optionIndex) => {
              const selected = vocabularySelectedText === option.text;
              const isCorrect = Boolean(vocabularyFeedback && option.text === vocabularyQuestion.correctText);
              const isWrongSelection = vocabularyFeedback === 'incorrect' && selected;
              return (
                <div key={`${vocabularyQuestion.id}:${option.text}`} className="relative">
                  <button
                    type="button"
                    disabled={Boolean(vocabularyFeedback)}
                    onClick={() => setVocabularySelectedText(option.text)}
                    className={`group flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 p-3 text-left [overflow-wrap:anywhere] sm:min-h-20 sm:p-4 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:cursor-default ${option.audioText ? 'pr-14 sm:pr-14' : ''} ${
                      isCorrect
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10'
                        : isWrongSelection
                          ? `border-rose-500 bg-rose-50 dark:bg-rose-500/10 ${reducedMotion ? '' : 'lq-shake'}`
                          : selected
                            ? 'border-violet-500 bg-violet-50 shadow-sm dark:bg-violet-500/10'
                            : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md dark:border-surface-raised dark:bg-surface-indigo'
                    }`}
                  >
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-black ${selected ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-surface-raised dark:text-slate-300'}`}>
                      {optionLetters[optionIndex]}
                    </span>
                    {option.emoji && <span className="text-3xl" aria-hidden="true">{option.emoji}</span>}
                    <span className="min-w-0 flex-1 font-semibold text-slate-800 dark:text-white">
                      <LanguageQuestPinyinText text={option.text} pinyin={option.pinyin ?? null} />
                    </span>
                  </button>
                  {option.audioText && (
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:text-violet-600 dark:hover:bg-surface-raised"
                      onClick={() => speak(option.audioText || option.text, lesson.course.language)}
                      aria-label={`Listen to ${option.text}`}
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {vocabularyFeedback === 'incorrect' && (
            <div className={`mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 ${reducedMotion ? '' : 'lq-shake'}`}>
              <p lang={explanationLanguage} className="font-black">{lq('vocabularyIncorrectTitle')}</p>
              <p lang={explanationLanguage} className="mt-1 text-sm leading-6 opacity-80">{lq('vocabularyIncorrectHelp')}</p>
            </div>
          )}
          {vocabularyFeedback === 'correct' && (
            <div className={`mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300 ${reducedMotion ? '' : 'lq-cheer'}`}>
              <p lang={explanationLanguage} className="font-black">{lq('vocabularyCorrectTitle')}</p>
              <p lang={explanationLanguage} className="mt-1 text-sm leading-6">{lq('vocabularyCorrectHelp')}</p>
            </div>
          )}
        </main>

        <footer lang={explanationLanguage} className="-mx-4 mt-auto border-t border-slate-200 px-4 py-4 sm:-mx-6 sm:px-6 dark:border-surface-raised">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
            <Button variant="ghost" onClick={continueAfterVocabulary}>{lq('skipVocabulary')}</Button>
            {vocabularyFeedback ? (
              <Button
                className={vocabularyFeedback === 'correct' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}
                onClick={continueVocabulary}
              >
                {vocabularyFeedback === 'incorrect'
                  ? lq('retryVocabulary')
                  : vocabularyIndex + 1 < vocabularyQuestions.length
                    ? lq('nextVocabulary')
                    : lq('startSpelling')}
              </Button>
            ) : (
              <button
                type="button"
                className="lq-btn-primary"
                onClick={checkVocabulary}
                disabled={!vocabularySelectedText}
              >
                {lq('checkVocabulary')}
              </button>
            )}
          </div>
        </footer>
      </div>
    );
  }

  if (phase === 'spelling' && spellingCard) {
    const spellingProgress = Math.round((spellingIndex / spellingCards.length) * 100);
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-3xl flex-col pb-6">
        {saveStatus}
        <header className="flex items-center gap-3 py-2 sm:gap-5">
          {exitButton}
          <SoundToggleButton soundEnabled={soundEnabled} onToggle={() => setSoundEnabled(!soundEnabled)} />
          <Progress value={spellingProgress} className="flex-1 [&_[data-slot=progress-track]]:h-3 [&_[data-slot=progress-indicator]]:bg-amber-500" />
          <span className="text-xs font-bold text-slate-500">{spellingIndex + 1}/{spellingCards.length}</span>
        </header>
        <LanguageQuestPhaseStepper phase="spelling" hasVocabulary={vocabularyQuestions.length > 0} hasSpelling={spellingCards.length > 0} hasSentence={sentenceCards.length > 0} accentColor={lesson.course.accentColor} />

        <main className="flex flex-1 flex-col justify-center py-8">
          <p lang={explanationLanguage} className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-amber-600 dark:text-amber-300">
            <SpellCheck2 className="h-4 w-4" /> {lq('spellTitle')}
          </p>
          <h1 lang={explanationLanguage} className="mt-4 text-2xl font-black leading-tight text-slate-900 dark:text-white sm:text-3xl">{lq('spellingHeading')}</h1>
          <p lang={explanationLanguage} className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 dark:text-slate-300">{lq('spellingInstruction')}</p>

          <div className="mt-6 rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 p-6 dark:border-amber-500/20 dark:from-amber-950/20 dark:to-orange-950/15">
            <p lang={explanationLanguage} className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">{lq('situation')}</p>
            <p className="mt-2 text-base leading-7 text-slate-700 dark:text-slate-200">{spellingCard.practicePrompt}</p>
            <Button
              type="button"
              className="mt-5 rounded-2xl bg-amber-500 text-amber-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400"
              onClick={() => speak(spellingCard.audioText || spellingCard.text, lesson.course.language)}
            >
              <Volume2 className="mr-2 h-5 w-5" /> Listen again
            </Button>
          </div>

          <label htmlFor="spelling-answer" lang={explanationLanguage} className="mt-6 text-sm font-bold text-slate-700 dark:text-slate-200">{lq('spellingLabel')}</label>
          <div className="relative">
            <input
              id="spelling-answer"
              lang={explanationLanguage}
              autoFocus
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={spellingInput}
              onChange={(event) => {
                setSpellingInput(event.target.value);
                if (spellingFeedback) setSpellingFeedback(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (spellingFeedback === 'correct') continueSpelling();
                  else checkSpelling();
                }
              }}
              placeholder={lq('spellingPlaceholder')}
              className={`mt-2 h-16 w-full rounded-2xl border-2 bg-white px-5 text-xl font-semibold text-slate-900 outline-none transition focus:ring-4 dark:bg-surface-indigo dark:text-white ${
                speechSupported ? 'pr-14' : ''
              } ${
                spellingFeedback === 'correct'
                  ? 'border-emerald-500 focus:ring-emerald-100'
                  : spellingFeedback === 'incorrect'
                    ? `border-rose-400 focus:ring-rose-100 ${reducedMotion ? '' : 'lq-shake'}`
                    : 'border-slate-200 focus:border-amber-500 focus:ring-amber-100 dark:border-surface-raised'
              }`}
            />
            {speechSupported && (
              <button
                type="button"
                onClick={toggleSpellingListening}
                aria-label={listening ? 'Stop voice input' : 'Answer by speaking'}
                title={listening ? 'Stop voice input' : 'Answer by speaking'}
                className={`absolute right-3 top-1/2 mt-1 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full transition ${
                  listening ? 'animate-pulse bg-rose-500 text-white' : 'text-slate-400 hover:bg-slate-100 hover:text-amber-600 dark:hover:bg-surface-raised'
                }`}
              >
                {listening ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
          </div>
          <p lang={explanationLanguage} className="mt-2 text-xs leading-6 text-slate-500 dark:text-slate-300">
            {lq('spellingHelp')}
            {speechSupported && ' You can also tap the microphone and say your answer.'}
          </p>
          {isChineseLanguage(lesson.course.language) && (
            <p lang={explanationLanguage} className="mt-1 text-xs leading-6 text-amber-600 dark:text-amber-300">
              {lq('spellingHelpChinese')}
            </p>
          )}

          {spellingFeedback === 'incorrect' && (
            <div className={`mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 ${reducedMotion ? '' : 'lq-shake'}`}>
              <p lang={explanationLanguage} className="font-black">{lq('spellingIncorrectTitle')}</p>
              <p lang={explanationLanguage} className="mt-1 text-sm leading-6 opacity-80">{lq('spellingIncorrectHelp')}</p>
            </div>
          )}
          {spellingFeedback === 'correct' && (
            <div className={`mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300 ${reducedMotion ? '' : 'lq-cheer'}`}>
              <p lang={explanationLanguage} className="font-black">{lq('spellingCorrectTitle')}</p>
              <p lang={explanationLanguage} className="mt-1 text-sm leading-6">{lq('spellingCorrectHelp')}</p>
              <div className="mt-2 font-black">
                <LanguageQuestPinyinText text={spellingCard.text} pinyin={spellingCard.pinyin} />
              </div>
            </div>
          )}
        </main>

        <footer lang={explanationLanguage} className="-mx-4 mt-auto border-t border-slate-200 px-4 py-4 sm:-mx-6 sm:px-6 dark:border-surface-raised">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
            <Button variant="ghost" onClick={continueAfterSpelling}>{lq('skipSpelling')}</Button>
            {spellingFeedback === 'correct' ? (
              <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={continueSpelling}>
                {spellingIndex + 1 < spellingCards.length
                  ? lq('nextSpelling')
                  : sentenceCards.length
                    ? lq('startSentencePractice')
                    : lq('startQuiz')}
              </Button>
            ) : (
              <button type="button" className="lq-btn-primary" onClick={checkSpelling} disabled={!spellingInput.trim()}>
                {lq('checkSpelling')}
              </button>
            )}
          </div>
        </footer>
      </div>
    );
  }

  if (phase === 'sentence' && sentenceCard) {
    const sentenceProgress = Math.round((sentenceIndex / sentenceCards.length) * 100);
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-3xl flex-col pb-6">
        {saveStatus}
        <header className="flex items-center gap-3 py-2 sm:gap-5">
          {exitButton}
          <SoundToggleButton soundEnabled={soundEnabled} onToggle={() => setSoundEnabled(!soundEnabled)} />
          <Progress value={sentenceProgress} className="flex-1 [&_[data-slot=progress-track]]:h-3 [&_[data-slot=progress-indicator]]:bg-fuchsia-600" />
          <span className="text-xs font-bold text-slate-500">{sentenceIndex + 1}/{sentenceCards.length}</span>
        </header>
        <LanguageQuestPhaseStepper phase="sentence" hasVocabulary={vocabularyQuestions.length > 0} hasSpelling={spellingCards.length > 0} hasSentence={sentenceCards.length > 0} accentColor={lesson.course.accentColor} />

        <main className="flex flex-1 flex-col justify-center py-8">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-fuchsia-700">
            <PencilLine className="h-4 w-4" /> Build the sentence
          </p>
          <h1 lang={explanationLanguage} className="mt-4 text-2xl font-black leading-tight text-slate-900 dark:text-white sm:text-3xl">{lq('sentenceHeading')}</h1>
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-surface-raised dark:bg-surface-indigo">
            <p lang={explanationLanguage} className="text-xs font-black uppercase tracking-wider text-slate-400">{lq('situation')}</p>
            <p className="mt-2 text-base leading-7 text-slate-700 dark:text-slate-200">{sentenceCard.practicePrompt}</p>
            <Button variant="ghost" size="sm" className="-ml-2 mt-2 text-violet-700" onClick={() => speak(sentenceCard.audioText || sentenceCard.text, lesson.course.language)}>
              <Volume2 className="mr-2 h-4 w-4" /> Listen again
            </Button>
          </div>
          <label htmlFor="sentence-answer" className="mt-6 text-sm font-bold text-slate-700 dark:text-slate-200">Your sentence</label>
          <div className="relative">
            <textarea
              id="sentence-answer"
              autoFocus
              value={sentenceInput}
              onChange={(event) => {
                setSentenceInput(event.target.value);
                if (sentenceFeedback) setSentenceFeedback(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  if (sentenceFeedback === 'correct') continueSentence();
                  else checkSentence();
                }
              }}
              placeholder="Write the phrase here…"
              className={`mt-2 min-h-28 w-full resize-none rounded-2xl border-2 bg-white p-4 text-lg font-semibold text-slate-900 outline-none transition focus:ring-4 dark:bg-surface-indigo dark:text-white ${speechSupported ? 'pr-14' : ''} ${
                sentenceFeedback === 'correct'
                  ? 'border-emerald-500 focus:ring-emerald-100'
                  : sentenceFeedback === 'incorrect'
                    ? `border-rose-400 focus:ring-rose-100 ${reducedMotion ? '' : 'lq-shake'}`
                    : 'border-slate-200 focus:border-fuchsia-500 focus:ring-fuchsia-100 dark:border-surface-raised'
              }`}
            />
            {speechSupported && (
              <button
                type="button"
                onClick={toggleSentenceListening}
                aria-label={listening ? 'Stop voice input' : 'Answer by speaking'}
                title={listening ? 'Stop voice input' : 'Answer by speaking'}
                className={`absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full transition ${
                  listening ? 'animate-pulse bg-rose-500 text-white' : 'text-slate-400 hover:bg-slate-100 hover:text-fuchsia-600 dark:hover:bg-surface-raised'
                }`}
              >
                {listening ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
          </div>
          <p lang={explanationLanguage} className="mt-2 text-xs leading-6 text-slate-500 dark:text-slate-300">
            {lq('sentenceHelp')}
            {speechSupported && ' You can also tap the microphone and say your answer.'}
          </p>
          {isChineseLanguage(lesson.course.language) && (
            <p lang={explanationLanguage} className="mt-1 text-xs leading-6 text-fuchsia-600 dark:text-fuchsia-300">{lq('sentenceHelpChinese')}</p>
          )}

          {sentenceFeedback === 'incorrect' && (
            <div className={`mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 ${reducedMotion ? '' : 'lq-shake'}`}>
              <p lang={explanationLanguage} className="font-black">{lq('incorrectTitle')}</p>
              <div className="mt-2 flex items-end gap-2 text-sm">
                <span>Model sentence:</span>
                <strong><LanguageQuestPinyinText text={sentenceCard.text} pinyin={sentenceCard.pinyin} /></strong>
              </div>
              <p lang={explanationLanguage} className="mt-1 text-xs leading-6 opacity-80">{lq('incorrectHelp')}</p>
            </div>
          )}
          {sentenceFeedback === 'correct' && (
            <div className={`mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300 ${reducedMotion ? '' : 'lq-cheer'}`}>
              <p lang={explanationLanguage} className="font-black">{lq('correctTitle')}</p>
              <p lang={explanationLanguage} className="mt-1 text-sm leading-6">{lq('correctHelp')}</p>
            </div>
          )}
        </main>

        <footer className="-mx-4 mt-auto border-t border-slate-200 px-4 py-4 sm:-mx-6 sm:px-6 dark:border-surface-raised">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
            <Button variant="ghost" onClick={() => setPhase('quiz')}>Skip sentence practice</Button>
            {sentenceFeedback === 'correct' ? (
              <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={continueSentence}>
                {sentenceIndex + 1 < sentenceCards.length ? 'Next sentence' : 'Start quiz'}
              </Button>
            ) : (
              <button type="button" className="lq-btn-primary" onClick={checkSentence} disabled={!sentenceInput.trim()}>Check sentence</button>
            )}
          </div>
        </footer>
      </div>
    );
  }

  if (finished) {
    const missed = lesson.challenges.filter(item => item.id in missedAnswers);
    return (
      <div className="mx-auto flex min-h-[560px] max-w-2xl flex-col items-center justify-center py-8 text-center">
        <div className={`relative grid h-28 w-28 place-items-center rounded-full border-[5px] border-[#e7ad00] bg-[#ffc800] text-[#795600] shadow-[0_8px_0_#d79f00] ${reducedMotion ? '' : 'lq-cheer'}`}>
          <PartyPopper className="h-12 w-12 stroke-[2.5]" />
          <div className="absolute -bottom-2 -right-2">
            <LanguageQuestCompanion rewards={profile?.rewards} reaction="correct" reducedMotion={reducedMotion} size="sm" />
          </div>
        </div>
        <h1 className="mt-8 text-3xl font-black tracking-[-0.035em] text-slate-900 dark:text-white sm:text-4xl">{teacherPreview ? 'Preview complete' : 'Lesson complete!'}</h1>
        <p className="mt-3 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-300">You finished <strong className="text-slate-800 dark:text-white">{lesson.title}</strong>. {teacherPreview ? 'No progress was recorded.' : 'Your next step is ready on the course path.'}</p>
        <div className="mt-8 grid w-full grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-2xl border-2 border-[#ffe172] bg-[#fff9df] px-1 py-3 sm:p-4 shadow-[0_4px_0_#ffe172] dark:border-amber-500/30 dark:bg-amber-500/10 dark:shadow-[0_4px_0_#854d0e]">
            <Star className="mx-auto h-6 w-6 fill-amber-500 text-amber-500" />
            <p className="mt-2 text-2xl font-black text-amber-800 dark:text-amber-300">+{sessionPoints}</p>
            <p className="text-xs font-bold text-amber-900 dark:text-amber-200">XP earned</p>
          </div>
          <div className="rounded-2xl border-2 border-[#84d8ff] bg-[#eefaff] px-1 py-3 sm:p-4 shadow-[0_4px_0_#84d8ff] dark:border-sky-500/30 dark:bg-sky-500/10 dark:shadow-[0_4px_0_#075985]">
            <BookA className="mx-auto h-6 w-6 text-[#1899d6]" />
            <p className="mt-2 text-2xl font-black text-sky-800 dark:text-sky-300">{isSubjectCourse || !practiceCards.length ? lesson.challenges.length : practiceCards.length}</p>
            <p className="text-xs font-bold text-sky-900 dark:text-sky-200">{isMathematics ? 'Problems' : isSubjectCourse || !practiceCards.length ? 'Questions' : 'Words practised'}</p>
          </div>
          <div className="rounded-2xl border-2 border-[#ffb27a] bg-[#fff2e8] px-1 py-3 sm:p-4 shadow-[0_4px_0_#ffb27a] dark:border-orange-500/30 dark:bg-orange-500/10 dark:shadow-[0_4px_0_#9a3412]">
            <Flame className={`mx-auto h-6 w-6 fill-orange-500 text-orange-500 ${reducedMotion ? '' : 'animate-pulse'}`} />
            <p className="mt-2 text-2xl font-black text-orange-700 dark:text-orange-300">{profile?.currentStreak ?? 0}</p>
            <p className="text-xs font-bold text-orange-900 dark:text-orange-200">Day streak</p>
          </div>
        </div>
        {missed.length > 0 && (
          <details className="mt-6 w-full text-left text-slate-900 dark:text-white">
            <summary className="cursor-pointer py-3 font-bold text-blue-800 dark:text-sky-300">
              Review missed questions ({missed.length})
            </summary>
            <ol className="divide-y divide-slate-200 dark:divide-slate-700">
              {missed.map(item => (
                <li key={item.id} className="space-y-2 py-4 [overflow-wrap:anywhere]">
                  <LanguageQuestQuestionText language={lesson.course.language} text={item.question} headingLevel={2} compact className="font-semibold" />
                  <p className="text-emerald-800 dark:text-emerald-300">
                    <span className="font-bold">Correct answer · </span>
                    <LanguageQuestContentText language={lesson.course.language} text={missedAnswers[item.id]} />
                  </p>
                  {item.explanation && <LanguageQuestContentText className="block text-sm leading-6" language={lesson.course.language} text={item.explanation} />}
                </li>
              ))}
            </ol>
          </details>
        )}
        {profile?.rewards && (
          <div className="mt-5 w-full border-y-2 border-slate-100 px-1 py-4 text-left dark:border-slate-800">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-green-800 dark:text-green-300">Quest level</p>
                <p className="mt-1 font-black text-slate-900 dark:text-white">Level {profile.rewards.level} • {profile.rewards.title}</p>
              </div>
              <span className="rounded-xl bg-[#f2ffe8] px-3 py-2 text-sm font-black text-green-800 dark:bg-[#58cc02]/10 dark:text-[#a5ed6f]">{profile.rewards.xp} XP</span>
            </div>
          </div>
        )}
        <div className="mt-8 flex w-full flex-col-reverse gap-3 sm:flex-row">
          {usesStudyCards && !teacherPreview && (
            <Button variant="outline" className="min-h-12 flex-1 rounded-xl border-2 border-[#84d8ff] text-[#1899d6] shadow-[0_3px_0_#84d8ff]" render={<Link to={`/games/language-quest/words?courseId=${lesson.course.id}`} />} nativeButton={false}>
              <BookA className="mr-2 h-4 w-4" /> Learned words
            </Button>
          )}
          <Button variant="outline" className="min-h-12 flex-1 rounded-xl border-2 border-slate-200 shadow-[0_3px_0_#e5e5e5] dark:border-slate-700 dark:shadow-[0_3px_0_#334155]" onClick={practiseAgain} disabled={replaying}>
            {replaying ? 'Loading…' : 'Practise again'}
          </Button>
          {teacherPreview ? <Button onClick={teacherPreview.exit}>Finish preview</Button> :
          <Link to={`/games/language-quest/courses/${lesson.course.id}`} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-[#46a302] bg-[#58cc02] px-5 text-sm font-black text-green-950 shadow-[0_4px_0_#46a302] outline-none transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_5px_0_#46a302] active:translate-y-[3px] active:shadow-[0_1px_0_#46a302] focus-visible:ring-4 focus-visible:ring-[#58cc02]/25">
            Continue the path <ChevronRight className="h-4 w-4" />
          </Link>}
        </div>
      </div>
    );
  }

  if (!challenge) return null;

  if (outOfHearts && !answer) {
    return (
      <div className="mx-auto flex min-h-[560px] max-w-2xl flex-col items-center justify-center text-center">
        <div className="grid h-24 w-24 place-items-center rounded-full bg-rose-100 text-rose-500 dark:bg-rose-500/10">
          <Heart className="h-10 w-10" />
        </div>
        <h1 className="mt-6 text-2xl font-black text-slate-900 dark:text-white">Out of hearts for now</h1>
        <p lang={explanationLanguage} className="mt-2 max-w-sm leading-7 text-slate-500 dark:text-slate-300">
          {lq('outOfHeartsHelp')}
        </p>
        <div className="mt-7 w-full">
          <Button className="mb-3 w-full bg-rose-600 text-white hover:bg-rose-700" render={<Link to={'/games/language-quest/heart-refill?resume=' + lesson.id} />} nativeButton={false}>
            <Heart className="mr-2 h-4 w-4 fill-current" /> Take a Heart Refill Quiz
          </Button>
          <Link to={`/games/language-quest/courses/${lesson.course.id}`} className="lq-btn-outline w-full">
            Back to course
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
    <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-3xl flex-col pb-6">
      {saveStatus}
      <header className="flex items-center gap-3 py-2 sm:gap-5">
        {exitButton}
        <SoundToggleButton soundEnabled={soundEnabled} onToggle={() => setSoundEnabled(!soundEnabled)} />
        <Progress aria-label="Quiz progress" value={progressPercent} className="flex-1 [&_[data-slot=progress-track]]:h-3 [&_[data-slot=progress-indicator]]:bg-violet-600" />
        {combo >= 2 && (
          <div className="hidden items-center gap-1 text-sm font-black text-orange-500 sm:flex" title={`${combo} in a row`}>
            <Flame className="h-5 w-5 fill-current" /> {combo}
          </div>
        )}
        <div className="flex items-center gap-1 text-sm font-black text-rose-500"><Heart className="h-5 w-5 fill-current" /> {profile?.hearts ?? 0}</div>
        <div className="hidden items-center gap-1 text-sm font-black text-amber-500 sm:flex" title={`Level ${profile?.rewards.level ?? 1}`}><Star className="h-5 w-5 fill-current" /> {profile?.points ?? 0} XP</div>
      </header>
      {usesStudyCards && cards.length > 0 && <LanguageQuestPhaseStepper phase="quiz" hasVocabulary={vocabularyQuestions.length > 0} hasSpelling={spellingCards.length > 0} hasSentence={sentenceCards.length > 0} accentColor={lesson.course.accentColor} />}

      <main className="flex flex-1 flex-col justify-center py-5 sm:py-8">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{lesson.title} · {index + 1} of {quizChallenges.length}</p>
          {!teacherPreview && <ReportQuestion key={challenge.id} id={challenge.id} />}
        </div>
        {guidanceType && challengeGuidance[guidanceType] && (
          <aside aria-live="polite" className="mt-4 flex flex-col gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sky-950 sm:flex-row sm:items-center dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-100">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-600 text-white">
              <Lightbulb className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-black">New activity: {challengeGuidance[guidanceType].title}</p>
              <p className="mt-1 text-sm leading-6 text-sky-800 dark:text-sky-200">{challengeGuidance[guidanceType].description}</p>
            </div>
            <Button type="button" size="sm" variant="outline" className="shrink-0 border-sky-300 bg-white/70" onClick={dismissGuidance}>Got it</Button>
          </aside>
        )}
        {questionStimulus && (
          <details open className="group mt-4 rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-700 dark:bg-slate-900/40">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 text-xs font-black uppercase tracking-[0.14em] text-slate-600 outline-none focus-visible:ring-4 focus-visible:ring-sky-200 dark:text-slate-300">
              <span className="flex items-center gap-2"><BookOpen className="h-4 w-4" /> Source</span>
              <span className="font-semibold normal-case tracking-normal text-slate-400 group-open:hidden">Show</span>
              <span className="hidden font-semibold normal-case tracking-normal text-slate-400 group-open:inline">Hide</span>
            </summary>
            <div className="max-h-[min(40vh,22rem)] overflow-y-auto px-3 pb-3 sm:px-4 sm:pb-4">
              <LanguageQuestStimulus visual={questionStimulus} />
            </div>
          </details>
        )}
        <div className="mt-3 flex items-start justify-between gap-4">
          <LanguageQuestQuestionText language={lesson.course.language} text={isListening ? 'Listen and choose the matching answer.' : challenge.question} className="min-w-0 flex-1 text-xl font-bold leading-snug text-slate-900 [overflow-wrap:anywhere] dark:text-white sm:text-2xl" />
          {!isMathematics && !isListening && !isDictation && <Button variant="outline" size="icon" className="size-11 shrink-0 rounded-full" onClick={() => speak(challenge.question, lesson.course.language)} aria-label="Read question aloud">
            <Volume2 className="h-4 w-4" />
          </Button>}
        </div>
        {isListening ? (
          <Button type="button" variant="outline" className="mt-4 min-h-11 gap-2 self-start" onClick={() => speak(challenge.listeningText || challenge.question, lesson.course.language)}>
            <Volume2 className="h-4 w-4" /> Play audio
          </Button>
        ) : !isDictation && (
          <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300">
            <BookA className="h-3.5 w-3.5" />
            {isMathematics
              ? 'Work it out before choosing. Feedback explains the correct method.'
              : isEvidenceCourse
                ? 'Use the passage, visual, units, and evidence before choosing.'
                : 'Highlight an unfamiliar word to check the dictionary.'}
          </p>
        )}

        {challenge.hint && (
          <div className="mt-3">
            {hintRevealed ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
                <p><LanguageQuestContentText language={lesson.course.language} text={challenge.hint} /></p>
              </div>
            ) : !answer ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/10"
                onClick={() => setHintRevealed(true)}
              >
                <Lightbulb className="h-3.5 w-3.5" /> Get a hint
              </Button>
            ) : null}
          </div>
        )}

        {isReorder ? (
          <LanguageQuestReorderTiles
            options={challenge.options}
            value={orderedIds}
            onChange={setOrderedIds}
            disabled={answerLocked}
          />
        ) : isMatching ? (
          <LanguageQuestMatchingBoard
            options={challenge.options}
            value={matchedPairs}
            onChange={setMatchedPairs}
            disabled={answerLocked}
          />
        ) : isDictation ? (
          <div className="mt-6 space-y-4">
            <Button
              type="button"
              variant="outline"
              className="gap-2"
              onClick={() => speak(challenge.listeningText || challenge.options[0]?.audioText || challenge.options[0]?.text || challenge.question, lesson.course.language)}
            >
              <Volume2 className="h-4 w-4" /> Play audio
            </Button>
            <input
              autoFocus
              aria-label="Type what you hear"
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) void checkAnswer();
              }}
              value={dictationAnswer}
              onChange={(event) => setDictationAnswer(event.target.value)}
              disabled={answerLocked}
              placeholder="Type what you hear…"
              className="w-full rounded-2xl border-2 border-slate-200 bg-white p-4 text-lg font-semibold text-slate-900 outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-100 disabled:opacity-70 dark:border-surface-raised dark:bg-surface-indigo dark:text-white"
            />
          </div>
        ) : (
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {challenge.options.map((option, optionIndex) => {
            const selected = selectedId === option.id;
            const isCorrect = Boolean(answer && option.id === answer.correctOptionId);
            const isWrongSelection = Boolean(answer && selected && !answer.correct);
            return (
              <div key={option.id} className="relative">
                <button
                  type="button"
                  disabled={answerLocked}
                  aria-pressed={selected}
                  onClick={() => {
                    if (window.getSelection()?.toString().trim()) return;
                    setSelectedId(option.id);
                  }}
                  className={`group flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 p-3 text-left [overflow-wrap:anywhere] sm:min-h-20 sm:p-4 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:cursor-default ${option.audioText ? 'pr-14 sm:pr-14' : ''} ${
                    isCorrect
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10'
                      : isWrongSelection
                        ? `border-rose-500 bg-rose-50 dark:bg-rose-500/10 ${reducedMotion ? '' : 'lq-shake'}`
                        : selected
                          ? 'border-violet-500 bg-violet-50 shadow-sm dark:bg-violet-500/10'
                          : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md dark:border-surface-raised dark:bg-surface-indigo'
                  }`}
                >
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-black ${selected ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-surface-raised dark:text-slate-300'}`}>{optionLetters[optionIndex]}</span>
                  {option.emoji && <span className="text-3xl" aria-hidden="true">{option.emoji}</span>}
                  <span className="min-w-0 flex-1 font-semibold text-slate-800 dark:text-white">
                    <LanguageQuestContentText language={lesson.course.language} text={option.text} pinyin={option.pinyin} />
                  </span>
                </button>
                {option.audioText && (
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:text-violet-600 dark:hover:bg-surface-raised"
                    onClick={() => speak(option.audioText || option.text, lesson.course.language)}
                    aria-label={`Listen to ${option.text}`}
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        )}
      </main>

      <footer className={`-mx-4 mt-auto border-t px-4 py-4 sm:-mx-6 sm:px-6 ${answer?.correct ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/20 dark:bg-emerald-500/10' : answer ? 'border-rose-200 bg-rose-50 dark:border-rose-500/20 dark:bg-rose-500/10' : 'border-slate-200 dark:border-surface-raised'}`}>
        <div className="mx-auto flex max-w-3xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div role="status" aria-atomic="true" className="min-w-0 empty:hidden sm:empty:block">
            {answer && (
              <div className={`flex items-start gap-3 ${answer.correct ? 'text-emerald-900 dark:text-emerald-200' : 'text-rose-900 dark:text-rose-200'}`}>
                <LanguageQuestCompanion rewards={profile?.rewards} reaction={answer.correct ? 'correct' : 'incorrect'} reducedMotion={reducedMotion} size="sm" />
                <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                  <p className="font-black">
                    {answer.correct
                      ? answer.pointsAwarded ? `Correct! +${answer.pointsAwarded} XP` : 'Correct!'
                      : outOfHearts ? 'Not quite. You’ve used your last heart.'
                        : index + 1 === quizChallenges.length ? 'Not quite. Try this one again.' : 'Not quite. This question will come back.'}
                  </p>
                  <p className="text-sm leading-6">
                    {!answer.correct && <strong>Correct answer · </strong>}
                    <LanguageQuestContentText
                      language={lesson.course.language}
                      text={answer.correctAnswer}
                      pinyin={isReorder || isMatching ? null : challenge.options.find(option => option.id === answer.correctOptionId)?.pinyin ?? null}
                    />
                  </p>
                  {challenge.explanation && (
                    <p className="text-sm leading-6"><LanguageQuestContentText language={lesson.course.language} text={challenge.explanation} /></p>
                  )}
                </div>
              </div>
            )}
          </div>
          {answer ? (
            <Button onClick={continueLesson} className={`min-h-12 shrink-0 rounded-full px-6 text-white ${answer.correct ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-rose-700 hover:bg-rose-800'}`}>
              {!answer.correct && !outOfHearts && index + 1 === quizChallenges.length ? 'Try again' : 'Continue'}
            </Button>
          ) : (
            <button type="button" onClick={checkAnswer} disabled={!canCheck || checking} className="lq-btn-primary min-h-12 shrink-0">
              {checking ? 'Checking…' : !online && !teacherPreview ? 'Save answer offline' : 'Check answer'}
            </button>
          )}
        </div>
      </footer>
    </div>
    <LanguageQuestRewardReveal
      cardId={unlockedRewardId}
      open={rewardRevealOpen}
      onOpenChange={setRewardRevealOpen}
    />
    </>
  );
}
