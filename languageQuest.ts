import { questReportReasons, recommendIntervention } from "./shared/languageQuestStudy";
import { randomUUID } from "node:crypto";
import express from "express";
import rateLimit from "express-rate-limit";
import {
  LANGUAGE_QUEST_BOSS_BATTLE_MAX_QUESTIONS,
  LANGUAGE_QUEST_BOSS_BATTLE_MIN_QUESTIONS,
  LANGUAGE_QUEST_BOSS_BATTLE_ATTEMPT_MINUTES,
  LANGUAGE_QUEST_BOSS_BATTLE_INELIGIBLE_TYPES,
  LANGUAGE_QUEST_BOSS_BATTLE_PASS_RATIO,
  LANGUAGE_QUEST_BOSS_BATTLE_POINTS,
  LANGUAGE_QUEST_FIRST_CLEAR_POINTS,
  LANGUAGE_QUEST_MAX_HEARTS,
  bossBattleResult,
  bossBattleSubmissionMatchesDeck,
  isValidMatchingSubmission,
  isValidReorderSubmission,
  languageQuestAssessmentPrompt,
  languageQuestBossBattleStatus,
  languageQuestChallengeSupportsStudyCard,
  languageQuestCourseUsesStudyCards,
  languageQuestDayKey,
  languageQuestListeningText,
  languageQuestPracticePrompt,
  matchingChallengeIsCorrect,
  nextLanguageQuestStreak,
  pairedMatchAnswerSummary,
  reorderChallengeIsCorrect,
} from "./shared/languageQuest";
import {
  DEFAULT_LANGUAGE_QUEST_AVATAR,
  isLanguageQuestAvatarId,
} from "./shared/languageQuestAvatars";
import { languageQuestCategoryForLanguage } from "./shared/languageQuestCourseCategories";
import {
  LANGUAGE_QUEST_CHALLENGE_TYPES,
  type LanguageQuestChallengeType,
} from "./shared/languageQuestAuthoring";
import {
  LANGUAGE_QUEST_SKILL_LABELS,
  languageQuestAnalyticsAccuracyPercent,
  languageQuestAnalyticsStatus,
} from "./shared/languageQuestAnalytics";
import {
  isLanguageQuestCourseReviewAction,
  languageQuestCourseReviewDecision,
  languageQuestTeacherEditReviewData,
} from "./shared/languageQuestCourseReview";
import {
  canJoinLanguageQuestClassroom,
  normalizeLanguageQuestClassroomCode,
} from "./shared/languageQuestClassrooms";
import { groupLanguageQuestExamDeckBySource, languageQuestConceptStimulus, languageQuestGedExamProfile, LANGUAGE_QUEST_GED_EXAM_MAX_QUESTIONS } from "./shared/languageQuestGedExam";
import { languageQuestAnswerMatches, languageQuestPinyin } from "./shared/languageQuestPinyin";
import { languageQuestGlobalLeaderboardWhere } from "./shared/externalLearnerAccess";
import {
  languageQuestLeaderboardScope,
  languageQuestLeagueForXp,
} from "./shared/languageQuestLeaderboard";
import {
  languageQuestFriendCourseIsVisible,
  languageQuestRelationship,
  languageQuestXpAdjustment,
} from "./shared/languageQuestSocial";
import {
  languageQuestRewardProgress,
  newlyUnlockedLanguageQuestRewardIds,
} from "./shared/languageQuestRewards";
import {
  LANGUAGE_QUEST_HEART_REFILL_ATTEMPT_MINUTES,
  LANGUAGE_QUEST_HEART_REFILL_MAX_QUESTIONS,
  LANGUAGE_QUEST_HEART_REFILL_MIN_QUESTIONS,
  LANGUAGE_QUEST_HEART_REFILL_PASS_RATIO,
  LANGUAGE_QUEST_HEART_REFILL_TYPES,
  LANGUAGE_QUEST_SURPRISE_CARDS,
  languageQuestHeartRefillPassed,
  languageQuestHeartRefillRequiredCorrect,
  languageQuestHeartRefillSubmissionMatchesDeck,
  languageQuestSurpriseCardById,
  nextLanguageQuestSurpriseCard,
} from "./shared/languageQuestHeartRefill";
import {
  isLanguageQuestLearnedWordStatus,
  languageQuestLearnedWordAccuracy,
  languageQuestLearnedWordKey,
  languageQuestLearnedWordStatus,
} from "./shared/languageQuestLearnedWords";
import {
  LANGUAGE_QUEST_FINAL_EXAM_ATTEMPT_MINUTES,
  LANGUAGE_QUEST_FINAL_EXAM_MAX_QUESTIONS,
  LANGUAGE_QUEST_FINAL_EXAM_MIN_QUESTIONS,
  LANGUAGE_QUEST_FINAL_EXAM_PASS_RATIO,
  languageQuestFinalExamResult,
  languageQuestFinalExamRetryAt,
  languageQuestFinalExamSubmissionMatchesDeck,
  languageQuestFinalExamTypeIsEligible,
} from "./shared/languageQuestFinalExam";
import {
  LANGUAGE_QUEST_DAILY_CHAIN_TARGET,
  LANGUAGE_QUEST_MASTERY_POINTS,
  LANGUAGE_QUEST_MISSIONS,
  isLanguageQuestMasteryConfidence,
  languageQuestMasteryAccuracy,
  languageQuestMissionProgress,
  languageQuestPeriodBounds,
  nextLanguageQuestMasteryReview,
} from "./shared/languageQuestEngagement";
import { englishWordCourses } from "./languageQuestEnglishWordCourses";
import { advancedEnglishCourses } from "./languageQuestAdvancedEnglishCourses";
import { linguifyCefrCourses } from "./languageQuestLinguifyCourses";
import { languageQuestVoiceServiceFromEnv } from "./languageQuestVoice";
import {
  LANGUAGE_QUEST_VOICE_MAX_TEXT_LENGTH,
  normalizeLanguageQuestSpeechText,
} from "./shared/languageQuestVoice";

import type { OfficialLanguageQuestCourse } from "./languageQuestImportedCourses";

const RETIRED_OFFICIAL_COURSE_CODES = new Set([
  "MRLC-SOURCE-SPANISH-V1",
  "MRLC-MALAY-SPEAKING-A1-C1-V1",
  "MRLC-MALAY-GOVINFO-GUIDE-V1",
  "MRLC-TEACH-YOURSELF-MALAY-V1",
  "MRLC-MANDARIN-COMPLETE-V1",
  "MRLC-ENGLISH-WORDS-EVERYDAY-V1",
  "MRLC-ENGLISH-WORDS-ACADEMIC-V1",
  "MRLC-ENGLISH-WORDS-POWER-V1",
  "MRLC-MALAY-A1-V1",
  "MRLC-MALAY-A2-V1",
  "MRLC-MALAY-B1-V1",
  "MRLC-MALAY-B2-V1",
  "MRLC-MALAY-C1-V1",
]);

interface JwtPayload { userId: string; role: string; email: string; externalLearner?: boolean; }

interface Deps {
  app: express.Express;
  prisma: any;
  authMiddleware: express.RequestHandler;
  createAuditLog: (
    userId: string | null, userName: string | null, action: string,
    entityType: string, entityId: string | null, description: string,
    ip: string | null, ua: string | null, severity?: string,
  ) => Promise<void>;
  logger: { error: (...a: any[]) => void; warn?: (...a: any[]) => void };
}

type DraftIdentity = { id?: string; clientKey?: string };
type DraftOption = DraftIdentity & { text: string; correct: boolean; emoji: string | null; audioText: string | null };
type DraftChallengeType = LanguageQuestChallengeType;
const DRAFT_CHALLENGE_TYPES: readonly DraftChallengeType[] = LANGUAGE_QUEST_CHALLENGE_TYPES;
type DraftChallenge = DraftIdentity & { type: DraftChallengeType; question: string; explanation: string | null; hint: string | null; options: DraftOption[] };
type DraftLesson = DraftIdentity & { title: string; description: string | null; conceptIntro: string | null; challenges: DraftChallenge[] };
type DraftUnit = DraftIdentity & { title: string; description: string | null; lessons: DraftLesson[] };
type CourseDraft = {
  title: string; description: string | null; language: string; category: string; imageEmoji: string;
  accentColor: string; published: boolean; units: DraftUnit[];
};

const STARTER_COURSE_CODE = "MRLC-EVERYDAY-ENGLISH";

const starterUnits = [
  {
    title: "Everyday Basics",
    description: "Friendly English for common conversations.",
    lessons: [
      {
        title: "Greetings",
        description: "Say hello and respond politely.",
        challenges: [
          {
            question: "Which greeting is normally used in the morning?",
            options: [
              { text: "Good morning", correct: true, emoji: "☀️", audioText: "Good morning" },
              { text: "Good night", correct: false, emoji: "🌙", audioText: "Good night" },
              { text: "Goodbye", correct: false, emoji: "👋", audioText: "Goodbye" },
            ],
          },
          {
            question: "Choose the polite response to “Thank you.”",
            options: [
              { text: "You're welcome", correct: true, emoji: "😊", audioText: "You're welcome" },
              { text: "Never mind", correct: false, emoji: "🤷", audioText: "Never mind" },
              { text: "See you", correct: false, emoji: "👋", audioText: "See you" },
            ],
          },
          {
            question: "Which question asks for a person's name?",
            options: [
              { text: "What is your name?", correct: true, emoji: "🪪", audioText: "What is your name?" },
              { text: "Where is the library?", correct: false, emoji: "📚", audioText: "Where is the library?" },
              { text: "How old is it?", correct: false, emoji: "🎂", audioText: "How old is it?" },
            ],
          },
        ],
      },
      {
        title: "Helpful Words",
        description: "Use please, sorry, and excuse me.",
        challenges: [
          {
            question: "Which word makes a request more polite?",
            options: [
              { text: "Please", correct: true, emoji: "🙏", audioText: "Please" },
              { text: "Quickly", correct: false, emoji: "⚡", audioText: "Quickly" },
              { text: "Yesterday", correct: false, emoji: "📅", audioText: "Yesterday" },
            ],
          },
          {
            question: "What should you say when you make a mistake?",
            options: [
              { text: "I'm sorry", correct: true, emoji: "😔", audioText: "I'm sorry" },
              { text: "Well done", correct: false, emoji: "🎉", audioText: "Well done" },
              { text: "Come here", correct: false, emoji: "👉", audioText: "Come here" },
            ],
          },
          {
            question: "Which phrase politely gets someone's attention?",
            options: [
              { text: "Excuse me", correct: true, emoji: "👋", audioText: "Excuse me" },
              { text: "Be quiet", correct: false, emoji: "🤫", audioText: "Be quiet" },
              { text: "No problem", correct: false, emoji: "👌", audioText: "No problem" },
            ],
          },
        ],
      },
    ],
  },
  {
    title: "Around School",
    description: "Recognise useful people, places, and classroom phrases.",
    lessons: [
      {
        title: "People and Places",
        description: "Learn common school words.",
        challenges: [
          {
            question: "Who helps students learn in a classroom?",
            options: [
              { text: "Teacher", correct: true, emoji: "🧑‍🏫", audioText: "Teacher" },
              { text: "Driver", correct: false, emoji: "🚌", audioText: "Driver" },
              { text: "Chef", correct: false, emoji: "🧑‍🍳", audioText: "Chef" },
            ],
          },
          {
            question: "Where can you borrow and read books?",
            options: [
              { text: "Library", correct: true, emoji: "📚", audioText: "Library" },
              { text: "Playground", correct: false, emoji: "🛝", audioText: "Playground" },
              { text: "Cafeteria", correct: false, emoji: "🍛", audioText: "Cafeteria" },
            ],
          },
          {
            question: "What do students complete at home after class?",
            options: [
              { text: "Homework", correct: true, emoji: "📝", audioText: "Homework" },
              { text: "Holiday", correct: false, emoji: "🏖️", audioText: "Holiday" },
              { text: "Breakfast", correct: false, emoji: "🍳", audioText: "Breakfast" },
            ],
          },
        ],
      },
      {
        title: "Classroom English",
        description: "Ask for help and follow simple instructions.",
        challenges: [
          {
            question: "Which sentence asks a teacher for help?",
            options: [
              { text: "Could you help me, please?", correct: true, emoji: "🙋", audioText: "Could you help me, please?" },
              { text: "I have finished lunch.", correct: false, emoji: "🍱", audioText: "I have finished lunch." },
              { text: "The bus is late.", correct: false, emoji: "🚌", audioText: "The bus is late." },
            ],
          },
          {
            question: "What does “Open your book” ask you to do?",
            options: [
              { text: "Start reading", correct: true, emoji: "📖", audioText: "Start reading" },
              { text: "Close the door", correct: false, emoji: "🚪", audioText: "Close the door" },
              { text: "Write your name", correct: false, emoji: "✍️", audioText: "Write your name" },
            ],
          },
          {
            question: "Which sentence says you do not understand?",
            options: [
              { text: "Could you explain that again?", correct: true, emoji: "🔁", audioText: "Could you explain that again?" },
              { text: "I know the answer.", correct: false, emoji: "💡", audioText: "I know the answer." },
              { text: "This is my notebook.", correct: false, emoji: "📓", audioText: "This is my notebook." },
            ],
          },
        ],
      },
    ],
  },
] as const;

function isManager(role: string): boolean {
  return role === "ADMIN" || role === "TEACHER";
}

export async function canAccessLanguageQuestCourse(
  prisma: any,
  jwtUser: Pick<JwtPayload, "userId" | "role">,
  course: { id: string; published: boolean },
): Promise<boolean> {
  if (course.published || isManager(jwtUser.role)) return true;
  const membership = await prisma.languageQuestClassroomMember.findFirst({
    where: {
      userId: jwtUser.userId,
      classroom: { focusCourseId: course.id },
    },
    select: { id: true },
  });
  return Boolean(membership);
}

function languageQuestJoinCode(): string {
  return randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function nullableText(value: unknown, max: number): string | null {
  return text(value, max) || null;
}

function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

export function normalizeCourseDraft(raw: any): { value?: CourseDraft; error?: string } {
  const title = text(raw?.title, 120);
  const language = text(raw?.language, 80);
  const category = text(raw?.category, 80) || languageQuestCategoryForLanguage(language);
  const description = nullableText(raw?.description, 1000);
  const imageEmoji = text(raw?.imageEmoji, 16) || "🌍";
  const accentCandidate = text(raw?.accentColor, 7);
  const accentColor = isHexColor(accentCandidate) ? accentCandidate : "#7c3aed";
  const published = Boolean(raw?.published);
  if (!title) return { error: "Course title is required" };
  if (!language) return { error: "Course language is required" };
  if (!Array.isArray(raw?.units)) return { error: "Course units must be a list" };
  if (raw.units.length > 20) return { error: "A course can contain at most 20 units" };

  const units: DraftUnit[] = [];
  for (let unitIndex = 0; unitIndex < raw.units.length; unitIndex += 1) {
    const sourceUnit = raw.units[unitIndex];
    const unitTitle = text(sourceUnit?.title, 160);
    if (!unitTitle) return { error: `Unit ${unitIndex + 1} needs a title` };
    if (!Array.isArray(sourceUnit?.lessons) || sourceUnit.lessons.length > 30) {
      return { error: `Unit ${unitIndex + 1} must contain at most 30 lessons` };
    }
    const lessons: DraftLesson[] = [];
    for (let lessonIndex = 0; lessonIndex < sourceUnit.lessons.length; lessonIndex += 1) {
      const sourceLesson = sourceUnit.lessons[lessonIndex];
      const lessonTitle = text(sourceLesson?.title, 160);
      if (!lessonTitle) return { error: `Lesson ${lessonIndex + 1} in unit ${unitIndex + 1} needs a title` };
      if (!Array.isArray(sourceLesson?.challenges) || sourceLesson.challenges.length > 50) {
        return { error: `“${lessonTitle}” must contain at most 50 challenges` };
      }
      const challenges: DraftChallenge[] = [];
      for (let challengeIndex = 0; challengeIndex < sourceLesson.challenges.length; challengeIndex += 1) {
        const sourceChallenge = sourceLesson.challenges[challengeIndex];
        const question = text(sourceChallenge?.question, 1000);
        const explanation = nullableText(sourceChallenge?.explanation, 1600);
        const hint = nullableText(sourceChallenge?.hint, 800);
        if (!question) return { error: `Challenge ${challengeIndex + 1} in “${lessonTitle}” needs a question` };
        const type: DraftChallengeType = DRAFT_CHALLENGE_TYPES.includes(sourceChallenge?.type) ? sourceChallenge.type : "SELECT";
        const isUnorderedCorrectType = type === "REORDER" || type === "MATCHING";
        const minOptions = type === "DICTATION" ? 1 : 2;
        if (!Array.isArray(sourceChallenge?.options) || sourceChallenge.options.length < minOptions) {
          return { error: `Challenge ${challengeIndex + 1} in “${lessonTitle}” needs at least ${minOptions} answer option${minOptions > 1 ? "s" : ""}` };
        }
        // REORDER challenges are built from a sentence's own word tokens and
        // can run longer than the 6-option multiple-choice bank; every other
        // type (including MATCHING, capped generously at 12 tiles / 6 pairs)
        // stays within the UI's supported range.
        const maxOptions = type === "REORDER" ? Infinity : type === "MATCHING" ? 12 : 6;
        if (sourceChallenge.options.length > maxOptions) {
          return { error: `Challenge ${challengeIndex + 1} in “${lessonTitle}” has too many answer options` };
        }
        if (type === "MATCHING" && sourceChallenge.options.length % 2 !== 0) {
          return { error: `Challenge ${challengeIndex + 1} in “${lessonTitle}” needs an even number of options to form pairs` };
        }
        const options: DraftOption[] = sourceChallenge.options.map((option: any) => ({
          id: typeof option?.id === "string" ? option.id : undefined,
          clientKey: text(option?._key, 100),
          text: text(option?.text, 500),
          correct: Boolean(option?.correct),
          emoji: nullableText(option?.emoji, 16),
          audioText: nullableText(option?.audioText, 500),
        }));
        if (options.some((option) => !option.text)) return { error: `Every option in challenge ${challengeIndex + 1} needs text` };
        if (isUnorderedCorrectType) {
          if (options.some((option) => !option.correct)) {
            return { error: `Challenge ${challengeIndex + 1} in “${lessonTitle}” needs every ${type === "REORDER" ? "tile" : "tile pair"} marked correct` };
          }
        } else if (options.filter((option) => option.correct).length !== 1) {
          return { error: `Challenge ${challengeIndex + 1} in “${lessonTitle}” needs exactly one correct answer` };
        }
        challenges.push({
          id: typeof sourceChallenge?.id === "string" ? sourceChallenge.id : undefined,
          clientKey: text(sourceChallenge?._key, 100),
          type,
          question,
          explanation,
          hint,
          options,
        });
      }
      lessons.push({
        id: typeof sourceLesson?.id === "string" ? sourceLesson.id : undefined,
        clientKey: text(sourceLesson?._key, 100),
        title: lessonTitle,
        description: nullableText(sourceLesson?.description, 500),
        conceptIntro: nullableText(sourceLesson?.conceptIntro, 4000),
        challenges,
      });
    }
    units.push({
      id: typeof sourceUnit?.id === "string" ? sourceUnit.id : undefined,
      clientKey: text(sourceUnit?._key, 100),
      title: unitTitle,
      description: nullableText(sourceUnit?.description, 500),
      lessons,
    });
  }
  const challengeCount = units.reduce((sum, unit) => sum + unit.lessons.reduce((lessonSum, lesson) => lessonSum + lesson.challenges.length, 0), 0);
  if (published && challengeCount === 0) return { error: "Add at least one challenge before publishing the course" };
  return { value: { title, description, language, category, imageEmoji, accentColor, published, units } };
}

function officialCourseRows(courseId: string, units: OfficialLanguageQuestCourse["units"], firstUnitOrder = 0) {
  const unitRows: any[] = [];
  const lessons: any[] = [];
  const challenges: any[] = [];
  const options: any[] = [];

  units.forEach((unit, unitIndex) => {
    const unitId = randomUUID();
    unitRows.push({ id: unitId, courseId, title: unit.title, description: unit.description, order: firstUnitOrder + unitIndex });
    unit.lessons.forEach((lesson, lessonOrder) => {
      const lessonId = randomUUID();
      lessons.push({ id: lessonId, unitId, title: lesson.title, description: lesson.description, conceptIntro: lesson.conceptIntro ?? null, order: lessonOrder });
      lesson.challenges.forEach((challenge, challengeOrder) => {
        const challengeId = randomUUID();
        challenges.push({
          id: challengeId,
          lessonId,
          type: challenge.type,
          question: challenge.question,
          explanation: challenge.explanation ?? null,
          hint: challenge.hint ?? null,
          order: challengeOrder,
        });
        challenge.options.forEach((option, optionOrder) => {
          options.push({ id: randomUUID(), challengeId, ...option, order: optionOrder });
        });
      });
    });
  });
  return { units: unitRows, lessons, challenges, options };
}

async function insertOfficialCourseRows(tx: any, rows: ReturnType<typeof officialCourseRows>): Promise<void> {
  if (rows.units.length) await tx.languageQuestUnit.createMany({ data: rows.units });
  if (rows.lessons.length) await tx.languageQuestLesson.createMany({ data: rows.lessons });
  if (rows.challenges.length) await tx.languageQuestChallenge.createMany({ data: rows.challenges });
  if (rows.options.length) await tx.languageQuestOption.createMany({ data: rows.options });
}

// Appends units an official curriculum marks `appendToExisting` to a course
// seeded before they were written. Existing units, lessons, and challenges are
// never touched, so learner progress keeps pointing at the same rows.
async function appendMissingOfficialUnits(prisma: any, existing: any, course: OfficialLanguageQuestCourse): Promise<void> {
  const appendable = course.units.filter((unit) => unit.appendToExisting);
  if (!appendable.length) return;
  const current = await prisma.languageQuestUnit.findMany({
    where: { courseId: existing.id },
    select: { title: true, order: true },
  });
  const titles = new Set(current.map((unit: any) => unit.title));
  const missing = appendable.filter((unit) => !titles.has(unit.title));
  if (!missing.length) return;
  const nextOrder = current.reduce((max: number, unit: any) => Math.max(max, unit.order + 1), 0);
  await prisma.$transaction(async (tx: any) => {
    await insertOfficialCourseRows(tx, officialCourseRows(existing.id, missing, nextOrder));
  }, { maxWait: 10_000, timeout: 120_000 });
}

// GED Preparation courses take a full-pacing GED-style practice test; every
// other course keeps the standard certificate exam. A smaller GED question
// pool keeps the real per-question pace rather than the full time limit.
function finalExamSettings(course: { category?: string | null; language: string }, eligibleCount: number) {
  const ged = languageQuestGedExamProfile(course);
  if (!ged) {
    return {
      format: null,
      questionCount: Math.min(LANGUAGE_QUEST_FINAL_EXAM_MAX_QUESTIONS, eligibleCount),
      attemptMinutes: LANGUAGE_QUEST_FINAL_EXAM_ATTEMPT_MINUTES,
    };
  }
  const questionCount = Math.min(ged.questionCount, eligibleCount);
  return {
    format: ged,
    questionCount,
    attemptMinutes: Math.max(1, Math.ceil((ged.minutes * questionCount) / ged.questionCount)),
  };
}

export async function ensureOfficialCourse(prisma: any, course: OfficialLanguageQuestCourse): Promise<any> {
  const existing = await prisma.languageQuestCourse.findUnique({ where: { code: course.code } });
  if (existing) {
    if (!course.retired) {
      await appendMissingOfficialUnits(prisma, existing, course);
      return existing;
    }
    if (!existing.published) return existing;
    return prisma.$transaction(async (tx: any) => {
      const retired = await tx.languageQuestCourse.update({
        where: { id: existing.id },
        data: { published: false },
      });
      await tx.languageQuestUserProgress.updateMany({
        where: { activeCourseId: existing.id },
        data: { activeCourseId: null },
      });
      return retired;
    });
  }
  try {
    return await prisma.$transaction(async (tx: any) => {
      const created = await tx.languageQuestCourse.create({
        data: {
          code: course.code,
          title: course.title,
          description: course.description,
          language: course.language,
          category: course.category || languageQuestCategoryForLanguage(course.language),
          imageEmoji: course.imageEmoji,
          accentColor: course.accentColor,
          published: course.published,
        },
      });
      await insertOfficialCourseRows(tx, officialCourseRows(created.id, course.units));
      return created;
    }, { maxWait: 10_000, timeout: 120_000 });
  } catch (error: any) {
    if (error?.code === "P2002") return prisma.languageQuestCourse.findUnique({ where: { code: course.code } });
    throw error;
  }
}

const starterCourse: OfficialLanguageQuestCourse = {
  code: STARTER_COURSE_CODE,
  title: "Everyday English",
  description: "Short, practical lessons for friendly conversations and school life.",
  language: "English",
  imageEmoji: "🗣️",
  accentColor: "#7c3aed",
  published: true,
  units: starterUnits.map((unit) => ({
    ...unit,
    lessons: unit.lessons.map((lesson) => ({
      ...lesson,
      challenges: lesson.challenges.map((challenge) => ({ type: "SELECT" as const, ...challenge })),
    })),
  })),
};

export async function ensureOfficialCourses(prisma: any): Promise<void> {
  // Only parse the large curricula when Learning Quest actually needs them.
  const { beforeEnglishCourses, afterEnglishCourses } = await import("./languageQuestCourseCatalog");
  const courses = [starterCourse, ...beforeEnglishCourses, ...englishWordCourses,
    ...advancedEnglishCourses, ...linguifyCefrCourses, ...afterEnglishCourses];
  for (const course of courses) {
    await ensureOfficialCourse(prisma, course);
  }
  // Generated curriculum upgrades use new course codes so historical lesson
  // and challenge progress remains intact. Once the replacement exists, hide
  // every superseded path and detach it as a learner's active course.
  const staleCourses = await prisma.languageQuestCourse.findMany({
    where: {
      code: { in: [...RETIRED_OFFICIAL_COURSE_CODES] },
      published: true,
    },
    select: { id: true },
  });
  if (staleCourses.length) {
    const staleIds = staleCourses.map((course: any) => course.id);
    await prisma.$transaction([
      prisma.languageQuestCourse.updateMany({
        where: { id: { in: staleIds } },
        data: { published: false },
      }),
      prisma.languageQuestUserProgress.updateMany({
        where: { activeCourseId: { in: staleIds } },
        data: { activeCourseId: null },
      }),
    ]);
  }
}

// Official curricula are immutable for the lifetime of a deployed server.
// Seed/check them once per Prisma client instead of issuing one findUnique per
// built-in course on every public catalog or learner overview request. A failed
// attempt is evicted so a temporarily unavailable database can recover.
const officialCourseEnsurePromises = new WeakMap<object, Promise<void>>();
async function ensureOfficialCoursesOnce(prisma: any): Promise<void> {
  const existing = officialCourseEnsurePromises.get(prisma);
  if (existing) return existing;
  const pending = ensureOfficialCourses(prisma).catch((error) => {
    officialCourseEnsurePromises.delete(prisma);
    throw error;
  });
  officialCourseEnsurePromises.set(prisma, pending);
  return pending;
}

async function getProgress(prisma: any, userId: string): Promise<any> {
  let progress = await prisma.languageQuestUserProgress.upsert({
    where: { userId },
    update: {},
    create: { userId },
  });
  if (
    progress.updatedAt
    && languageQuestDayKey(progress.updatedAt) !== languageQuestDayKey(new Date())
    && progress.hearts < LANGUAGE_QUEST_MAX_HEARTS
  ) {
    progress = await prisma.languageQuestUserProgress.update({
      where: { userId },
      data: { hearts: LANGUAGE_QUEST_MAX_HEARTS },
    });
  }
  return progress;
}

function profileJson(progress: any) {
  return {
    hearts: progress.hearts,
    maxHearts: LANGUAGE_QUEST_MAX_HEARTS,
    points: progress.points,
    currentStreak: progress.currentStreak,
    bestStreak: progress.bestStreak,
    activeCourseId: progress.activeCourseId,
    rewards: languageQuestRewardProgress(progress.points),
  };
}

function surpriseCardCollectionJson(unlocks: readonly { cardId: string }[]) {
  const unlockedIds = unlocks
    .map((unlock) => unlock.cardId)
    .filter((id) => Boolean(languageQuestSurpriseCardById(id)));
  return {
    unlockedIds,
    unlockedCount: unlockedIds.length,
    totalCount: LANGUAGE_QUEST_SURPRISE_CARDS.length,
    complete: unlockedIds.length >= LANGUAGE_QUEST_SURPRISE_CARDS.length,
  };
}

// Walks a course's units/lessons in path order (mirroring the lock logic in
// GET /api/language-quest/courses/:id) to find the first lesson that's both
// unlocked and not yet fully completed. Powers the "resume where you left
// off" shortcut on the home page and course page, so learners with progress
// don't have to re-open the course path and hunt for where they stopped.
// Returns null once every lesson is complete (or the course has none).
export function nextIncompleteLessonId(units: any[], completed: Set<string>): string | null {
  let previousLessonComplete = true;
  for (const unit of units) {
    for (const lesson of unit.lessons) {
      const challengeIds = lesson.challenges.map((challenge: any) => challenge.id);
      // Draft/placeholder lessons have nothing a learner can complete. Skip
      // them without locking the next real lesson behind an impossible gate.
      if (challengeIds.length === 0) continue;
      const isComplete = challengeIds.length > 0 && challengeIds.every((id: string) => completed.has(id));
      const locked = !previousLessonComplete;
      previousLessonComplete = isComplete;
      if (!locked && !isComplete && challengeIds.length > 0) return lesson.id;
    }
  }
  return null;
}

async function missionSnapshot(prisma: any, userId: string, now = new Date()) {
  const periods = languageQuestPeriodBounds(now);
  const [events, claims] = await Promise.all([
    prisma.languageQuestXpEvent.findMany({
      where: {
        userId,
        occurredAt: { gte: periods.weekStart, lt: periods.weekEnd },
        source: { not: "MISSION_REWARD" },
      },
      select: { courseId: true, points: true, source: true, occurredAt: true },
    }),
    prisma.languageQuestMissionClaim.findMany({
      where: {
        userId,
        OR: [
          { periodKey: periods.dayKey },
          { periodKey: periods.weekKey },
        ],
      },
      select: { missionKey: true, periodKey: true },
    }),
  ]);
  const daily = events.filter((event: any) => event.occurredAt >= periods.dayStart);
  const claimedKeys = new Set<string>(
    claims.map((claim: any) => `${claim.missionKey}:${claim.periodKey}`),
  );
  return {
    periods,
    missions: languageQuestMissionProgress({
      dailyXp: daily.reduce((sum: number, event: any) => sum + event.points, 0),
      weeklyXp: events.reduce((sum: number, event: any) => sum + event.points, 0),
      weeklyCourseCount: new Set(events.map((event: any) => event.courseId).filter(Boolean)).size,
      dailyMasteryWins: daily.filter((event: any) => event.source === "MASTERY").length,
      claimedKeys,
      now,
    }),
  };
}

async function classroomChallengeProgress(
  prisma: any,
  challenge: any,
  knownMemberIds?: string[],
): Promise<number> {
  const memberIds = knownMemberIds ?? (await prisma.languageQuestClassroomMember.findMany({
    where: { classroomId: challenge.classroomId },
    select: { userId: true },
  })).map((member: any) => member.userId);
  if (memberIds.length === 0) return 0;
  const aggregate = await prisma.languageQuestXpEvent.aggregate({
    where: {
      userId: { in: memberIds },
      occurredAt: { gte: challenge.startsAt, lt: challenge.endsAt },
      source: { not: "MISSION_REWARD" },
      ...(challenge.classroom?.focusCourseId ? { courseId: challenge.classroom.focusCourseId } : {}),
    },
    _sum: { points: true },
  });
  return aggregate._sum.points || 0;
}

function databaseUnavailable(error: any): boolean {
  return error?.code === "P2021" || error?.code === "P2022";
}

function databaseError(res: express.Response, error: any): boolean {
  if (!databaseUnavailable(error)) return false;
  res.status(503).json({ error: "Learning Quest database tables are not ready — run `npx prisma migrate deploy` and restart the server." });
  return true;
}

async function lessonLockMessage(prisma: any, jwtUser: JwtPayload, lesson: any): Promise<string | null> {
  if (isManager(jwtUser.role)) return null;
  let previous = await prisma.languageQuestLesson.findFirst({
    where: {
      unitId: lesson.unitId,
      order: { lt: lesson.order },
      challenges: { some: {} },
    },
    orderBy: { order: "desc" },
    include: { challenges: { select: { id: true } } },
  });
  if (!previous) {
    const previousUnit = await prisma.languageQuestUnit.findFirst({
      where: {
        courseId: lesson.unit.courseId,
        order: { lt: lesson.unit.order },
        lessons: { some: { challenges: { some: {} } } },
      },
      orderBy: { order: "desc" },
      include: {
        lessons: {
          where: { challenges: { some: {} } },
          orderBy: { order: "desc" },
          take: 1,
          include: { challenges: { select: { id: true } } },
        },
      },
    });
    previous = previousUnit?.lessons[0] ?? null;
  }
  if (!previous) return null;
  const completed = await prisma.languageQuestChallengeProgress.count({
    where: { userId: jwtUser.userId, completed: true, challengeId: { in: previous.challenges.map((challenge: any) => challenge.id) } },
  });
  if (previous.challenges.length === 0 || completed !== previous.challenges.length) {
    return "Complete the previous lesson first";
  }
  return null;
}

function lessonPayload(lesson: any, progress: any, completedIds: Set<string>) {
  return {
    id: lesson.id, title: lesson.title, description: lesson.description, conceptIntro: lesson.conceptIntro,
    course: {
      id: lesson.unit.course.id,
      title: lesson.unit.course.title,
      language: lesson.unit.course.language,
      accentColor: lesson.unit.course.accentColor,
    },
    profile: profileJson(progress),
    revision: lesson.unit.course.updatedAt?.toISOString(),
    challenges: lesson.challenges.map((challenge: any) => ({
      id: challenge.id,
      type: challenge.type,
      question: languageQuestAssessmentPrompt(
        challenge.question,
        challenge.type,
        challenge.options.map((option: any) => option.text),
      ),
      listeningText: languageQuestListeningText(challenge, lesson.unit.course.language),
      explanation: challenge.explanation,
      hint: challenge.hint
        ? languageQuestAssessmentPrompt(
            challenge.hint,
            challenge.type,
            challenge.options.map((option: any) => option.text),
          )
        : challenge.hint,
      completed: completedIds.has(challenge.id),
      options: shuffle(challenge.options).map((option: any) => ({
        id: option.id, text: option.text, emoji: option.emoji, audioText: option.audioText,
        pinyin: languageQuestPinyin(option.text, lesson.unit.course.language),
      })),
    })),
    cards: lessonStudyCards(lesson.challenges, lesson.unit.course.language),
  };
}

function gradeLessonChallenge(challenge: any, body: any) {
  const optionId = text(body?.optionId, 100);
  const orderedOptionIds = Array.isArray(body?.orderedOptionIds)
    ? body.orderedOptionIds.filter((id: unknown): id is string => typeof id === "string")
    : null;
  const matchedPairs = Array.isArray(body?.matchedPairs)
    ? body.matchedPairs.filter(
        (pair: unknown): pair is [string, string] => Array.isArray(pair) && pair.length === 2 && pair.every((id) => typeof id === "string"),
      )
    : null;
  const typedAnswer = text(body?.typedAnswer, 500);
  let isCorrect: boolean;
  let correctOptionId: string;
  let correctAnswer: string;
  if (challenge.type === "REORDER") {
    const canonicalIds = challenge.options.map((option: any) => option.id);
    if (!isValidReorderSubmission(canonicalIds, orderedOptionIds)) {
      return { status: 400, error: "Place every tile before checking your answer" };
    }
    const optionTextById = new Map<string, string>(
      challenge.options.map((option: any): [string, string] => [option.id, option.text]),
    );
    isCorrect = reorderChallengeIsCorrect(canonicalIds, orderedOptionIds, optionTextById);
    correctOptionId = canonicalIds[0];
    correctAnswer = challenge.options.map((option: any) => option.text).join(" ");
  } else if (challenge.type === "MATCHING") {
    const canonicalIds = challenge.options.map((option: any) => option.id);
    if (!isValidMatchingSubmission(canonicalIds, matchedPairs)) {
      return { status: 400, error: "Connect every tile before checking your answer" };
    }
    isCorrect = matchingChallengeIsCorrect(canonicalIds, matchedPairs);
    correctOptionId = canonicalIds[0];
    correctAnswer = pairedMatchAnswerSummary(challenge.options);
  } else if (challenge.type === "DICTATION") {
    if (!typedAnswer) { return { status: 400, error: "Type what you heard" }; }
    const correctOption = challenge.options.find((option: any) => option.correct);
    if (!correctOption) { return { status: 409, error: "This challenge has no correct answer configured" }; }
    isCorrect = languageQuestAnswerMatches(typedAnswer, correctOption.text);
    correctOptionId = correctOption.id;
    correctAnswer = correctOption.text;
  } else {
    if (!optionId) { return { status: 400, error: "Choose an answer" }; }
    const selected = challenge.options.find((option: any) => option.id === optionId);
    if (!selected) { return { status: 400, error: "That answer does not belong to this challenge" }; }
    const correctOption = challenge.options.find((option: any) => option.correct);
    if (!correctOption) { return { status: 409, error: "This challenge has no correct answer configured" }; }
    isCorrect = Boolean(selected.correct);
    correctOptionId = correctOption.id;
    correctAnswer = correctOption.text;
  }
  return { correct: isCorrect, correctOptionId, correctAnswer };
}

function lessonStudyCards(challenges: any[], language: string) {
  if (!languageQuestCourseUsesStudyCards(language)) return [];
  return challenges.flatMap((challenge: any) => {
    if (!languageQuestChallengeSupportsStudyCard(challenge.type)) return [];
    const correct = challenge.options.find((option: any) => option.correct);
    if (!correct?.text?.trim()) return [];
    return [{
      id: challenge.id,
      prompt: challenge.question,
      practicePrompt: languageQuestPracticePrompt(challenge.question),
      text: correct.text,
      emoji: correct.emoji ?? null,
      audioText: correct.audioText ?? correct.text,
      pinyin: languageQuestPinyin(correct.text, language),
    }];
  });
}

async function languageQuestLearnedWordsSnapshot(prisma: any, userId: string, courseId?: string | null) {
  const progressRows = await prisma.languageQuestChallengeProgress.findMany({
    where: {
      userId,
      completed: true,
      ...(courseId ? { challenge: { lesson: { unit: { courseId } } } } : {}),
    },
    orderBy: [{ completedAt: "desc" }, { updatedAt: "desc" }],
    include: {
      challenge: {
        include: {
          options: { where: { correct: true }, orderBy: { order: "asc" } },
          lesson: {
            include: {
              unit: {
                include: {
                  course: {
                    select: {
                      id: true, title: true, language: true, imageEmoji: true, accentColor: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const wordsByKey = new Map<string, any>();
  for (const row of progressRows) {
    const challenge = row.challenge;
    if (!languageQuestChallengeSupportsStudyCard(challenge.type)) continue;
    const correct = challenge.options[0];
    const term = correct?.text?.trim();
    if (!term) continue;
    const course = challenge.lesson.unit.course;
    if (!languageQuestCourseUsesStudyCards(course.language)) continue;
    const key = languageQuestLearnedWordKey(course.id, term);
    const completedAt = row.completedAt || row.createdAt;
    const existing = wordsByKey.get(key);
    if (existing) {
      existing.attempts += row.attempts;
      existing.correctAttempts += row.correctAttempts;
      existing.wrongAttempts += row.wrongAttempts;
      existing.encounters += 1;
      if (completedAt < existing.firstLearnedAt) existing.firstLearnedAt = completedAt;
      if (row.lastAttemptAt > existing.lastPractisedAt) existing.lastPractisedAt = row.lastAttemptAt;
      continue;
    }
    wordsByKey.set(key, {
      id: key,
      challengeId: challenge.id,
      term,
      clue: languageQuestPracticePrompt(challenge.question),
      emoji: correct.emoji,
      audioText: correct.audioText || term,
      pinyin: languageQuestPinyin(term, course.language),
      course,
      unit: { id: challenge.lesson.unit.id, title: challenge.lesson.unit.title },
      lesson: { id: challenge.lesson.id, title: challenge.lesson.title },
      attempts: row.attempts,
      correctAttempts: row.correctAttempts,
      wrongAttempts: row.wrongAttempts,
      encounters: 1,
      firstLearnedAt: completedAt,
      lastPractisedAt: row.lastAttemptAt,
    });
  }

  const words = [...wordsByKey.values()]
    .map((word) => ({
      ...word,
      accuracyPercent: languageQuestLearnedWordAccuracy(word),
      status: languageQuestLearnedWordStatus(word),
    }))
    .sort((left, right) => right.lastPractisedAt.getTime() - left.lastPractisedAt.getTime());
  const courseBuckets = new Map<string, any>();
  for (const word of words) {
    const bucket = courseBuckets.get(word.course.id) ?? {
      ...word.course,
      wordCount: 0,
      reviewCount: 0,
      secureCount: 0,
    };
    bucket.wordCount += 1;
    if (word.status === "REVIEW") bucket.reviewCount += 1;
    if (word.status === "SECURE") bucket.secureCount += 1;
    courseBuckets.set(word.course.id, bucket);
  }
  return {
    words,
    courses: [...courseBuckets.values()].sort((left, right) => left.title.localeCompare(right.title)),
  };
}

export function shuffle<T>(items: T[]): T[] {
  const array = [...items];
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

export function canAttemptNewChallenge(hearts: number, alreadyCompleted: boolean): boolean {
  return hearts > 0 || alreadyCompleted;
}

export function registerLanguageQuestRoutes(deps: Deps): void {
  const { app, prisma, authMiddleware, createAuditLog, logger } = deps;
  const voiceService = languageQuestVoiceServiceFromEnv();
  // A dictation answer must never be embedded as browser speech text in a
  // monitored certificate exam. It is eligible only when the server can stream
  // protected audio; other objective question types remain available.
  const finalExamChallengeIsEligible = (challenge: any, language: string) =>
    languageQuestFinalExamTypeIsEligible(challenge.type, challenge.type === "DICTATION" && voiceService.canSynthesize(
      challenge.options?.find((option: any) => option.correct)?.text || "", language,
    ));
  const examChallengeSelection = {
    id: true,
    type: true,
    options: {
      where: { correct: true, challenge: { type: "DICTATION" } },
      select: { text: true, correct: true },
    },
  };
  const voiceLimiter = rateLimit({
    windowMs: 60_000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => String((req as any).user.userId),
    message: {
      error: "Please wait before requesting more lesson audio",
      code: "VOICE_RATE_LIMITED",
    },
  });

  // Public catalog intentionally exposes only published course marketing
  // details and counts. Lessons, answers, progress, and learner identities
  // remain behind signup and authentication.
  app.get("/api/language-quest/public/catalog", async (_req, res) => {
    try {
      await ensureOfficialCoursesOnce(prisma);
      const courses: any[] = await prisma.$queryRaw`
        SELECT
          c."id", c."code", c."title", c."description", c."language", c."category",
          c."imageEmoji", c."accentColor",
          COUNT(DISTINCT u."id")::int AS "unitCount",
          COUNT(DISTINCT l."id")::int AS "lessonCount",
          COUNT(DISTINCT ch."id")::int AS "challengeCount"
        FROM "LanguageQuestCourse" c
        LEFT JOIN "LanguageQuestUnit" u ON u."courseId" = c."id"
        LEFT JOIN "LanguageQuestLesson" l ON l."unitId" = u."id"
        LEFT JOIN "LanguageQuestChallenge" ch ON ch."lessonId" = l."id"
        WHERE c."published" = true
        GROUP BY c."id"
        ORDER BY c."createdAt" ASC, c."title" ASC
      `;
      res.json({
        courses: courses.map((course: any) => ({
          id: course.id,
          code: course.code,
          title: course.title,
          description: course.description,
          language: course.language,
          category: course.category,
          imageEmoji: course.imageEmoji,
          accentColor: course.accentColor,
          unitCount: course.unitCount,
          lessonCount: course.lessonCount,
          challengeCount: course.challengeCount,
        })),
      });
    } catch (error) {
      logger.error("Error loading the public Learning Quest catalog:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load the course catalog" });
    }
  });

  app.get("/api/language-quest/voice", authMiddleware, (_req, res) => {
    res.json({
      provider: voiceService.enabled ? voiceService.provider : "browser",
      enabled: voiceService.enabled,
      model: voiceService.enabled ? voiceService.model : null,
    });
  });

  app.post("/api/language-quest/voice", authMiddleware, voiceLimiter, async (req, res) => {
    const text = normalizeLanguageQuestSpeechText(req.body?.text);
    const language = typeof req.body?.language === "string" ? req.body.language : "";
    if (!text) {
      res.status(422).json({
        error: `Voice text must contain 1-${LANGUAGE_QUEST_VOICE_MAX_TEXT_LENGTH} characters`,
        code: "INVALID_VOICE_TEXT",
      });
      return;
    }
    if (!voiceService.supportsLanguage(language)) {
      res.status(422).json({
        error: "This course language uses the browser voice",
        code: "VOICE_LANGUAGE_UNSUPPORTED",
      });
      return;
    }
    if (!voiceService.enabled) {
      res.status(503).json({
        error: "Course audio is unavailable; use the browser voice",
        code: "VOICE_PROVIDER_UNAVAILABLE",
      });
      return;
    }
    try {
      const audio = await voiceService.synthesize(text, language);
      res.setHeader("X-Voice-Provider", audio.provider || "kokoro");
      res.setHeader("Content-Type", audio.contentType);
      res.setHeader("Content-Length", String(audio.data.length));
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.send(audio.data);
    } catch (error) {
      logger.warn?.("Learning Quest audio playback failed:", error);
      res.status(503).json({
        error: "Course audio could not be played; use the browser voice",
        code: "VOICE_PROVIDER_UNAVAILABLE",
      });
    }
  });

  app.get("/api/language-quest/profile", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const user = await prisma.user.findUnique({
        where: { id: jwtUser.userId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          isExternalLearner: true,
          languageQuestAvatar: true,
          languageQuestBio: true,
          languageQuestProgress: true,
          languageQuestSurpriseCards: {
            orderBy: { unlockedAt: "desc" },
            select: { cardId: true },
          },
          languageQuestMemberships: {
            orderBy: { joinedAt: "desc" },
            include: {
              classroom: {
                include: {
                  teacher: { select: { firstName: true, lastName: true } },
                  focusCourse: { select: { id: true, title: true, imageEmoji: true } },
                },
              },
            },
          },
        },
      } as any);
      if (!user) { res.status(404).json({ error: "Learner profile not found" }); return; }
      res.json({
        id: user.id,
        name: `${user.firstName} ${user.lastName}`.trim(),
        email: user.email,
        isExternalLearner: Boolean(user.isExternalLearner),
        avatarId: user.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
        bio: user.languageQuestBio || "",
        profile: profileJson(user.languageQuestProgress || await getProgress(prisma, jwtUser.userId)),
        surpriseCards: surpriseCardCollectionJson(user.languageQuestSurpriseCards),
        classrooms: user.languageQuestMemberships.map((membership: any) => ({
          id: membership.classroom.id,
          name: membership.classroom.name,
          active: membership.classroom.active,
          joinedAt: membership.joinedAt,
          teacherName: `${membership.classroom.teacher.firstName} ${membership.classroom.teacher.lastName}`.trim(),
          focusCourse: membership.classroom.focusCourse,
        })),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest learner profile:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load your learner profile" });
    }
  });

  app.get("/api/language-quest/profiles/:userId", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const target = await prisma.user.findFirst({
        where: {
          id: req.params.userId,
          ...languageQuestGlobalLeaderboardWhere(),
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          createdAt: true,
          languageQuestAvatar: true,
          languageQuestBio: true,
          languageQuestProgress: {
            include: {
              activeCourse: {
                select: {
                  id: true,
                  title: true,
                  language: true,
                  category: true,
                  imageEmoji: true,
                  accentColor: true,
                },
              },
            },
          },
        },
      } as any);
      if (!target) { res.status(404).json({ error: "Learner profile not found" }); return; }

      const [targetFollowing, targetFollowers] = await Promise.all([
        (prisma as any).languageQuestFollow.findMany({
          where: { followerId: target.id },
          select: { followingId: true },
        }),
        (prisma as any).languageQuestFollow.findMany({
          where: { followingId: target.id },
          select: { followerId: true },
        }),
      ]);
      const targetFollowingIds = new Set(targetFollowing.map((row: any) => row.followingId));
      const targetFollowerIds = new Set(targetFollowers.map((row: any) => row.followerId));
      const relationship = languageQuestRelationship(
        targetFollowerIds.has(jwtUser.userId),
        targetFollowingIds.has(jwtUser.userId),
        target.id === jwtUser.userId,
      );
      const progress = target.languageQuestProgress || await getProgress(prisma, target.id);
      const friendsCount = [...targetFollowingIds].filter((userId) => targetFollowerIds.has(userId)).length;

      res.json({
        id: target.id,
        name: `${target.firstName} ${target.lastName}`.trim(),
        avatarId: target.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
        bio: target.languageQuestBio || "",
        joinedAt: target.createdAt,
        relationship,
        friendsCount,
        profile: profileJson(progress),
        activeCourse: languageQuestFriendCourseIsVisible(relationship)
          ? progress.activeCourse || null
          : null,
        courseVisible: languageQuestFriendCourseIsVisible(relationship),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest public learner profile:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load this learner profile" });
    }
  });

  app.patch("/api/language-quest/profile", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const avatarId = req.body?.avatarId;
    const bio = text(req.body?.bio, 240);
    if (!isLanguageQuestAvatarId(avatarId)) {
      res.status(400).json({ error: "Choose one of the available Learning Quest avatars" });
      return;
    }
    try {
      const user = await prisma.user.update({
        where: { id: jwtUser.userId },
        data: { languageQuestAvatar: avatarId, languageQuestBio: bio || null },
        select: { languageQuestAvatar: true, languageQuestBio: true },
      } as any);
      res.json({ avatarId: user.languageQuestAvatar, bio: user.languageQuestBio || "" });
    } catch (error) {
      logger.error("Error updating Learning Quest learner profile:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to save your learner profile" });
    }
  });

  app.post("/api/language-quest/profile/classrooms", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const joinCode = normalizeLanguageQuestClassroomCode(req.body?.joinCode);
    if (!joinCode) { res.status(400).json({ error: "Enter the classroom join code" }); return; }
    try {
      const classroom = await prisma.languageQuestClassroom.findUnique({
        where: { joinCode },
        include: {
          teacher: { select: { firstName: true, lastName: true } },
          focusCourse: { select: { id: true, title: true, imageEmoji: true, published: true } },
        },
      });
      if (!classroom) {
        res.status(404).json({ error: "That classroom code is not active" });
        return;
      }
      const existingMembership = await prisma.languageQuestClassroomMember.findUnique({
        where: { classroomId_userId: { classroomId: classroom.id, userId: jwtUser.userId } },
        select: { id: true },
      });
      if (!canJoinLanguageQuestClassroom(classroom.active, Boolean(existingMembership))) {
        res.status(404).json({ error: "That classroom code is not active" });
        return;
      }
      await prisma.languageQuestClassroomMember.upsert({
        where: { classroomId_userId: { classroomId: classroom.id, userId: jwtUser.userId } },
        update: {},
        create: { classroomId: classroom.id, userId: jwtUser.userId },
      });
      res.status(existingMembership ? 200 : 201).json({
        id: classroom.id,
        name: classroom.name,
        active: classroom.active,
        teacherName: `${classroom.teacher.firstName} ${classroom.teacher.lastName}`.trim(),
        focusCourse: classroom.focusCourse,
        alreadyMember: Boolean(existingMembership),
      });
    } catch (error) {
      logger.error("Error joining Learning Quest classroom:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to join that classroom" });
    }
  });

  app.delete("/api/language-quest/profile/classrooms/:id", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      await prisma.languageQuestClassroomMember.deleteMany({
        where: { classroomId: req.params.id, userId: jwtUser.userId },
      });
      res.json({ success: true });
    } catch (error) {
      logger.error("Error leaving Learning Quest classroom:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to leave that classroom" });
    }
  });

  app.get("/api/language-quest/overview", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      await ensureOfficialCoursesOnce(prisma);
      await prisma.languageQuestFinalExamAttempt.updateMany({
        where: { userId: jwtUser.userId, status: "IN_PROGRESS", expiresAt: { lte: new Date() } },
        data: { status: "EXPIRED", submittedAt: new Date() },
      });
      const now = new Date();
      const { dayStart, dayEnd } = languageQuestPeriodBounds(now);
      const reviewScope = { userId: jwtUser.userId, challenge: { lesson: { unit: { course: { published: true } } } } };
      const [progress, courses, completedRows, surpriseCardUnlocks, finalExamAttempts, due, weak, reviews] = await Promise.all([
        getProgress(prisma, jwtUser.userId),
        prisma.languageQuestCourse.findMany({
          where: { published: true },
          orderBy: [{ createdAt: "asc" }, { title: "asc" }],
          include: {
            units: {
              orderBy: { order: "asc" },
              select: {
                lessons: {
                  orderBy: { order: "asc" },
                  select: { id: true, challenges: { select: examChallengeSelection } },
                },
              },
            },
          },
        }),
        prisma.languageQuestChallengeProgress.findMany({
          where: { userId: jwtUser.userId, completed: true },
          select: { challengeId: true, completedAt: true },
        }),
        prisma.languageQuestSurpriseCardUnlock.findMany({
          where: { userId: jwtUser.userId },
          orderBy: { unlockedAt: "desc" },
          select: { cardId: true },
        }),
        prisma.languageQuestFinalExamAttempt.findMany({
          where: { userId: jwtUser.userId },
          orderBy: { createdAt: "desc" },
          select: {
            courseId: true, courseUpdatedAt: true, status: true, scorePercent: true, submittedAt: true,
            createdAt: true, updatedAt: true,
          },
        }),
        prisma.languageQuestMasteryProgress.count({ where: {
          ...reviewScope, dueAt: { lte: now }, OR: [{ lastReviewedAt: null }, { lastReviewedAt: { lt: dayStart } }],
        } }),
        prisma.languageQuestMasteryProgress.count({ where: {
          ...reviewScope, AND: [
            { OR: [{ wrongReviews: { gt: 0 } }, { recentAccuracy: { lt: 0.8 } }] },
            { OR: [{ lastReviewedAt: null }, { lastReviewedAt: { lt: dayStart } }] },
          ],
        } }),
        prisma.languageQuestMasteryProgress.count({ where: { ...reviewScope, lastReviewedAt: { gte: dayStart, lt: dayEnd } } }),
      ]);
      const completed = new Set<string>(completedRows.map((row: any) => row.challengeId));
      const finalExamsByCourse = new Map<string, any[]>();
      for (const attempt of finalExamAttempts) {
        const attempts = finalExamsByCourse.get(attempt.courseId) ?? [];
        attempts.push(attempt);
        finalExamsByCourse.set(attempt.courseId, attempts);
      }
      res.json({
        studyActivity: {
          day: languageQuestDayKey(now), due, weak, reviews,
          newAnswers: completedRows.filter((row: any) => row.completedAt && row.completedAt >= dayStart && row.completedAt < dayEnd).length,
        },
        profile: profileJson(progress),
        surpriseCards: surpriseCardCollectionJson(surpriseCardUnlocks),
        canManage: isManager(jwtUser.role),
        courses: courses.map((course: any) => {
          const challengeIds = course.units.flatMap((unit: any) => unit.lessons.flatMap((lesson: any) => lesson.challenges.map((challenge: any) => challenge.id)));
          const examEligibleChallenges = course.units.flatMap((unit: any) => unit.lessons.flatMap((lesson: any) => lesson.challenges))
            .filter((challenge: any) => finalExamChallengeIsEligible(challenge, course.language));
          const completedChallenges = challengeIds.filter((id: string) => completed.has(id)).length;
          const lessonCount = course.units.reduce((sum: number, unit: any) => sum + unit.lessons.length, 0);
          const courseCompleted = challengeIds.length > 0 && completedChallenges === challengeIds.length;
          const courseExamAttempts = finalExamsByCourse.get(course.id) ?? [];
          const currentVersionAttempts = courseExamAttempts.filter(
            (attempt: any) => attempt.courseUpdatedAt.getTime() === course.updatedAt.getTime(),
          );
          const passedExam = currentVersionAttempts.find((attempt: any) => attempt.status === "PASSED") ?? null;
          const bestScorePercent = currentVersionAttempts.reduce(
            (best: number | null, attempt: any) => attempt.scorePercent === null ? best : Math.max(best ?? 0, attempt.scorePercent),
            null,
          );
          return {
            id: course.id, code: course.code, title: course.title, description: course.description,
            language: course.language, category: course.category,
            imageEmoji: course.imageEmoji, accentColor: course.accentColor,
            unitCount: course.units.length, lessonCount, challengeCount: challengeIds.length,
            completedChallenges,
            progressPercent: challengeIds.length ? Math.round((completedChallenges / challengeIds.length) * 100) : 0,
            // Exact match, not the rounded progressPercent: on a large course
            // (e.g. the Mandarin Complete Course has 1,870 challenges),
            // Math.round((completedChallenges / challengeIds.length) * 100)
            // can already read 100 with up to ~9 challenges still unfinished.
            // Certificate eligibility and any other "is this course done"
            // check should use this, not progressPercent === 100.
            completed: courseCompleted,
            certificateEligible: courseCompleted && Boolean(passedExam),
            finalExam: {
              available: examEligibleChallenges.length >= LANGUAGE_QUEST_FINAL_EXAM_MIN_QUESTIONS,
              eligibleQuestionCount: examEligibleChallenges.length,
              minQuestions: LANGUAGE_QUEST_FINAL_EXAM_MIN_QUESTIONS,
              ...finalExamSettings(course, examEligibleChallenges.length),
              passPercent: Math.round(LANGUAGE_QUEST_FINAL_EXAM_PASS_RATIO * 100),
              passed: Boolean(passedExam),
              bestScorePercent,
              passedAt: passedExam?.submittedAt ?? null,
            },
            nextLessonId: nextIncompleteLessonId(course.units, completed),
          };
        }),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest overview:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load Learning Quest" });
    }
  });

  app.get("/api/language-quest/learned-words", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const requestedLearnerId = text(req.query.learnerId, 100);
    const classroomId = text(req.query.classroomId, 100);
    const requestedCourseId = text(req.query.courseId, 100);
    const query = text(req.query.q, 100).toLocaleLowerCase();
    const requestedStatus = text(req.query.status, 20).toUpperCase();
    const status = isLanguageQuestLearnedWordStatus(requestedStatus) ? requestedStatus : null;
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const pageSize = Math.min(100, Math.max(12, Math.floor(Number(req.query.pageSize) || 48)));
    const learnerId = requestedLearnerId || jwtUser.userId;
    const viewingAnotherLearner = learnerId !== jwtUser.userId;

    try {
      let classroomScope: any = null;
      let forcedCourseId: string | null = null;
      if (viewingAnotherLearner) {
        if (!isManager(jwtUser.role)) {
          res.status(403).json({ error: "You can only view your own learned words" });
          return;
        }
        if (!classroomId) {
          res.status(400).json({ error: "Choose a classroom before reviewing a learner's words" });
          return;
        }
        classroomScope = await prisma.languageQuestClassroom.findFirst({
          where: {
            id: classroomId,
            ...(jwtUser.role === "ADMIN" ? {} : { teacherId: jwtUser.userId }),
            members: { some: { userId: learnerId } },
          },
          select: {
            id: true,
            name: true,
            focusCourse: {
              select: { id: true, title: true, language: true, imageEmoji: true, accentColor: true },
            },
          },
        });
        if (!classroomScope) {
          res.status(403).json({ error: "This learner is not in a classroom you can review" });
          return;
        }
        if (!classroomScope.focusCourse) {
          res.status(409).json({ error: "Assign a focus course before reviewing learned words" });
          return;
        }
        // Teacher visibility remains limited to the course explicitly assigned
        // to this classroom; joining one class never exposes unrelated study.
        forcedCourseId = classroomScope.focusCourse.id;
      }

      const learner = await prisma.user.findUnique({
        where: { id: learnerId },
        select: { id: true, firstName: true, lastName: true, languageQuestAvatar: true, isActive: true },
      });
      if (!learner) { res.status(404).json({ error: "Learner not found" }); return; }

      const snapshot = await languageQuestLearnedWordsSnapshot(prisma, learnerId, forcedCourseId);
      const selectedCourseId = forcedCourseId || requestedCourseId || null;
      const filtered = snapshot.words.filter((word: any) => {
        if (selectedCourseId && word.course.id !== selectedCourseId) return false;
        if (status && word.status !== status) return false;
        if (!query) return true;
        return [word.term, word.clue, word.course.title, word.unit.title, word.lesson.title]
          .some((value) => value.toLocaleLowerCase().includes(query));
      });
      const offset = (page - 1) * pageSize;
      const scopedWords = selectedCourseId
        ? snapshot.words.filter((word: any) => word.course.id === selectedCourseId)
        : snapshot.words;
      res.json({
        viewerMode: viewingAnotherLearner ? "TEACHER" : "SELF",
        learner: {
          id: learner.id,
          name: `${learner.firstName} ${learner.lastName}`.trim(),
          avatarId: learner.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
          active: learner.isActive,
        },
        classroom: classroomScope ? {
          id: classroomScope.id,
          name: classroomScope.name,
          focusCourse: classroomScope.focusCourse,
        } : null,
        selection: { courseId: selectedCourseId, status, query },
        summary: {
          totalWords: scopedWords.length,
          secureWords: scopedWords.filter((word: any) => word.status === "SECURE").length,
          reviewWords: scopedWords.filter((word: any) => word.status === "REVIEW").length,
          learningWords: scopedWords.filter((word: any) => word.status === "LEARNING").length,
        },
        courses: snapshot.courses,
        words: filtered.slice(offset, offset + pageSize),
        pagination: {
          page,
          pageSize,
          total: filtered.length,
          totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
        },
      });
    } catch (error) {
      logger.error("Error loading Learning Quest learned words:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load learned words" });
    }
  });

  app.post("/api/language-quest/heart-refill/start", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      await ensureOfficialCoursesOnce(prisma);
      const progress = await getProgress(prisma, jwtUser.userId);
      if (progress.hearts >= LANGUAGE_QUEST_MAX_HEARTS) {
        res.status(409).json({
          error: "Your hearts are already full. Come back after a challenging lesson.",
          code: "HEARTS_FULL",
          profile: profileJson(progress),
        });
        return;
      }

      const challengeInclude = {
        options: { orderBy: { order: "asc" } },
        lesson: {
          include: {
            unit: { include: { course: { select: { id: true, language: true, published: true } } } },
          },
        },
      } as const;
      const eligibleWhere = {
        type: { in: [...LANGUAGE_QUEST_HEART_REFILL_TYPES] },
        lesson: { unit: { course: { published: true } } },
      };
      // Prefer material the learner has already cleared. If their history is
      // still small, fill the deck from published course questions so even a
      // new learner who loses their first hearts has a route back into play.
      const completed = await prisma.languageQuestChallenge.findMany({
        where: {
          ...eligibleWhere,
          progress: { some: { userId: jwtUser.userId, completed: true } },
        },
        include: challengeInclude,
        take: 80,
      });
      let candidates = shuffle(completed).filter(
        (challenge: any) => challenge.options.length >= 2
          && challenge.options.filter((option: any) => option.correct).length === 1,
      );
      if (candidates.length < LANGUAGE_QUEST_HEART_REFILL_MAX_QUESTIONS) {
        const fallback = await prisma.languageQuestChallenge.findMany({
          where: {
            ...eligibleWhere,
            id: { notIn: candidates.map((challenge: any) => challenge.id) },
          },
          include: challengeInclude,
          take: 120,
        });
        candidates = [
          ...candidates,
          ...shuffle(fallback).filter(
            (challenge: any) => challenge.options.length >= 2
              && challenge.options.filter((option: any) => option.correct).length === 1,
          ),
        ];
      }
      const deck = shuffle(candidates).slice(0, LANGUAGE_QUEST_HEART_REFILL_MAX_QUESTIONS);
      if (deck.length < LANGUAGE_QUEST_HEART_REFILL_MIN_QUESTIONS) {
        res.status(409).json({ error: "There are not enough published quiz questions to run a heart refill yet." });
        return;
      }

      const attempt = await prisma.languageQuestHeartRefillAttempt.create({
        data: {
          userId: jwtUser.userId,
          challengeIds: deck.map((challenge: any) => challenge.id),
          expiresAt: new Date(Date.now() + LANGUAGE_QUEST_HEART_REFILL_ATTEMPT_MINUTES * 60_000),
        },
        select: { id: true, expiresAt: true },
      });
      res.status(201).json({
        attemptId: attempt.id,
        expiresAt: attempt.expiresAt,
        passRatio: LANGUAGE_QUEST_HEART_REFILL_PASS_RATIO,
        requiredCorrect: languageQuestHeartRefillRequiredCorrect(deck.length),
        profile: profileJson(progress),
        cards: deck.map((challenge: any) => {
          const language = challenge.lesson.unit.course.language;
          return {
            challengeId: challenge.id,
            question: languageQuestPracticePrompt(challenge.question),
            language,
            options: shuffle(challenge.options).map((option: any) => ({
              id: option.id,
              text: option.text,
              emoji: option.emoji,
              audioText: option.audioText,
              pinyin: languageQuestPinyin(option.text, language),
            })),
          };
        }),
      });
    } catch (error) {
      logger.error("Error starting Learning Quest heart refill:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to start a heart refill quiz" });
    }
  });

  app.post("/api/language-quest/heart-refill/finish", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const attemptId = text(req.body?.attemptId, 100);
    const submitted = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const answers = submitted
      .filter((entry: any) => entry && typeof entry.challengeId === "string")
      .map((entry: any) => ({
        challengeId: entry.challengeId,
        optionId: typeof entry.optionId === "string" ? entry.optionId : null,
      }));
    if (!attemptId || answers.length < LANGUAGE_QUEST_HEART_REFILL_MIN_QUESTIONS || answers.length > LANGUAGE_QUEST_HEART_REFILL_MAX_QUESTIONS) {
      res.status(400).json({ error: "Answer every refill question before finishing" });
      return;
    }

    const now = new Date();
    try {
      const attempt = await prisma.languageQuestHeartRefillAttempt.findFirst({
        where: { id: attemptId, userId: jwtUser.userId, consumedAt: null, expiresAt: { gt: now } },
      });
      const deckChallengeIds = Array.isArray(attempt?.challengeIds)
        ? attempt.challengeIds.filter((id: unknown): id is string => typeof id === "string")
        : [];
      if (!attempt || !languageQuestHeartRefillSubmissionMatchesDeck(deckChallengeIds, answers.map((answer: any) => answer.challengeId))) {
        res.status(409).json({ error: "This refill quiz expired or its question set changed. Start a new quiz." });
        return;
      }

      const storedChallenges = await prisma.languageQuestChallenge.findMany({
        where: { id: { in: deckChallengeIds } },
        include: { options: { orderBy: { order: "asc" } } },
      });
      const challengeById = new Map(storedChallenges.map((challenge: any) => [challenge.id, challenge]));
      const deckChallenges = deckChallengeIds.map((id) => challengeById.get(id)).filter(Boolean);
      if (deckChallenges.length !== deckChallengeIds.length) {
        res.status(409).json({ error: "One of these questions is no longer available. Start a new quiz." });
        return;
      }
      const answerKey = deckChallenges.map((challenge: any) => {
        const correct = challenge.options.find((option: any) => option.correct);
        return { challengeId: challenge.id, correctOptionId: correct?.id ?? "", correctAnswer: correct?.text ?? "" };
      });
      if (answerKey.some((entry: any) => !entry.correctOptionId)) {
        res.status(409).json({ error: "One of these questions no longer has an answer. Start a new quiz." });
        return;
      }
      const outcome = bossBattleResult(answers, answerKey, {
        minQuestions: deckChallengeIds.length,
        passRatio: LANGUAGE_QUEST_HEART_REFILL_PASS_RATIO,
      });
      const passed = languageQuestHeartRefillPassed(outcome.correctCount, outcome.total);
      const periods = languageQuestPeriodBounds(now);

      await prisma.languageQuestUserProgress.upsert({
        where: { userId: jwtUser.userId }, update: {}, create: { userId: jwtUser.userId },
      });
      const reward = await prisma.$transaction(async (tx: any) => {
        const consumed = await tx.languageQuestHeartRefillAttempt.updateMany({
          where: { id: attempt.id, userId: jwtUser.userId, consumedAt: null, expiresAt: { gt: now } },
          data: { consumedAt: now },
        });
        if (consumed.count !== 1) return null;

        const rows: any[] = await tx.$queryRaw`
          SELECT * FROM "LanguageQuestUserProgress" WHERE "userId" = ${jwtUser.userId} FOR UPDATE
        `;
        const before = rows[0];
        const heartAdded = passed && before.hearts < LANGUAGE_QUEST_MAX_HEARTS;
        const updated = heartAdded
          ? await tx.languageQuestUserProgress.update({
            where: { userId: jwtUser.userId },
            data: { hearts: { increment: 1 } },
          })
          : before;

        let surpriseCard = null;
        if (heartAdded) {
          const alreadyAwardedToday = await tx.languageQuestSurpriseCardUnlock.findUnique({
            where: {
              userId_source_dayKey: {
                userId: jwtUser.userId,
                source: "HEART_REFILL",
                dayKey: periods.dayKey,
              },
            },
            select: { id: true },
          });
          if (!alreadyAwardedToday) {
            const owned = await tx.languageQuestSurpriseCardUnlock.findMany({
              where: { userId: jwtUser.userId },
              select: { cardId: true },
            });
            surpriseCard = nextLanguageQuestSurpriseCard(new Set(owned.map((entry: any) => entry.cardId)));
            if (surpriseCard) {
              await tx.languageQuestSurpriseCardUnlock.create({
                data: {
                  userId: jwtUser.userId,
                  cardId: surpriseCard.id,
                  source: "HEART_REFILL",
                  dayKey: periods.dayKey,
                  unlockedAt: now,
                },
              });
            }
          }
        }
        const unlocks = await tx.languageQuestSurpriseCardUnlock.findMany({
          where: { userId: jwtUser.userId },
          orderBy: { unlockedAt: "desc" },
          select: { cardId: true },
        });
        return {
          heartAdded,
          profile: profileJson(updated),
          surpriseCard,
          surpriseCards: surpriseCardCollectionJson(unlocks),
        };
      });
      if (!reward) {
        res.status(409).json({ error: "This refill quiz was already finished. Start a new quiz." });
        return;
      }
      res.json({
        ...outcome,
        passed,
        requiredCorrect: languageQuestHeartRefillRequiredCorrect(outcome.total),
        ...reward,
      });
    } catch (error) {
      logger.error("Error finishing Learning Quest heart refill:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to finish the heart refill quiz" });
    }
  });

  app.get("/api/language-quest/courses/:id", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const course = await prisma.languageQuestCourse.findUnique({
        where: { id: req.params.id },
        include: {
          units: {
            orderBy: { order: "asc" },
            include: {
              lessons: {
                orderBy: { order: "asc" },
                select: { id: true, title: true, description: true, challenges: { orderBy: { order: "asc" }, select: examChallengeSelection } },
              },
            },
          },
        },
      });
      if (!course || !(await canAccessLanguageQuestCourse(prisma, jwtUser, course))) { res.status(404).json({ error: "Course not found" }); return; }
      const completedRows = await prisma.languageQuestChallengeProgress.findMany({
        where: { userId: jwtUser.userId, completed: true, challenge: { lesson: { unit: { courseId: course.id } } } },
        select: { challengeId: true },
      });
      const completed = new Set<string>(completedRows.map((row: any) => row.challengeId));
      let previousLessonComplete = true;
      let completedLessons = 0;
      let nextLessonId: string | null = null;
      const challenges = course.units.flatMap((unit: any) => unit.lessons.flatMap((lesson: any) => lesson.challenges));
      const units = course.units.map((unit: any) => ({
        id: unit.id,
        title: unit.title,
        description: unit.description,
        lessons: unit.lessons.map((lesson: any) => {
          const available = lesson.challenges.length > 0;
          const completedChallenges = lesson.challenges.filter((challenge: any) => completed.has(challenge.id)).length;
          const isComplete = available && completedChallenges === lesson.challenges.length;
          const locked = !available || !previousLessonComplete;
          // Empty placeholder lessons are not learnable and must not block the
          // next lesson that actually has challenges.
          if (available) previousLessonComplete = isComplete;
          if (isComplete) completedLessons += 1;
          // First unlocked, unfinished lesson with content -- the "resume
          // where you left off" target shown at the top of the course page.
          if (!nextLessonId && !locked && !isComplete && lesson.challenges.length > 0) nextLessonId = lesson.id;
          return {
            id: lesson.id, title: lesson.title, description: lesson.description,
            challengeCount: lesson.challenges.length, completedChallenges, completed: isComplete, locked, available,
          };
        }),
      }));
      await getProgress(prisma, jwtUser.userId);
      await prisma.languageQuestUserProgress.upsert({
        where: { userId: jwtUser.userId },
        update: { activeCourseId: course.id },
        create: { userId: jwtUser.userId, activeCourseId: course.id },
      });
      await prisma.languageQuestFinalExamAttempt.updateMany({
        where: { userId: jwtUser.userId, courseId: course.id, status: "IN_PROGRESS", expiresAt: { lte: new Date() } },
        data: { status: "EXPIRED", submittedAt: new Date() },
      });
      const finalExamAttempts = await prisma.languageQuestFinalExamAttempt.findMany({
        where: { userId: jwtUser.userId, courseId: course.id },
        orderBy: { createdAt: "desc" },
        select: {
          id: true, courseUpdatedAt: true, status: true, scorePercent: true, correctCount: true, totalQuestions: true,
          expiresAt: true, submittedAt: true, createdAt: true, updatedAt: true, violationReason: true,
        },
      });
      const examEligibleChallenges = challenges.filter((challenge: any) => finalExamChallengeIsEligible(challenge, course.language));
      const currentVersionExamAttempts = finalExamAttempts.filter(
        (attempt: any) => attempt.courseUpdatedAt.getTime() === course.updatedAt.getTime(),
      );
      const passedExam = currentVersionExamAttempts.find((attempt: any) => attempt.status === "PASSED") ?? null;
      const latestExam = currentVersionExamAttempts[0] ?? null;
      const retryAt = languageQuestFinalExamRetryAt(latestExam);
      const courseCompleted = challenges.length > 0 && challenges.every((challenge: any) => completed.has(challenge.id));
      res.json({
        id: course.id, title: course.title, description: course.description,
        language: course.language, category: course.category,
        imageEmoji: course.imageEmoji, accentColor: course.accentColor, units,
        completedLessons,
        totalLessons: units.reduce(
          (sum: number, unit: any) => sum + unit.lessons.filter((lesson: any) => lesson.available).length,
          0,
        ),
        nextLessonId,
        bossBattle: languageQuestBossBattleStatus(challenges, completed),
        finalExam: {
          available: examEligibleChallenges.length >= LANGUAGE_QUEST_FINAL_EXAM_MIN_QUESTIONS,
          unlocked: courseCompleted,
          eligibleQuestionCount: examEligibleChallenges.length,
          minQuestions: LANGUAGE_QUEST_FINAL_EXAM_MIN_QUESTIONS,
          ...finalExamSettings(course, examEligibleChallenges.length),
          passPercent: Math.round(LANGUAGE_QUEST_FINAL_EXAM_PASS_RATIO * 100),
          passed: Boolean(passedExam),
          certificateEligible: courseCompleted && Boolean(passedExam),
          passedAt: passedExam?.submittedAt ?? null,
          bestScorePercent: currentVersionExamAttempts.reduce(
            (best: number | null, attempt: any) => attempt.scorePercent === null ? best : Math.max(best ?? 0, attempt.scorePercent),
            null,
          ),
          latestAttempt: latestExam ? {
            status: latestExam.status,
            scorePercent: latestExam.scorePercent,
            submittedAt: latestExam.submittedAt,
            violationReason: latestExam.violationReason,
          } : null,
          retryAt: retryAt && retryAt > new Date() ? retryAt : null,
        },
      });
    } catch (error) {
      logger.error("Error loading Learning Quest course:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load the course" });
    }
  });

  // A certificate exam is intentionally separate from the replayable Boss
  // Battle. It creates an auditable one-time deck, reveals no correctness
  // during the attempt, and is the only server-side certificate gate.
  app.post("/api/language-quest/courses/:id/final-exam/start", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const now = new Date();
    try {
      const course = await prisma.languageQuestCourse.findUnique({
        where: { id: req.params.id },
        include: {
          units: {
            orderBy: { order: "asc" },
            include: {
              lessons: {
                orderBy: { order: "asc" },
                include: { challenges: { orderBy: { order: "asc" }, include: { options: { orderBy: { order: "asc" } } } } },
              },
            },
          },
        },
      });
      if (!course || !(await canAccessLanguageQuestCourse(prisma, jwtUser, course))) {
        res.status(404).json({ error: "Course not found" });
        return;
      }

      const challenges = course.units.flatMap((unit: any) => unit.lessons.flatMap((lesson: any) => lesson.challenges));
      const completedRows = await prisma.languageQuestChallengeProgress.findMany({
        where: { userId: jwtUser.userId, completed: true, challengeId: { in: challenges.map((challenge: any) => challenge.id) } },
        select: { challengeId: true },
      });
      const completedIds = new Set(completedRows.map((row: any) => row.challengeId));
      if (challenges.length === 0 || !challenges.every((challenge: any) => completedIds.has(challenge.id))) {
        res.status(403).json({ error: "Finish every practice in this course before taking the final exam." });
        return;
      }

      await prisma.languageQuestFinalExamAttempt.updateMany({
        where: { userId: jwtUser.userId, courseId: course.id, status: "IN_PROGRESS", expiresAt: { lte: now } },
        data: { status: "EXPIRED", submittedAt: now },
      });
      await prisma.languageQuestFinalExamAttempt.updateMany({
        where: {
          userId: jwtUser.userId, courseId: course.id, status: "IN_PROGRESS",
          courseUpdatedAt: { not: course.updatedAt },
        },
        data: { status: "TERMINATED", submittedAt: now, violationReason: "COURSE_CHANGED" },
      });
      const activeAttempt = await prisma.languageQuestFinalExamAttempt.findFirst({
        where: {
          userId: jwtUser.userId, courseId: course.id, courseUpdatedAt: course.updatedAt,
          status: "IN_PROGRESS", expiresAt: { gt: now },
        },
        select: { id: true },
      });
      if (activeAttempt) {
        await prisma.languageQuestFinalExamAttempt.updateMany({
          where: { id: activeAttempt.id, status: "IN_PROGRESS" },
          data: {
            status: "TERMINATED", submittedAt: now, violationCount: { increment: 1 },
            violationReason: "PREVIOUS_ATTEMPT_LEFT",
          },
        });
        res.status(409).json({ error: "The previous exam attempt was left before submission and has been terminated. Wait for the retry timer before starting again." });
        return;
      }
      const latestAttempt = await prisma.languageQuestFinalExamAttempt.findFirst({
        where: { userId: jwtUser.userId, courseId: course.id, courseUpdatedAt: course.updatedAt },
        orderBy: { createdAt: "desc" },
        select: { status: true, submittedAt: true, updatedAt: true },
      });
      const retryAt = languageQuestFinalExamRetryAt(latestAttempt);
      if (retryAt && retryAt > now) {
        res.status(429).json({ error: "A short review break is required before another final exam attempt.", retryAt });
        return;
      }

      const eligible = challenges.filter((challenge: any) =>
        finalExamChallengeIsEligible(challenge, course.language)
        && challenge.options.some((option: any) => option.correct),
      );
      if (eligible.length < LANGUAGE_QUEST_FINAL_EXAM_MIN_QUESTIONS) {
        res.status(409).json({ error: `This course needs at least ${LANGUAGE_QUEST_FINAL_EXAM_MIN_QUESTIONS} compatible scored questions before a final exam can be generated.` });
        return;
      }
      const examSettings = finalExamSettings(course, eligible.length);
      const deckSize = examSettings.questionCount;
      const spellingQuestions = shuffle(eligible.filter((challenge: any) => challenge.type === "DICTATION"));
      const choiceQuestions = shuffle(eligible.filter((challenge: any) => challenge.type !== "DICTATION"));
      // When a course teaches spelling, reserve roughly 20% of the exam for it
      // (and always at least one question) instead of leaving it to random chance.
      const spellingSlots = spellingQuestions.length
        ? Math.min(spellingQuestions.length, Math.max(1, Math.ceil(deckSize * 0.2)))
        : 0;
      const selectedSpelling = spellingQuestions.slice(0, spellingSlots);
      const selectedChoice = choiceQuestions.slice(0, deckSize - selectedSpelling.length);
      const remainingSlots = deckSize - selectedSpelling.length - selectedChoice.length;
      const shuffledDeck = shuffle([
        ...selectedSpelling,
        ...selectedChoice,
        ...spellingQuestions.slice(spellingSlots, spellingSlots + remainingSlots),
      ]);
      // GED questions about one passage, table, or graph are answered together.
      // Mathematical Reasoning items stand alone, so they stay fully mixed.
      const lessonById = new Map(course.units.flatMap((unit: any) => unit.lessons.map((lesson: any) => [lesson.id, lesson])));
      const groupsBySource = Boolean(examSettings.format && examSettings.format.subject !== "mathematics");
      const deck = groupsBySource
        ? groupLanguageQuestExamDeckBySource(shuffledDeck, (challenge: any) => challenge.lessonId, (challenge: any) => challenge.order)
        : shuffledDeck;
      const expiresAt = new Date(now.getTime() + examSettings.attemptMinutes * 60_000);
      const attempt = await prisma.languageQuestFinalExamAttempt.create({
        data: {
          userId: jwtUser.userId,
          courseId: course.id,
          courseUpdatedAt: course.updatedAt,
          challengeIds: deck.map((challenge: any) => challenge.id),
          expiresAt,
          totalQuestions: deck.length,
          passPercent: Math.round(LANGUAGE_QUEST_FINAL_EXAM_PASS_RATIO * 100),
        },
        select: { id: true },
      });

      res.status(201).json({
        attemptId: attempt.id,
        expiresAt,
        passPercent: Math.round(LANGUAGE_QUEST_FINAL_EXAM_PASS_RATIO * 100),
        course: { id: course.id, title: course.title, language: course.language, accentColor: course.accentColor },
        format: examSettings.format,
        cards: deck.map((challenge: any) => {
          const secureAudio = challenge.type === "DICTATION";
          const lesson: any = lessonById.get(challenge.lessonId);
          return {
            challengeId: challenge.id,
            sourceId: groupsBySource ? challenge.lessonId : null,
            stimulus: examSettings.format ? languageQuestConceptStimulus(lesson?.conceptIntro) : null,
            type: challenge.type,
            question: languageQuestAssessmentPrompt(
              challenge.question,
              challenge.type,
              challenge.options.map((option: any) => option.text),
            ),
            secureAudio,
            speechText: null,
            options: challenge.type === "DICTATION"
              ? []
              : shuffle(challenge.options).map((option: any) => ({
                id: option.id, text: option.text, emoji: option.emoji, audioText: option.audioText,
                pinyin: languageQuestPinyin(option.text, course.language),
              })),
          };
        }),
      });
    } catch (error) {
      logger.error("Error starting Learning Quest final exam:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to start the final exam" });
    }
  });

  app.post("/api/language-quest/courses/:id/final-exam/audio", authMiddleware, voiceLimiter, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const attemptId = text(req.body?.attemptId, 100);
    const challengeId = text(req.body?.challengeId, 100);
    if (!attemptId || !challengeId) {
      res.status(400).json({ error: "Exam attempt and spelling question are required" });
      return;
    }
    try {
      const attempt = await prisma.languageQuestFinalExamAttempt.findFirst({
        where: {
          id: attemptId,
          userId: jwtUser.userId,
          courseId: req.params.id,
          status: "IN_PROGRESS",
          violationCount: 0,
          expiresAt: { gt: new Date() },
        },
        include: { course: { select: { language: true, updatedAt: true } } },
      });
      const challengeIds = Array.isArray(attempt?.challengeIds)
        ? attempt.challengeIds.filter((id: unknown): id is string => typeof id === "string")
        : [];
      if (!attempt || attempt.courseUpdatedAt.getTime() !== attempt.course.updatedAt.getTime() || !challengeIds.includes(challengeId)) {
        res.status(409).json({ error: "This spelling audio is not part of an active final exam." });
        return;
      }
      const challenge = await prisma.languageQuestChallenge.findFirst({
        where: { id: challengeId, type: "DICTATION", lesson: { unit: { courseId: req.params.id } } },
        include: { options: true },
      });
      const correctText = challenge?.options.find((option: any) => option.correct)?.text;
      if (!correctText) {
        res.status(409).json({ error: "This spelling question has no exam audio configured." });
        return;
      }
      if (!voiceService.enabled || !voiceService.supportsLanguage(attempt.course.language)) {
        res.status(503).json({ error: "Secure spelling audio is temporarily unavailable. Ask your teacher before continuing." });
        return;
      }
      const audio = await voiceService.synthesize(correctText, attempt.course.language);
      res.setHeader("X-Voice-Provider", audio.provider || "kokoro");
      res.setHeader("Content-Type", audio.contentType);
      res.setHeader("Content-Length", String(audio.data.length));
      res.setHeader("Cache-Control", "private, no-store");
      res.send(audio.data);
    } catch (error) {
      logger.warn?.("Learning Quest final exam spelling audio failed:", error);
      res.status(503).json({ error: "Secure spelling audio could not be played. Ask your teacher before continuing." });
    }
  });

  app.post("/api/language-quest/courses/:id/final-exam/finish", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const attemptId = text(req.body?.attemptId, 100);
    const submitted = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const answers = submitted
      .filter((entry: any) => entry && typeof entry.challengeId === "string")
      .map((entry: any) => ({
        challengeId: entry.challengeId,
        optionId: typeof entry.optionId === "string" ? entry.optionId : null,
        typedAnswer: text(entry.typedAnswer, 500) || null,
      }));
    if (!attemptId || answers.length === 0 || answers.length > Math.max(LANGUAGE_QUEST_FINAL_EXAM_MAX_QUESTIONS, LANGUAGE_QUEST_GED_EXAM_MAX_QUESTIONS)) {
      res.status(400).json({ error: "Submit every final exam answer" });
      return;
    }
    const now = new Date();
    try {
      const attempt = await prisma.languageQuestFinalExamAttempt.findFirst({
        where: { id: attemptId, userId: jwtUser.userId, courseId: req.params.id },
        include: { course: { select: { updatedAt: true } } },
      });
      if (!attempt || attempt.status !== "IN_PROGRESS" || attempt.violationCount > 0) {
        res.status(409).json({ error: "This final exam is no longer active." });
        return;
      }
      if (attempt.expiresAt <= now) {
        await prisma.languageQuestFinalExamAttempt.updateMany({
          where: { id: attempt.id, status: "IN_PROGRESS" },
          data: { status: "EXPIRED", submittedAt: now },
        });
        res.status(409).json({ error: "The final exam time limit expired." });
        return;
      }
      if (attempt.courseUpdatedAt.getTime() !== attempt.course.updatedAt.getTime()) {
        await prisma.languageQuestFinalExamAttempt.updateMany({
          where: { id: attempt.id, status: "IN_PROGRESS" },
          data: { status: "TERMINATED", submittedAt: now, violationReason: "COURSE_CHANGED" },
        });
        res.status(409).json({ error: "The course changed after this exam started. Review the updated course and start a new exam." });
        return;
      }
      const deckChallengeIds = Array.isArray(attempt.challengeIds)
        ? attempt.challengeIds.filter((id: unknown): id is string => typeof id === "string")
        : [];
      if (!languageQuestFinalExamSubmissionMatchesDeck(deckChallengeIds, answers.map((answer: any) => answer.challengeId))) {
        res.status(409).json({ error: "The submitted answers do not match this one-time exam." });
        return;
      }
      const challenges = await prisma.languageQuestChallenge.findMany({
        where: { id: { in: deckChallengeIds }, lesson: { unit: { courseId: req.params.id } } },
        include: { options: true },
      });
      const challengeById = new Map(challenges.map((challenge: any) => [challenge.id, challenge]));
      const answerKey = deckChallengeIds.map((challengeId: string) => {
        const challenge: any = challengeById.get(challengeId);
        const correctOption = challenge?.options.find((option: any) => option.correct);
        return {
          challengeId,
          type: challenge?.type,
          correctOptionId: correctOption?.id ?? "",
          correctText: correctOption?.text ?? "",
        };
      });
      if (answerKey.some((entry: any) => !entry.correctOptionId)) {
        res.status(409).json({ error: "The exam question set changed. This attempt was not graded." });
        return;
      }
      const outcome = languageQuestFinalExamResult(answers, answerKey);
      const updated = await prisma.languageQuestFinalExamAttempt.updateMany({
        where: {
          id: attempt.id, status: "IN_PROGRESS", violationCount: 0,
          expiresAt: { gt: now },
        },
        data: {
          status: outcome.passed ? "PASSED" : "FAILED",
          submittedAt: now,
          correctCount: outcome.correctCount,
          scorePercent: outcome.scorePercent,
        },
      });
      if (updated.count !== 1) {
        res.status(409).json({ error: "This final exam was already closed." });
        return;
      }
      res.json({
        ...outcome,
        certificateUnlocked: outcome.passed,
        passedAt: outcome.passed ? now : null,
      });
    } catch (error) {
      logger.error("Error finishing Learning Quest final exam:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to finish the final exam" });
    }
  });

  app.post("/api/language-quest/courses/:id/final-exam/violation", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const attemptId = text(req.body?.attemptId, 100);
    const requestedReason = text(req.body?.reason, 50).toUpperCase();
    const allowedReasons = new Set(["TAB_HIDDEN", "WINDOW_BLUR", "FULLSCREEN_EXIT", "PAGE_EXIT"]);
    const reason = allowedReasons.has(requestedReason) ? requestedReason : "PAGE_EXIT";
    if (!attemptId) {
      res.status(400).json({ error: "Exam attempt is required" });
      return;
    }
    try {
      const now = new Date();
      const terminated = await prisma.languageQuestFinalExamAttempt.updateMany({
        where: { id: attemptId, userId: jwtUser.userId, courseId: req.params.id, status: "IN_PROGRESS" },
        data: {
          status: "TERMINATED", submittedAt: now,
          violationCount: { increment: 1 }, violationReason: reason,
        },
      });
      res.json({ terminated: terminated.count === 1, reason });
    } catch (error) {
      logger.error("Error recording Learning Quest final exam violation:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to close the final exam" });
    }
  });

  // Boss Battle: a timed gauntlet built from the learner's own toughest
  // questions in a course they've already fully completed. Unlike the
  // mastery review endpoints, per-question correctness is never revealed
  // mid-battle -- the whole set of answers is graded together in the finish
  // endpoint below, both so the answer key can't be probed one request at a
  // time and so the "boss battle report" at the end has real drama to it.
  app.get("/api/language-quest/courses/:id/boss-battle", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const course = await prisma.languageQuestCourse.findUnique({
        where: { id: req.params.id },
        include: {
          units: {
            orderBy: { order: "asc" },
            include: {
              lessons: {
                orderBy: { order: "asc" },
                include: { challenges: { orderBy: { order: "asc" }, include: { options: { orderBy: { order: "asc" } } } } },
              },
            },
          },
        },
      });
      if (!course || !(await canAccessLanguageQuestCourse(prisma, jwtUser, course))) { res.status(404).json({ error: "Course not found" }); return; }

      const challenges = course.units.flatMap((unit: any) => unit.lessons.flatMap((lesson: any) => lesson.challenges));
      if (challenges.length === 0) { res.status(409).json({ error: "This course does not have any challenges yet" }); return; }

      const progressRows = await prisma.languageQuestChallengeProgress.findMany({
        where: { userId: jwtUser.userId, challengeId: { in: challenges.map((challenge: any) => challenge.id) } },
        select: { challengeId: true, completed: true, wrongAttempts: true },
      });
      const progressByChallenge = new Map<string, any>(progressRows.map((row: any) => [row.challengeId, row]));
      const completedChallengeIds = new Set<string>(
        progressRows.filter((row: any) => row.completed).map((row: any) => row.challengeId),
      );
      const bossStatus = languageQuestBossBattleStatus(challenges, completedChallengeIds);
      if (bossStatus.remainingChallenges > 0) {
        res.status(403).json({ error: "Finish every lesson in this course to challenge its Boss Battle." });
        return;
      }

      const clearedEvent = await prisma.languageQuestXpEvent.findFirst({
        where: { userId: jwtUser.userId, courseId: course.id, source: "BOSS_BATTLE" },
        select: { id: true },
      });

      // Boss Battle's UI only supports "click one option to answer," so types
      // that grade something other than a single chosen option -- REORDER
      // (a submitted sequence), MATCHING (connected tile pairs), and
      // DICTATION (typed text, whose lone option would otherwise render as a
      // directly clickable answer), and MINIMAL_PAIR_LISTENING (the battle
      // has no hidden audio prompt) -- aren't eligible questions here.
      // Finishing the course still requires clearing them in the normal
      // lesson flow above; they're just never selected into a battle deck.
      const battleEligibleChallenges = challenges.filter(
        (challenge: any) => !LANGUAGE_QUEST_BOSS_BATTLE_INELIGIBLE_TYPES.has(challenge.type),
      );
      if (!bossStatus.available) {
        res.status(409).json({
          error: `This course needs at least ${LANGUAGE_QUEST_BOSS_BATTLE_MIN_QUESTIONS} multiple-choice challenges for a Boss Battle.`,
        });
        return;
      }

      // Rank by how often the learner has gotten each one wrong before, so
      // the battle is built from *their* weak spots. Most challenges will
      // tie at zero wrong attempts, so shuffle first to keep the deck fresh
      // across attempts instead of always picking course order.
      const ranked = shuffle(battleEligibleChallenges)
        .map((challenge: any) => ({ challenge, wrongAttempts: progressByChallenge.get(challenge.id)?.wrongAttempts ?? 0 }))
        .sort((a: any, b: any) => b.wrongAttempts - a.wrongAttempts)
        .slice(0, LANGUAGE_QUEST_BOSS_BATTLE_MAX_QUESTIONS)
        .map((entry: any) => entry.challenge);

      const deck = shuffle(ranked);
      const attempt = await prisma.languageQuestBossBattleAttempt.create({
        data: {
          userId: jwtUser.userId,
          courseId: course.id,
          challengeIds: deck.map((challenge: any) => challenge.id),
          expiresAt: new Date(Date.now() + LANGUAGE_QUEST_BOSS_BATTLE_ATTEMPT_MINUTES * 60_000),
        },
        select: { id: true },
      });

      res.json({
        attemptId: attempt.id,
        course: { id: course.id, title: course.title, language: course.language, accentColor: course.accentColor },
        cleared: Boolean(clearedEvent),
        minQuestions: LANGUAGE_QUEST_BOSS_BATTLE_MIN_QUESTIONS,
        passRatio: LANGUAGE_QUEST_BOSS_BATTLE_PASS_RATIO,
        cards: deck.map((challenge: any) => ({
          challengeId: challenge.id,
          question: languageQuestPracticePrompt(challenge.question),
          options: shuffle(challenge.options).map((option: any) => ({
            id: option.id, text: option.text, emoji: option.emoji, audioText: option.audioText,
            pinyin: languageQuestPinyin(option.text, course.language),
          })),
        })),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest boss battle:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load the boss battle" });
    }
  });

  app.post("/api/language-quest/courses/:id/boss-battle/finish", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const attemptId = text(req.body?.attemptId, 100);
    const submitted = Array.isArray(req.body?.answers) ? req.body.answers : [];
    if (!attemptId || submitted.length === 0 || submitted.length > LANGUAGE_QUEST_BOSS_BATTLE_MAX_QUESTIONS) {
      res.status(400).json({ error: "Submit your boss battle answers" });
      return;
    }
    const answers = submitted
      .filter((entry: any) => entry && typeof entry.challengeId === "string")
      .map((entry: any) => ({
        challengeId: entry.challengeId,
        optionId: typeof entry.optionId === "string" ? entry.optionId : null,
      }));
    const now = new Date();
    try {
      const attempt = await prisma.languageQuestBossBattleAttempt.findFirst({
        where: {
          id: attemptId,
          userId: jwtUser.userId,
          courseId: req.params.id,
          consumedAt: null,
          expiresAt: { gt: now },
        },
      });
      const deckChallengeIds = Array.isArray(attempt?.challengeIds)
        ? attempt.challengeIds.filter((id: unknown): id is string => typeof id === "string")
        : [];
      if (!attempt || !bossBattleSubmissionMatchesDeck(deckChallengeIds, answers.map((answer: any) => answer.challengeId))) {
        res.status(409).json({ error: "This Boss Battle has expired or its question set changed. Start a new battle." });
        return;
      }

      const course = await prisma.languageQuestCourse.findUnique({
        where: { id: req.params.id },
        include: {
          units: { include: { lessons: { include: { challenges: { include: { options: true } } } } } },
        },
      });
      if (!course || !(await canAccessLanguageQuestCourse(prisma, jwtUser, course))) { res.status(404).json({ error: "Course not found" }); return; }

      const challenges = course.units.flatMap((unit: any) => unit.lessons.flatMap((lesson: any) => lesson.challenges));
      const progressRows = await prisma.languageQuestChallengeProgress.findMany({
        where: { userId: jwtUser.userId, challengeId: { in: challenges.map((challenge: any) => challenge.id) } },
        select: { challengeId: true, completed: true },
      });
      const completedIds = new Set(progressRows.filter((row: any) => row.completed).map((row: any) => row.challengeId));
      const courseCompleted = challenges.length > 0 && challenges.every((challenge: any) => completedIds.has(challenge.id));
      if (!courseCompleted) {
        res.status(403).json({ error: "Finish every lesson in this course to challenge its Boss Battle." });
        return;
      }

      // The answer key is built fresh from the database here -- never from
      // anything the client sent -- so grading can't be spoofed by a crafted
      // request claiming a made-up option id was correct.
      const deckIds = new Set(deckChallengeIds);
      const deckChallenges = challenges.filter(
        (challenge: any) => deckIds.has(challenge.id) && !LANGUAGE_QUEST_BOSS_BATTLE_INELIGIBLE_TYPES.has(challenge.type),
      );
      if (deckChallenges.length !== deckChallengeIds.length) {
        res.status(409).json({ error: "This Boss Battle is no longer available. Start a new battle." });
        return;
      }
      const answerKey = deckChallenges.map((challenge: any) => {
        const correctOption = challenge.options.find((option: any) => option.correct);
        return { challengeId: challenge.id, correctOptionId: correctOption?.id ?? "", correctAnswer: correctOption?.text ?? "" };
      });
      const outcome = bossBattleResult(answers, answerKey, {
        minQuestions: LANGUAGE_QUEST_BOSS_BATTLE_MIN_QUESTIONS,
        passRatio: LANGUAGE_QUEST_BOSS_BATTLE_PASS_RATIO,
      });

      const consumed = await prisma.languageQuestBossBattleAttempt.updateMany({
        where: { id: attempt.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        res.status(409).json({ error: "This Boss Battle was already finished. Start a new battle." });
        return;
      }

      const existingClear = await prisma.languageQuestXpEvent.findFirst({
        where: { userId: jwtUser.userId, courseId: course.id, source: "BOSS_BATTLE" },
        select: { id: true },
      });
      if (!outcome.won || existingClear) {
        const progress = await getProgress(prisma, jwtUser.userId);
        res.json({ ...outcome, pointsAwarded: 0, alreadyCleared: Boolean(existingClear), profile: profileJson(progress), unlockedRewardIds: [] });
        return;
      }

      await prisma.languageQuestUserProgress.upsert({
        where: { userId: jwtUser.userId },
        update: {},
        create: { userId: jwtUser.userId },
      });
      const award = await prisma.$transaction(async (tx: any) => {
        const rows: any[] = await tx.$queryRaw`
          SELECT * FROM "LanguageQuestUserProgress" WHERE "userId" = ${jwtUser.userId} FOR UPDATE
        `;
        const before = rows[0];
        // Re-check for an existing clear *after* taking the row lock, so two
        // finish requests racing each other can't both slip past the outer
        // check above and both award the one-time bonus.
        const raceCheck = await tx.languageQuestXpEvent.findFirst({
          where: { userId: jwtUser.userId, courseId: course.id, source: "BOSS_BATTLE" },
          select: { id: true },
        });
        if (raceCheck) {
          return { pointsAwarded: 0, alreadyCleared: true, profile: profileJson(before), unlockedRewardIds: [] as string[] };
        }
        const updated = await tx.languageQuestUserProgress.update({
          where: { userId: jwtUser.userId },
          data: { points: { increment: LANGUAGE_QUEST_BOSS_BATTLE_POINTS } },
        });
        await tx.languageQuestXpEvent.create({
          data: {
            userId: jwtUser.userId, courseId: course.id, source: "BOSS_BATTLE", sourceId: course.id,
            points: LANGUAGE_QUEST_BOSS_BATTLE_POINTS, occurredAt: now,
          },
        });
        return {
          pointsAwarded: LANGUAGE_QUEST_BOSS_BATTLE_POINTS,
          alreadyCleared: false,
          profile: profileJson(updated),
          unlockedRewardIds: newlyUnlockedLanguageQuestRewardIds(before.points, updated.points),
        };
      });

      res.json({ ...outcome, ...award });
    } catch (error) {
      logger.error("Error finishing Learning Quest boss battle:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to finish the boss battle" });
    }
  });

  app.get("/api/language-quest/lessons/:id", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const lesson = await prisma.languageQuestLesson.findUnique({
        where: { id: req.params.id },
        include: {
          unit: { include: { course: true } },
          challenges: { orderBy: { order: "asc" }, include: { options: { orderBy: { order: "asc" } } } },
        },
      });
      if (!lesson || !(await canAccessLanguageQuestCourse(prisma, jwtUser, lesson.unit.course))) { res.status(404).json({ error: "Lesson not found" }); return; }
      if (lesson.challenges.length === 0) { res.status(409).json({ error: "This lesson does not have any challenges yet" }); return; }

      const lockMessage = await lessonLockMessage(prisma, jwtUser, lesson);
      if (lockMessage) { res.status(403).json({ error: lockMessage }); return; }

      const progress = await getProgress(prisma, jwtUser.userId);
      const completions = await prisma.languageQuestChallengeProgress.findMany({
        where: { userId: jwtUser.userId, challengeId: { in: lesson.challenges.map((challenge: any) => challenge.id) } },
        select: { challengeId: true, completed: true },
      });
      const completedIds = new Set<string>(completions.filter((row: any) => row.completed).map((row: any) => row.challengeId));

      res.json(lessonPayload(lesson, progress, completedIds));
    } catch (error) {
      logger.error("Error loading Learning Quest lesson:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load the lesson" });
    }
  });

  app.get("/api/language-quest/lessons/:id/preview", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const lesson = await prisma.languageQuestLesson.findUnique({
        where: { id: req.params.id },
        include: {
          unit: { include: { course: true } },
          challenges: { orderBy: { order: "asc" }, include: { options: { orderBy: { order: "asc" } } } },
        },
      });
      if (!lesson || !(await canAccessLanguageQuestCourse(prisma, jwtUser, lesson.unit.course))) { res.status(404).json({ error: "Lesson not found" }); return; }
      if (lesson.challenges.length === 0) { res.status(409).json({ error: "This lesson does not have any challenges yet" }); return; }

      const lockMessage = await lessonLockMessage(prisma, jwtUser, lesson);
      if (lockMessage) { res.status(403).json({ error: lockMessage }); return; }

      res.json({
        id: lesson.id, title: lesson.title, description: lesson.description,
        course: {
          id: lesson.unit.course.id,
          title: lesson.unit.course.title,
          language: lesson.unit.course.language,
          accentColor: lesson.unit.course.accentColor,
        },
        cards: lessonStudyCards(lesson.challenges, lesson.unit.course.language),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest lesson preview:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load the lesson preview" });
    }
  });

  app.post("/api/language-quest/challenges/:id/answer", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const challenge = await prisma.languageQuestChallenge.findUnique({
        where: { id: req.params.id },
        include: {
          options: { orderBy: { order: "asc" } },
          lesson: { include: { unit: { include: { course: true } } } },
        },
      });
      if (!challenge || !(await canAccessLanguageQuestCourse(prisma, jwtUser, challenge.lesson.unit.course))) { res.status(404).json({ error: "Challenge not found" }); return; }

      // The lesson and preview endpoints enforce path progression, but the
      // answer endpoint is the authority that changes progress and awards XP.
      // Enforce the same rule here so a captured challenge id cannot skip a
      // locked lesson by posting directly to this route.
      const lockMessage = await lessonLockMessage(prisma, jwtUser, challenge.lesson);
      if (lockMessage) { res.status(403).json({ error: lockMessage }); return; }

      const graded = gradeLessonChallenge(challenge, req.body);
      if ("error" in graded) { res.status(graded.status).json({ error: graded.error }); return; }
      const { correct: isCorrect, correctOptionId, correctAnswer } = graded;
      const requestId = req.body?.requestId;
      if (requestId !== undefined && (typeof requestId !== "string" || !/^[a-f0-9-]{36}$/i.test(requestId))) {
        res.status(400).json({ error: "Invalid answer receipt" });
        return;
      }
      if (req.body?.revision && req.body.revision !== challenge.lesson.unit.course.updatedAt.toISOString()) {
        res.status(409).json({ error: "This lesson changed. Reload to start the updated lesson." });
        return;
      }
      const now = new Date();
      // Make sure a progress row exists before we try to lock it below (upsert
      // outside the transaction is fine — it's idempotent and only needs to run once).
      await prisma.languageQuestUserProgress.upsert({
        where: { userId: jwtUser.userId }, update: {}, create: { userId: jwtUser.userId },
      });
      const result = await prisma.$transaction(async (tx: any) => {
        // Lock the learner's progress row for the whole transaction so concurrent
        // answer submissions (double-click, retry, multiple tabs) are serialized
        // instead of racing on a stale JS-side read of `hearts`. Previously the
        // hearts check happened before the transaction and the decrement was a
        // read-then-write, so two simultaneous requests at hearts === 1 could both
        // pass the gate and both be processed (a partial regression of 5178e5f).
        const rows: any[] = await tx.$queryRaw`
          SELECT * FROM "LanguageQuestUserProgress" WHERE "userId" = ${jwtUser.userId} FOR UPDATE
        `;
        let progress = rows[0];
        const userId = jwtUser.userId;
        if (requestId) {
          const receipt = await tx.languageQuestAnswerReceipt.findUnique({ where: { userId_requestId: { userId, requestId } } });
          if (receipt) {
            if (receipt.challengeId !== challenge.id) return { invalidReceipt: true };
            return { correct: receipt.correct, pointsAwarded: receipt.pointsAwarded, profile: profileJson(progress), unlockedRewardIds: [] };
          }
        }
        const recordReceipt = async (pointsAwarded: number) => {
          if (requestId) await tx.languageQuestAnswerReceipt.create({
            data: { userId, requestId, challengeId: challenge.id, correct: isCorrect, pointsAwarded },
          });
        };
        if (
          progress?.updatedAt
          && languageQuestDayKey(progress.updatedAt) !== languageQuestDayKey(now)
          && progress.hearts < LANGUAGE_QUEST_MAX_HEARTS
        ) {
          progress = await tx.languageQuestUserProgress.update({
            where: { userId: jwtUser.userId },
            data: { hearts: LANGUAGE_QUEST_MAX_HEARTS },
          });
        }
        const existing = await tx.languageQuestChallengeProgress.findUnique({
          where: { userId_challengeId: { userId: jwtUser.userId, challengeId: challenge.id } },
        });
        if (!canAttemptNewChallenge(progress.hearts, Boolean(existing?.completed))) {
          return { outOfHearts: true as const, profile: profileJson(progress) };
        }
        if (isCorrect) {
          const firstClear = !existing?.completed;
          // Practising an already-cleared challenge can refill a heart (hearts
          // below max), but never pays points. It used to award
          // LANGUAGE_QUEST_PRACTICE_POINTS whenever it refilled a heart, which
          // opened an infinite-XP loop: deliberately answer any OTHER
          // challenge wrong (hearts -1), then replay this cleared one correct
          // (hearts +1, +points) and repeat — hearts never actually run out
          // because the wrong/right pair cancels out, so a scripted client
          // could farm unlimited XP. The dedicated Heart Refill Quiz
          // (/games/language-quest/heart-refill) is the protected, documented
          // way to earn hearts *and* progression rewards back; replaying a
          // cleared challenge is just a hearts top-up, not a second reward.
          const refillsHeart = !firstClear && progress.hearts < LANGUAGE_QUEST_MAX_HEARTS;
          const pointsAwarded = firstClear ? LANGUAGE_QUEST_FIRST_CLEAR_POINTS : 0;
          const streak = nextLanguageQuestStreak({
            currentStreak: progress.currentStreak,
            bestStreak: progress.bestStreak,
            lastPlayedDate: progress.lastPlayedDate,
            now,
          });
          await tx.languageQuestChallengeProgress.upsert({
            where: { userId_challengeId: { userId: jwtUser.userId, challengeId: challenge.id } },
            update: {
              completed: true, attempts: { increment: 1 }, correctAttempts: { increment: 1 },
              completedAt: existing?.completedAt ?? now, lastAttemptAt: now,
            },
            create: {
              userId: jwtUser.userId, challengeId: challenge.id, completed: true,
              attempts: 1, correctAttempts: 1, completedAt: now, lastAttemptAt: now,
            },
          });
          if (firstClear) {
            const firstReview = nextLanguageQuestMasteryReview(0, true, now);
            const lessonAttempts = (existing?.attempts ?? 0) + 1;
            const lessonAccuracy = ((existing?.correctAttempts ?? 0) + 1) / lessonAttempts;
            await tx.languageQuestMasteryProgress.upsert({
              where: {
                userId_challengeId: { userId: jwtUser.userId, challengeId: challenge.id },
              },
              update: {},
              create: {
                userId: jwtUser.userId,
                challengeId: challenge.id,
                stage: 1,
                dueAt: firstReview.dueAt,
                easeFactor: firstReview.easeFactor,
                intervalDays: firstReview.intervalDays,
                recentAccuracy: lessonAccuracy < 1 ? lessonAccuracy : null,
              },
            });
          }
          const updated = await tx.languageQuestUserProgress.update({
            where: { userId: jwtUser.userId },
            data: {
              activeCourseId: challenge.lesson.unit.courseId,
              points: { increment: pointsAwarded },
              hearts: refillsHeart ? progress.hearts + 1 : progress.hearts,
              currentStreak: streak.currentStreak, bestStreak: streak.bestStreak, lastPlayedDate: now,
            },
          });
          if (pointsAwarded > 0) {
            await tx.languageQuestXpEvent.create({
              data: {
                userId: jwtUser.userId,
                courseId: challenge.lesson.unit.courseId,
                source: firstClear ? "CHALLENGE_FIRST_CLEAR" : "CHALLENGE_PRACTICE",
                sourceId: challenge.id,
                points: pointsAwarded,
                occurredAt: now,
              },
            });
          }
          await recordReceipt(pointsAwarded);
          return {
            correct: true,
            pointsAwarded,
            profile: profileJson(updated),
            unlockedRewardIds: newlyUnlockedLanguageQuestRewardIds(progress.points, updated.points),
          };
        }
        await tx.languageQuestChallengeProgress.upsert({
          where: { userId_challengeId: { userId: jwtUser.userId, challengeId: challenge.id } },
          update: { attempts: { increment: 1 }, wrongAttempts: { increment: 1 }, lastAttemptAt: now },
          create: { userId: jwtUser.userId, challengeId: challenge.id, attempts: 1, wrongAttempts: 1, lastAttemptAt: now },
        });
        const updated = await tx.languageQuestUserProgress.update({
          where: { userId: jwtUser.userId },
          data: { activeCourseId: challenge.lesson.unit.courseId, hearts: Math.max(0, progress.hearts - 1) },
        });
        await recordReceipt(0);
        return { correct: false, pointsAwarded: 0, profile: profileJson(updated), unlockedRewardIds: [] };
      });
      if (result.invalidReceipt) { res.status(409).json({ error: "Answer receipt does not match this question" }); return; }
      if (result.outOfHearts) {
        res.status(403).json({
          error: "You're out of hearts for new challenges. Take a Heart Refill Quiz, replay a finished lesson, or come back after your daily refill.",
          code: "OUT_OF_HEARTS",
          profile: result.profile,
        });
        return;
      }
      res.json({ ...result, correctOptionId, correctAnswer });
    } catch (error) {
      logger.error("Error saving Learning Quest answer:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to check that answer" });
    }
  });

  app.get("/api/language-quest/engagement", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const now = new Date();
    try {
      const { dayStart } = languageQuestPeriodBounds(now);
      const [{ missions }, classroomChallenges, masteryDueCount, masteryWeakCount] = await Promise.all([
        missionSnapshot(prisma, jwtUser.userId, now),
        prisma.languageQuestClassroomChallenge.findMany({
          where: {
            active: true,
            startsAt: { lte: now },
            endsAt: { gt: now },
            classroom: {
              active: true,
              members: { some: { userId: jwtUser.userId } },
            },
          },
          orderBy: { endsAt: "asc" },
          include: {
            classroom: {
              select: { id: true, name: true, focusCourseId: true },
            },
          },
        }),
        prisma.languageQuestMasteryProgress.count({
          where: { userId: jwtUser.userId, dueAt: { lte: now } },
        }),
        prisma.languageQuestMasteryProgress.count({
          where: {
            userId: jwtUser.userId,
            AND: [
              { OR: [{ wrongReviews: { gt: 0 } }, { recentAccuracy: { lt: 0.8 } }] },
              { OR: [{ lastReviewedAt: null }, { lastReviewedAt: { lt: dayStart } }] },
            ],
          },
        }),
      ]);
      const teamChallenges = await Promise.all(classroomChallenges.map(async (challenge: any) => {
        const progressXp = await classroomChallengeProgress(prisma, challenge);
        return {
          id: challenge.id,
          classroomName: challenge.classroom.name,
          title: challenge.title,
          description: challenge.description,
          targetXp: challenge.targetXp,
          progressXp,
          progressPercent: Math.min(100, Math.round((progressXp / challenge.targetXp) * 100)),
          rewardLabel: challenge.rewardLabel,
          endsAt: challenge.endsAt,
          complete: progressXp >= challenge.targetXp,
        };
      }));
      res.json({ missions, classroomChallenges: teamChallenges, masteryDueCount, masteryWeakCount });
    } catch (error) {
      logger.error("Error loading Learning Quest engagement:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load missions and challenges" });
    }
  });

  app.post("/api/language-quest/missions/:key/claim", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const key = text(req.params.key, 40);
    if (!LANGUAGE_QUEST_MISSIONS.some((mission) => mission.key === key)) {
      res.status(404).json({ error: "Mission not found" });
      return;
    }
    try {
      const snapshot = await missionSnapshot(prisma, jwtUser.userId);
      const mission = snapshot.missions.find((candidate) => candidate.key === key);
      if (!mission || !mission.claimable) {
        res.status(409).json({
          error: mission?.claimed ? "This mission reward was already claimed" : "Complete the mission before claiming its reward",
        });
        return;
      }
      await prisma.languageQuestUserProgress.upsert({
        where: { userId: jwtUser.userId },
        update: {},
        create: { userId: jwtUser.userId },
      });
      const result = await prisma.$transaction(async (tx: any) => {
        const rows: any[] = await tx.$queryRaw`
          SELECT * FROM "LanguageQuestUserProgress" WHERE "userId" = ${jwtUser.userId} FOR UPDATE
        `;
        const progress = rows[0];
        await tx.languageQuestMissionClaim.create({
          data: {
            userId: jwtUser.userId,
            missionKey: mission.key,
            periodKey: mission.periodKey,
            rewardXp: mission.rewardXp,
          },
        });
        const updated = await tx.languageQuestUserProgress.update({
          where: { userId: jwtUser.userId },
          data: { points: { increment: mission.rewardXp } },
        });
        await tx.languageQuestXpEvent.create({
          data: {
            userId: jwtUser.userId,
            source: "MISSION_REWARD",
            sourceId: `${mission.key}:${mission.periodKey}`,
            points: mission.rewardXp,
          },
        });
        return {
          pointsAwarded: mission.rewardXp,
          profile: profileJson(updated),
          unlockedRewardIds: newlyUnlockedLanguageQuestRewardIds(progress.points, updated.points),
        };
      });
      res.json(result);
    } catch (error: any) {
      if (error?.code === "P2002") {
        res.status(409).json({ error: "This mission reward was already claimed" });
        return;
      }
      logger.error("Error claiming Learning Quest mission:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to claim this mission" });
    }
  });

  app.get("/api/language-quest/mastery", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const now = new Date();
    const weakMode = req.query.mode === "weak";
    const chainMode = req.query.mode === "chain";
    try {
      const completed = await prisma.languageQuestChallengeProgress.findMany({
        where: { userId: jwtUser.userId, completed: true },
        select: { challengeId: true, attempts: true, correctAttempts: true },
      });
      const existing = await prisma.languageQuestMasteryProgress.findMany({
        where: { userId: jwtUser.userId },
        select: { challengeId: true },
      });
      const existingIds = new Set(existing.map((row: any) => row.challengeId));
      const missing = completed
        .filter((row: any) => !existingIds.has(row.challengeId))
        .map((row: any) => ({
          userId: jwtUser.userId,
          challengeId: row.challengeId,
          stage: 0,
          dueAt: now,
          recentAccuracy: row.attempts > 0 && row.correctAttempts < row.attempts
            ? row.correctAttempts / row.attempts
            : null,
        }));
      if (missing.length > 0) {
        await prisma.languageQuestMasteryProgress.createMany({ data: missing, skipDuplicates: true });
      }
      const { dayStart, dayEnd } = languageQuestPeriodBounds(now);
      const weakWhere = {
        userId: jwtUser.userId,
        AND: [
          { OR: [{ wrongReviews: { gt: 0 } }, { recentAccuracy: { lt: 0.8 } }] },
          { OR: [{ lastReviewedAt: null }, { lastReviewedAt: { lt: dayStart } }] },
        ],
      };
      const [dueCount, reviewsToday, weakAreaCount, candidateRows] = await Promise.all([
        prisma.languageQuestMasteryProgress.count({
          where: { userId: jwtUser.userId, dueAt: { lte: now } },
        }),
        // Counts any review touched today, correct or not, and from either
        // Mastery Arena or Lightning Round -- both write to the same
        // lastReviewedAt column, so Daily Quest Chain progress reflects
        // real review activity everywhere, not a separate counter.
        prisma.languageQuestMasteryProgress.count({
          where: { userId: jwtUser.userId, lastReviewedAt: { gte: dayStart, lt: dayEnd } },
        }),
        prisma.languageQuestMasteryProgress.count({ where: weakWhere }),
        prisma.languageQuestMasteryProgress.findMany({
          where: weakMode ? weakWhere : {
            userId: jwtUser.userId,
            dueAt: { lte: now },
            ...(chainMode ? { OR: [{ lastReviewedAt: null }, { lastReviewedAt: { lt: dayStart } }] } : {}),
          },
          take: weakMode ? 250 : 10,
          orderBy: weakMode
            ? [{ recentAccuracy: { sort: "asc", nulls: "last" } }, { wrongReviews: "desc" }, { lastReviewedAt: "asc" }]
            : [{ dueAt: "asc" }, { stage: "asc" }],
          include: {
            challenge: {
              include: {
                options: { orderBy: { order: "asc" } },
                lesson: { include: { unit: { include: { course: true } } } },
              },
            },
          },
        }),
      ]);

      let cards = candidateRows;
      if (weakMode) {
        const score = (row: any) => languageQuestMasteryAccuracy(row.correctReviews, row.wrongReviews, row.recentAccuracy);
        const grouped = new Map<string, any[]>();
        candidateRows.forEach((row: any) => {
          const course = row.challenge.lesson.unit.course;
          const groupKey = `${course.category}:${row.challenge.type}`;
          const bucket = grouped.get(groupKey) ?? [];
          bucket.push(row);
          grouped.set(groupKey, bucket);
        });
        const buckets = [...grouped.values()]
          .map((rows) => rows.sort((left, right) => score(left) - score(right) || right.wrongReviews - left.wrongReviews))
          .sort((left, right) => score(left[0]) - score(right[0]));
        const diversified: any[] = [];
        while (diversified.length < 10 && buckets.some((bucket) => bucket.length > 0)) {
          for (const bucket of buckets) {
            const next = bucket.shift();
            if (next) diversified.push(next);
            if (diversified.length === 10) break;
          }
        }
        cards = diversified;
      }

      const skillLabels: Record<string, string> = {
        SELECT: "Recall",
        ASSIST: "Translation",
        CLOZE: "Fill in the blank",
        ODD_ONE_OUT: "Word groups",
        REORDER: "Sentence building",
        MATCHING: "Matching",
        MINIMAL_PAIR_LISTENING: "Listening contrast",
        DICTATION: "Dictation",
        GRAMMAR_TRANSFORM: "Grammar",
      };
      res.json({
        dueCount,
        weakAreaCount,
        reviewsToday,
        chainTarget: LANGUAGE_QUEST_DAILY_CHAIN_TARGET,
        mode: weakMode ? "weak" : "due",
        cards: cards.map((row: any) => ({
          challengeId: row.challengeId,
          stage: row.stage,
          accuracyPercent: Math.round(languageQuestMasteryAccuracy(row.correctReviews, row.wrongReviews, row.recentAccuracy) * 100),
          skillLabel: `${row.challenge.lesson.unit.course.category} · ${skillLabels[row.challenge.type] ?? "Practice"}`,
          type: row.challenge.type,
          listeningText: languageQuestListeningText(row.challenge, row.challenge.lesson.unit.course.language),
          question: languageQuestAssessmentPrompt(
            row.challenge.question,
            row.challenge.type,
            row.challenge.options.map((option: any) => option.text),
          ),
          course: {
            id: row.challenge.lesson.unit.course.id,
            title: row.challenge.lesson.unit.course.title,
            language: row.challenge.lesson.unit.course.language,
            accentColor: row.challenge.lesson.unit.course.accentColor,
          },
          options: shuffle(row.challenge.options).map((option: any) => ({
            id: option.id,
            text: option.text,
            emoji: option.emoji,
            audioText: option.audioText,
            pinyin: languageQuestPinyin(option.text, row.challenge.lesson.unit.course.language),
          })),
        })),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest mastery reviews:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load mastery reviews" });
    }
  });

  app.post("/api/language-quest/mastery/:id/answer", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const optionId = text(req.body?.optionId, 100);
    const orderedOptionIds = Array.isArray(req.body?.orderedOptionIds)
      ? req.body.orderedOptionIds.filter((id: unknown): id is string => typeof id === "string")
      : null;
    const matchedPairs = Array.isArray(req.body?.matchedPairs)
      ? req.body.matchedPairs.filter(
          (pair: unknown): pair is [string, string] => Array.isArray(pair) && pair.length === 2 && pair.every((id) => typeof id === "string"),
        )
      : null;
    const typedAnswer = text(req.body?.typedAnswer, 500);
    const confidence = isLanguageQuestMasteryConfidence(req.body?.confidence) ? req.body.confidence : "GOOD";
    const weakMode = req.body?.mode === "weak";
    const now = new Date();
    try {
      const challenge = await prisma.languageQuestChallenge.findUnique({
        where: { id: req.params.id },
        include: {
          options: { orderBy: { order: "asc" } },
          lesson: { include: { unit: { include: { course: true } } } },
        },
      });
      if (!challenge) {
        res.status(400).json({ error: "That mastery answer is not available" });
        return;
      }

      let isCorrect: boolean;
      let correctOptionId: string;
      let correctAnswer: string;
      if (challenge.type === "REORDER") {
        const canonicalIds = challenge.options.map((option: any) => option.id);
        if (!isValidReorderSubmission(canonicalIds, orderedOptionIds)) {
          res.status(400).json({ error: "That mastery answer is not available" });
          return;
        }
        const optionTextById = new Map<string, string>(
          challenge.options.map((option: any): [string, string] => [option.id, option.text]),
        );
        isCorrect = reorderChallengeIsCorrect(canonicalIds, orderedOptionIds, optionTextById);
        correctOptionId = canonicalIds[0];
        correctAnswer = challenge.options.map((option: any) => option.text).join(" ");
      } else if (challenge.type === "MATCHING") {
        const canonicalIds = challenge.options.map((option: any) => option.id);
        if (!isValidMatchingSubmission(canonicalIds, matchedPairs)) {
          res.status(400).json({ error: "That mastery answer is not available" });
          return;
        }
        isCorrect = matchingChallengeIsCorrect(canonicalIds, matchedPairs);
        correctOptionId = canonicalIds[0];
        correctAnswer = pairedMatchAnswerSummary(challenge.options);
      } else if (challenge.type === "DICTATION") {
        const correctOption = challenge.options.find((option: any) => option.correct);
        if (!typedAnswer || !correctOption) {
          res.status(400).json({ error: "That mastery answer is not available" });
          return;
        }
        isCorrect = languageQuestAnswerMatches(typedAnswer, correctOption.text);
        correctOptionId = correctOption.id;
        correctAnswer = correctOption.text;
      } else {
        const selected = optionId ? challenge.options.find((option: any) => option.id === optionId) : null;
        const correctOption = challenge.options.find((option: any) => option.correct);
        if (!selected || !correctOption) {
          res.status(400).json({ error: "That mastery answer is not available" });
          return;
        }
        isCorrect = Boolean(selected.correct);
        correctOptionId = correctOption.id;
        correctAnswer = correctOption.text;
      }

      await prisma.languageQuestUserProgress.upsert({
        where: { userId: jwtUser.userId },
        update: {},
        create: { userId: jwtUser.userId },
      });
      const result = await prisma.$transaction(async (tx: any) => {
        const reviewRows: any[] = await tx.$queryRaw`
          SELECT * FROM "LanguageQuestMasteryProgress"
          WHERE "userId" = ${jwtUser.userId} AND "challengeId" = ${challenge.id}
          FOR UPDATE
        `;
        const review = reviewRows[0];
        const { dayStart } = languageQuestPeriodBounds(now);
        const wasDue = Boolean(review && review.dueAt <= now);
        const weakPracticeAvailable = Boolean(
          review
          && weakMode
          && (review.wrongReviews > 0 || (typeof review.recentAccuracy === "number" && review.recentAccuracy < 0.8))
          && (!review.lastReviewedAt || review.lastReviewedAt < dayStart),
        );
        if (!review || (!wasDue && !weakPracticeAvailable)) return { unavailable: true as const };
        const next = nextLanguageQuestMasteryReview(review.stage, isCorrect, now, {
          easeFactor: review.easeFactor,
          intervalDays: review.intervalDays,
          recentAccuracy: review.recentAccuracy,
          confidence,
        });
        await tx.languageQuestMasteryProgress.update({
          where: { userId_challengeId: { userId: jwtUser.userId, challengeId: challenge.id } },
          data: {
            stage: next.stage,
            dueAt: next.dueAt,
            easeFactor: next.easeFactor,
            intervalDays: next.intervalDays,
            recentAccuracy: next.recentAccuracy,
            lastConfidence: isCorrect ? confidence : "AGAIN",
            lastReviewedAt: now,
            ...(isCorrect
              ? { correctReviews: { increment: 1 } }
              : { wrongReviews: { increment: 1 } }),
          },
        });
        if (!isCorrect) {
          return {
            correct: false,
            pointsAwarded: 0,
            nextDueAt: next.dueAt,
            correctOptionId,
            correctAnswer,
            easeFactor: next.easeFactor,
            intervalDays: next.intervalDays,
          };
        }
        if (!wasDue) {
          return {
            correct: true,
            pointsAwarded: 0,
            nextDueAt: next.dueAt,
            correctOptionId,
            correctAnswer,
            easeFactor: next.easeFactor,
            intervalDays: next.intervalDays,
          };
        }
        const progressRows: any[] = await tx.$queryRaw`
          SELECT * FROM "LanguageQuestUserProgress" WHERE "userId" = ${jwtUser.userId} FOR UPDATE
        `;
        const progress = progressRows[0];
        const streak = nextLanguageQuestStreak({
          currentStreak: progress.currentStreak,
          bestStreak: progress.bestStreak,
          lastPlayedDate: progress.lastPlayedDate,
          now,
        });
        const updated = await tx.languageQuestUserProgress.update({
          where: { userId: jwtUser.userId },
          data: {
            points: { increment: LANGUAGE_QUEST_MASTERY_POINTS },
            activeCourseId: challenge.lesson.unit.courseId,
            currentStreak: streak.currentStreak,
            bestStreak: streak.bestStreak,
            lastPlayedDate: now,
          },
        });
        await tx.languageQuestXpEvent.create({
          data: {
            userId: jwtUser.userId,
            courseId: challenge.lesson.unit.courseId,
            source: "MASTERY",
            sourceId: challenge.id,
            points: LANGUAGE_QUEST_MASTERY_POINTS,
            occurredAt: now,
          },
        });
        return {
          correct: true,
          pointsAwarded: LANGUAGE_QUEST_MASTERY_POINTS,
          nextDueAt: next.dueAt,
          correctOptionId,
          correctAnswer,
          easeFactor: next.easeFactor,
          intervalDays: next.intervalDays,
          profile: profileJson(updated),
          unlockedRewardIds: newlyUnlockedLanguageQuestRewardIds(progress.points, updated.points),
        };
      });
      if (result.unavailable) {
        res.status(409).json({ error: "This review is no longer due" });
        return;
      }
      res.json(result);
    } catch (error) {
      logger.error("Error checking Learning Quest mastery answer:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to check this mastery answer" });
    }
  });

  app.get("/api/language-quest/leaderboard", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    try {
      const now = new Date();
      const periods = languageQuestPeriodBounds(now);
      const scope = languageQuestLeaderboardScope(req.query.scope);
      const audienceWhere = languageQuestGlobalLeaderboardWhere();

      const classroomWhere = jwtUser.role === "ADMIN"
        ? { active: true }
        : jwtUser.role === "TEACHER"
          ? {
              active: true,
              OR: [
                { teacherId: jwtUser.userId },
                { members: { some: { userId: jwtUser.userId } } },
              ],
            }
          : { active: true, members: { some: { userId: jwtUser.userId } } };
      const [courses, categoryRows, classrooms] = await Promise.all([
        prisma.languageQuestCourse.findMany({
          where: { published: true },
          orderBy: [{ category: "asc" }, { title: "asc" }],
          select: { id: true, title: true, category: true, imageEmoji: true },
        }),
        prisma.languageQuestCourse.findMany({
          where: { published: true },
          distinct: ["category"],
          orderBy: { category: "asc" },
          select: { category: true },
        }),
        prisma.languageQuestClassroom.findMany({
          where: classroomWhere,
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            focusCourseId: true,
            focusCourse: { select: { title: true } },
            members: { select: { userId: true } },
          },
        }),
      ]);
      const filters = {
        courses,
        categories: categoryRows.map((row: any) => row.category),
        classrooms: classrooms.map((classroom: any) => ({
          id: classroom.id,
          name: classroom.name,
          focusCourseTitle: classroom.focusCourse?.title || null,
        })),
      };

      if (scope === "global") {
        // The original school-wide lifetime board remains the default view.
        const [leaders, mine, monthlyXp, myFollowing, myFollowers] = await Promise.all([
        prisma.languageQuestUserProgress.findMany({
          where: { user: audienceWhere },
          take: 50,
          orderBy: [{ points: "desc" }, { currentStreak: "desc" }, { updatedAt: "asc" }],
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                role: true,
                languageQuestAvatar: true,
                languageQuestProgress: {
                  select: {
                    activeCourse: { select: { id: true, title: true, language: true, imageEmoji: true, accentColor: true } },
                  },
                },
              },
            },
          },
        }),
        getProgress(prisma, jwtUser.userId),
        prisma.languageQuestXpEvent.groupBy({
          by: ["userId"],
          where: {
            occurredAt: { gte: periods.monthStart, lt: periods.monthEnd },
            source: { not: "MISSION_REWARD" },
            user: audienceWhere,
          },
          _sum: { points: true },
          orderBy: { _sum: { points: "desc" } },
          take: 3,
        }),
        // Who the requesting learner follows / is followed by, so each row
        // below can show a Follow button and a mutual-follow "Friend" badge.
        // (See the `prisma as any` note on the follow routes further down —
        // same reason applies here.)
        (prisma as any).languageQuestFollow.findMany({ where: { followerId: jwtUser.userId }, select: { followingId: true } }),
        (prisma as any).languageQuestFollow.findMany({ where: { followingId: jwtUser.userId }, select: { followerId: true } }),
        ]);
        const followingSet = new Set(myFollowing.map((row: any) => row.followingId));
        const followerSet = new Set(myFollowers.map((row: any) => row.followerId));
        const showcaseUsers = monthlyXp.length
          ? await prisma.user.findMany({
              where: { id: { in: monthlyXp.map((row: any) => row.userId) } },
              select: {
                id: true, firstName: true, lastName: true, languageQuestAvatar: true,
                languageQuestProgress: { select: { points: true } },
              },
            })
          : [];
        const showcaseById = new Map(showcaseUsers.map((user: any) => [user.id, user]));
        const rank = await prisma.languageQuestUserProgress.count({
          where: { points: { gt: mine.points }, user: audienceWhere },
        });
        res.json({
          currentUserId: jwtUser.userId,
          currentUserRank: jwtUser.role === "ADMIN" ? null : rank + 1,
          scope,
          selection: { label: "School-wide", metricLabel: "Lifetime XP", periodStart: null },
          filters,
          league: null,
          monthlyShowcase: monthlyXp.map((row: any, index: number) => {
            const user: any = showcaseById.get(row.userId);
            const rewards = languageQuestRewardProgress(user?.languageQuestProgress?.points || 0);
            return {
              rank: index + 1,
              userId: row.userId,
              name: user ? `${user.firstName} ${user.lastName}`.trim() : "Learner",
              avatarId: user?.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
              monthXp: row._sum.points || 0,
              currentCardId: rewards.currentCardId,
              monthKey: periods.monthKey,
            };
          }),
          leaders: leaders.map((row: any, index: number) => {
            const relationship = languageQuestRelationship(
              followingSet.has(row.userId),
              followerSet.has(row.userId),
              row.userId === jwtUser.userId,
            );
            return {
              rank: index + 1,
              userId: row.userId,
              name: `${row.user.firstName} ${row.user.lastName}`.trim(),
              role: row.user.role,
              avatarId: row.user.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
              points: row.points,
              currentStreak: row.currentStreak,
              relationship,
              isFollowing: followingSet.has(row.userId),
              isIncoming: followerSet.has(row.userId) && !followingSet.has(row.userId),
              isFriend: relationship === "FRIENDS",
              activeCourse: languageQuestFriendCourseIsVisible(relationship)
                ? row.user.languageQuestProgress?.activeCourse || null
                : null,
            };
          }),
        });
        return;
      }

      const requestedCourseId = text(req.query.courseId, 100);
      const requestedCategory = text(req.query.category, 80);
      const requestedClassroomId = text(req.query.classroomId, 100);
      const selectedCourse = courses.find((course: any) => course.id === requestedCourseId) || courses[0] || null;
      const selectedCategory = filters.categories.includes(requestedCategory) ? requestedCategory : (filters.categories[0] || null);
      const selectedClassroom = classrooms.find((classroom: any) => classroom.id === requestedClassroomId) || classrooms[0] || null;
      const periodStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const eventWhere: any = {
        occurredAt: { gte: periodStart, lte: now },
        source: { not: "MISSION_REWARD" },
        user: audienceWhere,
      };
      let selectionLabel = "Recent activity";
      if (scope === "course") {
        if (selectedCourse) {
          eventWhere.courseId = selectedCourse.id;
          selectionLabel = selectedCourse.title;
        } else {
          eventWhere.userId = { in: [] };
          selectionLabel = "No published courses";
        }
      } else if (scope === "category") {
        if (selectedCategory) {
          eventWhere.course = { is: { category: selectedCategory } };
          selectionLabel = selectedCategory;
        } else {
          eventWhere.userId = { in: [] };
          selectionLabel = "No course categories";
        }
      } else if (scope === "classroom") {
        if (selectedClassroom) {
          eventWhere.userId = { in: selectedClassroom.members.map((member: any) => member.userId) };
          if (selectedClassroom.focusCourseId) eventWhere.courseId = selectedClassroom.focusCourseId;
          selectionLabel = selectedClassroom.focusCourse?.title
            ? `${selectedClassroom.name} · ${selectedClassroom.focusCourse.title}`
            : selectedClassroom.name;
        } else {
          eventWhere.userId = { in: [] };
          selectionLabel = "No joined classrooms";
        }
      }

      let scoreRows = await prisma.languageQuestXpEvent.groupBy({
        by: ["userId"],
        where: eventWhere,
        _sum: { points: true },
        orderBy: { _sum: { points: "desc" } },
      });
      let league: ReturnType<typeof languageQuestLeagueForXp> | null = null;
      if (scope === "league") {
        const mine = scoreRows.find((row: any) => row.userId === jwtUser.userId);
        const myRecentXp = mine?._sum.points || 0;
        league = languageQuestLeagueForXp(myRecentXp);
        if (!mine) scoreRows.push({ userId: jwtUser.userId, _sum: { points: 0 } });
        scoreRows = scoreRows.filter((row: any) => languageQuestLeagueForXp(row._sum.points || 0).id === league?.id);
        selectionLabel = league.title;
      }

      const scoreUserIds = scoreRows.map((row: any) => row.userId);
      const users = scoreUserIds.length
        ? await prisma.user.findMany({
            where: { id: { in: scoreUserIds }, ...audienceWhere },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              role: true,
              languageQuestAvatar: true,
              languageQuestProgress: { select: { currentStreak: true, updatedAt: true } },
            },
          })
        : [];
      const userById = new Map(users.map((user: any) => [user.id, user]));
      const ranked = scoreRows
        .map((row: any) => ({ row, user: userById.get(row.userId) as any }))
        .filter((entry: any) => entry.user)
        .sort((left: any, right: any) =>
          (right.row._sum.points || 0) - (left.row._sum.points || 0)
          || (right.user.languageQuestProgress?.currentStreak || 0) - (left.user.languageQuestProgress?.currentStreak || 0)
          || new Date(left.user.languageQuestProgress?.updatedAt || 0).getTime() - new Date(right.user.languageQuestProgress?.updatedAt || 0).getTime(),
        );
      const currentUserIndex = ranked.findIndex((entry: any) => entry.user.id === jwtUser.userId);
      res.json({
        currentUserId: jwtUser.userId,
        currentUserRank: currentUserIndex >= 0 ? currentUserIndex + 1 : null,
        scope,
        selection: { label: selectionLabel, metricLabel: "Learning XP · last 30 days", periodStart },
        filters,
        league,
        monthlyShowcase: [],
        leaders: ranked.slice(0, 50).map((entry: any, index: number) => ({
          rank: index + 1,
          userId: entry.user.id,
          name: `${entry.user.firstName} ${entry.user.lastName}`.trim(),
          role: entry.user.role,
          avatarId: entry.user.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
          points: entry.row._sum.points || 0,
          currentStreak: entry.user.languageQuestProgress?.currentStreak || 0,
        })),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest leaderboard:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load the leaderboard" });
    }
  });

  // The existing directional follow rows act as friend requests. One row is
  // pending; reciprocal rows mean the request has been accepted. This keeps
  // the relationship explicit in the UI without adding a duplicate table.
  //
  // NOTE: `prisma as any` is used here because the sandbox this route was
  // authored in can't reach binaries.prisma.sh to regenerate the Prisma
  // Client after adding the LanguageQuestFollow model to schema.prisma, so
  // the generated client's TypeScript types don't include it yet. Run
  // `npx prisma generate` (it will pick up the new model from schema.prisma)
  // and these casts can be dropped — the queries themselves are unaffected.
  app.post("/api/language-quest/follow/:userId", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const targetId = req.params.userId;
    if (!targetId || targetId === jwtUser.userId) { res.status(400).json({ error: "You can't follow yourself" }); return; }
    try {
      const target = await prisma.user.findFirst({
        where: { id: targetId, ...languageQuestGlobalLeaderboardWhere() },
        select: { id: true },
      });
      if (!target) { res.status(404).json({ error: "Learner not found" }); return; }
      try {
        await (prisma as any).languageQuestFollow.create({ data: { followerId: jwtUser.userId, followingId: targetId } });
      } catch (createError: any) {
        if (createError?.code !== "P2002") throw createError; // already following — no-op
      }
      const followedBack = Boolean(await (prisma as any).languageQuestFollow.findFirst({
        where: { followerId: targetId, followingId: jwtUser.userId },
        select: { id: true },
      }));
      res.json({
        following: true,
        isFriend: followedBack,
        relationship: followedBack ? "FRIENDS" : "OUTGOING",
      });
    } catch (error) {
      logger.error("Error following Learning Quest learner:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to follow this learner" });
    }
  });

  app.delete("/api/language-quest/follow/:userId", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    const targetId = req.params.userId;
    try {
      await (prisma as any).languageQuestFollow.deleteMany({
        where: {
          OR: [
            { followerId: jwtUser.userId, followingId: targetId },
            { followerId: targetId, followingId: jwtUser.userId },
          ],
        },
      });
      res.json({ following: false, isFriend: false, relationship: "NONE" });
    } catch (error) {
      logger.error("Error unfollowing Learning Quest learner:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to unfollow this learner" });
    }
  });

  app.get("/api/language-quest/analytics", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    const requestedClassroomId = text(req.query.classroomId, 100);
    const requestedCourseId = text(req.query.courseId, 100);
    try {
      const classrooms = await prisma.languageQuestClassroom.findMany({
        where: jwtUser.role === "ADMIN" ? {} : { teacherId: jwtUser.userId },
        orderBy: [{ active: "desc" }, { name: "asc" }],
        include: {
          focusCourse: { select: { id: true, title: true } },
          members: {
            where: { user: { isActive: true } },
            select: {
              user: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  languageQuestAvatar: true,
                },
              },
            },
          },
        },
      });
      const selectedClassroom = requestedClassroomId
        ? classrooms.find((classroom: any) => classroom.id === requestedClassroomId)
        : null;
      if (requestedClassroomId && !selectedClassroom) {
        res.status(404).json({ error: "Classroom not found" });
        return;
      }

      const courses = await prisma.languageQuestCourse.findMany({
        where: jwtUser.role === "ADMIN"
          ? {}
          : { OR: [{ published: true }, { createdById: jwtUser.userId }] },
        orderBy: [{ published: "desc" }, { category: "asc" }, { title: "asc" }],
        select: { id: true, title: true, category: true, language: true, imageEmoji: true, published: true },
      });
      const effectiveCourseId = requestedCourseId;
      const selectedCourse = effectiveCourseId
        ? courses.find((course: any) => course.id === effectiveCourseId)
        : null;
      if (effectiveCourseId && !selectedCourse) {
        res.status(404).json({ error: "Course not found" });
        return;
      }

      const scopedMemberRows = selectedClassroom
        ? selectedClassroom.members
        : jwtUser.role === "TEACHER"
          ? classrooms.flatMap((classroom: any) => classroom.members)
          : [];
      const scopedMembers = new Map<string, any>();
      scopedMemberRows.forEach((membership: any) => scopedMembers.set(membership.user.id, membership.user));
      const scopedUserIds = selectedClassroom || jwtUser.role === "TEACHER"
        ? [...scopedMembers.keys()]
        : null;

      const progressRows = await prisma.languageQuestChallengeProgress.findMany({
        where: {
          ...(scopedUserIds ? { userId: { in: scopedUserIds } } : {}),
          ...(selectedCourse ? { challenge: { lesson: { unit: { courseId: selectedCourse.id } } } } : {}),
          attempts: { gt: 0 },
          user: { isActive: true },
        },
        select: {
          userId: true,
          attempts: true,
          correctAttempts: true,
          wrongAttempts: true,
          lastAttemptAt: true,
          user: {
            select: { id: true, firstName: true, lastName: true, languageQuestAvatar: true },
          },
          challenge: {
            select: {
              id: true,
              type: true,
              question: true,
              lesson: {
                select: {
                  id: true,
                  title: true,
                  unit: {
                    select: {
                      id: true,
                      title: true,
                      course: { select: { id: true, title: true, imageEmoji: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });

      type AnalyticsBucket = {
        attempts: number;
        correctAttempts: number;
        wrongAttempts: number;
        learners: Set<string>;
        questions: Set<string>;
        lastAttemptAt: Date | null;
      };
      const bucket = (): AnalyticsBucket => ({
        attempts: 0,
        correctAttempts: 0,
        wrongAttempts: 0,
        learners: new Set<string>(),
        questions: new Set<string>(),
        lastAttemptAt: null,
      });
      const add = (target: AnalyticsBucket, row: any) => {
        target.attempts += row.attempts;
        target.correctAttempts += row.correctAttempts;
        target.wrongAttempts += row.wrongAttempts;
        target.learners.add(row.userId);
        target.questions.add(row.challenge.id);
        if (!target.lastAttemptAt || row.lastAttemptAt > target.lastAttemptAt) target.lastAttemptAt = row.lastAttemptAt;
      };
      const serialize = (target: AnalyticsBucket) => ({
        attempts: target.attempts,
        correctAttempts: target.correctAttempts,
        wrongAttempts: target.wrongAttempts,
        accuracyPercent: languageQuestAnalyticsAccuracyPercent(target.correctAttempts, target.attempts),
        learnerCount: target.learners.size,
        questionCount: target.questions.size,
        lastAttemptAt: target.lastAttemptAt,
        status: languageQuestAnalyticsStatus(target.attempts, target.correctAttempts),
      });

      const overall = bucket();
      const skillBuckets = new Map<string, AnalyticsBucket>();
      const lessonBuckets = new Map<string, AnalyticsBucket & Record<string, any>>();
      const questionBuckets = new Map<string, AnalyticsBucket & Record<string, any>>();
      const learnerBuckets = new Map<string, AnalyticsBucket & Record<string, any>>();
      progressRows.forEach((row: any) => {
        add(overall, row);
        const challenge = row.challenge;
        const lesson = challenge.lesson;
        const unit = lesson.unit;
        const course = unit.course;

        const skill = skillBuckets.get(challenge.type) ?? bucket();
        add(skill, row);
        skillBuckets.set(challenge.type, skill);

        const lessonBucket = lessonBuckets.get(lesson.id) ?? Object.assign(bucket(), {
          lessonId: lesson.id,
          lessonTitle: lesson.title,
          unitTitle: unit.title,
          courseId: course.id,
          courseTitle: course.title,
        });
        add(lessonBucket, row);
        lessonBuckets.set(lesson.id, lessonBucket);

        const questionBucket = questionBuckets.get(challenge.id) ?? Object.assign(bucket(), {
          challengeId: challenge.id,
          question: challenge.question,
          type: challenge.type,
          lessonTitle: lesson.title,
          unitTitle: unit.title,
          courseId: course.id,
          courseTitle: course.title,
        });
        add(questionBucket, row);
        questionBuckets.set(challenge.id, questionBucket);

        const learnerBucket = learnerBuckets.get(row.userId) ?? Object.assign(bucket(), {
          userId: row.userId,
          name: `${row.user.firstName} ${row.user.lastName}`.trim(),
          avatarId: row.user.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
        });
        add(learnerBucket, row);
        learnerBuckets.set(row.userId, learnerBucket);
      });

      scopedMembers.forEach((member: any, userId: string) => {
        if (!learnerBuckets.has(userId)) {
          learnerBuckets.set(userId, Object.assign(bucket(), {
            userId,
            name: `${member.firstName} ${member.lastName}`.trim(),
            avatarId: member.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
          }));
        }
      });

      const questions = [...questionBuckets.values()]
        .map((entry: any) => ({
          challengeId: entry.challengeId,
          question: entry.question,
          type: entry.type,
          skillLabel: LANGUAGE_QUEST_SKILL_LABELS[entry.type as LanguageQuestChallengeType] || "Practice",
          lessonTitle: entry.lessonTitle,
          unitTitle: entry.unitTitle,
          courseId: entry.courseId,
          courseTitle: entry.courseTitle,
          ...serialize(entry),
        }))
        .sort((left, right) =>
          (left.accuracyPercent ?? 101) - (right.accuracyPercent ?? 101)
          || right.wrongAttempts - left.wrongAttempts
          || right.attempts - left.attempts,
        );
      const learners = [...learnerBuckets.values()]
        .map((entry: any) => ({
          userId: entry.userId,
          name: entry.name,
          avatarId: entry.avatarId,
          ...serialize(entry),
        }))
        .sort((left, right) =>
          (left.accuracyPercent ?? -1) - (right.accuracyPercent ?? -1)
          || right.wrongAttempts - left.wrongAttempts
          || left.name.localeCompare(right.name),
        );

      res.json({
        filters: {
          classrooms: classrooms.map((classroom: any) => ({
            id: classroom.id,
            name: classroom.name,
            active: classroom.active,
            memberCount: classroom.members.length,
            focusCourseId: classroom.focusCourseId,
            focusCourseTitle: classroom.focusCourse?.title || null,
          })),
          courses,
        },
        selection: {
          classroomId: selectedClassroom?.id || null,
          classroomLabel: selectedClassroom?.name || (jwtUser.role === "ADMIN" ? "All learners" : "All my classrooms"),
          courseId: selectedCourse?.id || null,
          courseLabel: selectedCourse?.title || "All courses",
        },
        summary: {
          ...serialize(overall),
          learnerCount: scopedUserIds ? scopedUserIds.length : overall.learners.size,
          activeLearnerCount: overall.learners.size,
          needsReviewCount: questions.filter((question) => question.status === "NEEDS_REVIEW").length,
        },
        skills: [...skillBuckets.entries()]
          .map(([type, entry]) => ({
            type,
            label: LANGUAGE_QUEST_SKILL_LABELS[type as LanguageQuestChallengeType] || "Practice",
            ...serialize(entry),
          }))
          .sort((left, right) => (left.accuracyPercent ?? 101) - (right.accuracyPercent ?? 101)),
        lessons: [...lessonBuckets.values()]
          .map((entry: any) => ({
            lessonId: entry.lessonId,
            lessonTitle: entry.lessonTitle,
            unitTitle: entry.unitTitle,
            courseId: entry.courseId,
            courseTitle: entry.courseTitle,
            ...serialize(entry),
          }))
          .sort((left, right) =>
            (left.accuracyPercent ?? 101) - (right.accuracyPercent ?? 101)
            || right.wrongAttempts - left.wrongAttempts,
          ),
        questions: questions.slice(0, 75),
        learners,
      });
    } catch (error) {
      logger.error("Error loading Learning Quest analytics:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load Learning Quest analytics" });
    }
  });

  app.get("/api/language-quest/classrooms", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const classrooms = await prisma.languageQuestClassroom.findMany({
        where: jwtUser.role === "ADMIN" ? {} : { teacherId: jwtUser.userId },
        orderBy: [{ active: "desc" }, { updatedAt: "desc" }],
        include: {
          teacher: { select: { firstName: true, lastName: true } },
          focusCourse: { select: { id: true, title: true, imageEmoji: true, published: true } },
          _count: { select: { members: true } },
        },
      });
      const courses = await prisma.languageQuestCourse.findMany({
        where: { published: true },
        orderBy: { title: "asc" },
        select: { id: true, title: true, imageEmoji: true },
      });
      res.json({
        courses,
        classrooms: classrooms.map((classroom: any) => ({
          id: classroom.id,
          name: classroom.name,
          joinCode: classroom.joinCode,
          active: classroom.active,
          memberCount: classroom._count.members,
          teacherName: `${classroom.teacher.firstName} ${classroom.teacher.lastName}`.trim(),
          focusCourse: classroom.focusCourse,
          updatedAt: classroom.updatedAt,
          canEdit: jwtUser.role === "ADMIN" || classroom.teacherId === jwtUser.userId,
        })),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest classrooms:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load classrooms" });
    }
  });

  app.post("/api/language-quest/classrooms", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    const name = text(req.body?.name, 100);
    const focusCourseId = text(req.body?.focusCourseId, 100) || null;
    if (!name) { res.status(400).json({ error: "Classroom name is required" }); return; }
    try {
      if (focusCourseId) {
        const course = await prisma.languageQuestCourse.findFirst({ where: { id: focusCourseId, published: true }, select: { id: true } });
        if (!course) { res.status(400).json({ error: "Choose a published focus course" }); return; }
      }
      let classroom: any;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          classroom = await prisma.languageQuestClassroom.create({
            data: { name, teacherId: jwtUser.userId, focusCourseId, joinCode: languageQuestJoinCode() },
          });
          break;
        } catch (error: any) {
          if (error?.code !== "P2002" || attempt === 3) throw error;
        }
      }
      await createAuditLog(jwtUser.userId, jwtUser.email, "CREATE", "LANGUAGE_QUEST_CLASSROOM", classroom.id,
        `Created Learning Quest classroom '${name}'.`, req.ip || null, req.headers["user-agent"] || null);
      res.status(201).json(classroom);
    } catch (error) {
      logger.error("Error creating Learning Quest classroom:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to create classroom" });
    }
  });

  app.patch("/api/language-quest/classrooms/:id", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    const name = req.body?.name === undefined ? undefined : text(req.body.name, 100);
    const focusCourseId = req.body?.focusCourseId === undefined ? undefined : (text(req.body.focusCourseId, 100) || null);
    const active = typeof req.body?.active === "boolean" ? req.body.active : undefined;
    if (name !== undefined && !name) { res.status(400).json({ error: "Classroom name cannot be empty" }); return; }
    try {
      const existing = await prisma.languageQuestClassroom.findUnique({ where: { id: req.params.id } });
      if (!existing) { res.status(404).json({ error: "Classroom not found" }); return; }
      if (jwtUser.role !== "ADMIN" && existing.teacherId !== jwtUser.userId) {
        res.status(403).json({ error: "You can only manage your own classrooms" });
        return;
      }
      if (focusCourseId) {
        const course = await prisma.languageQuestCourse.findFirst({ where: { id: focusCourseId, published: true }, select: { id: true } });
        if (!course) { res.status(400).json({ error: "Choose a published focus course" }); return; }
      }
      const classroom = await prisma.languageQuestClassroom.update({
        where: { id: existing.id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(focusCourseId !== undefined ? { focusCourseId } : {}),
          ...(active !== undefined ? { active } : {}),
        },
      });
      res.json(classroom);
    } catch (error) {
      logger.error("Error updating Learning Quest classroom:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to update classroom" });
    }
  });

  app.get("/api/language-quest/classrooms/:id", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const classroom = await prisma.languageQuestClassroom.findUnique({
        where: { id: req.params.id },
        include: {
          teacher: { select: { firstName: true, lastName: true } },
          focusCourse: {
            include: { units: { include: { lessons: { include: { challenges: { select: { id: true } } } } } } },
          },
          members: {
            orderBy: { joinedAt: "asc" },
            include: {
              user: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  isActive: true,
                  languageQuestAvatar: true,
                  languageQuestProgress: true,
                  languageQuestChallenges: {
                    where: { completed: true },
                    select: { challengeId: true },
                  },
                },
              },
            },
          },
          challenges: { orderBy: { createdAt: "desc" } },
        },
      });
      if (!classroom) { res.status(404).json({ error: "Classroom not found" }); return; }
      if (jwtUser.role !== "ADMIN" && classroom.teacherId !== jwtUser.userId) {
        res.status(403).json({ error: "You can only view your own classroom roster" });
        return;
      }
      const focusChallengeIds = new Set<string>(
        classroom.focusCourse?.units.flatMap((unit: any) =>
          unit.lessons.flatMap((lesson: any) => lesson.challenges.map((challenge: any) => challenge.id)),
        ) || [],
      );
      const classroomMemberIds = classroom.members.map((membership: any) => membership.user.id);
      const attempts = await prisma.languageQuestChallengeProgress.findMany({
        where: {
          userId: { in: classroomMemberIds },
          ...(classroom.focusCourseId ? { challenge: { lesson: { unit: { courseId: classroom.focusCourseId } } } } : {}),
          lastAttemptAt: { gte: new Date(Date.now() - 14 * 86400000) },
        },
        select: {
          userId: true, attempts: true, wrongAttempts: true, completed: true, lastAttemptAt: true,
          challenge: { select: { type: true, lesson: { select: { title: true } } } },
        },
      });
      const byLearner = new Map<string, typeof attempts>();
      for (const row of attempts) {
        if (!byLearner.has(row.userId)) byLearner.set(row.userId, []);
        byLearner.get(row.userId)!.push(row);
      }
      const challenges = await Promise.all(classroom.challenges.map(async (challenge: any) => {
        const progressXp = await classroomChallengeProgress(prisma, {
          ...challenge,
          classroom: { focusCourseId: classroom.focusCourseId },
        }, classroomMemberIds);
        return {
          id: challenge.id,
          title: challenge.title,
          description: challenge.description,
          targetXp: challenge.targetXp,
          rewardLabel: challenge.rewardLabel,
          startsAt: challenge.startsAt,
          endsAt: challenge.endsAt,
          active: challenge.active,
          progressXp,
          progressPercent: Math.min(100, Math.round((progressXp / challenge.targetXp) * 100)),
          complete: progressXp >= challenge.targetXp,
        };
      }));
      res.json({
        id: classroom.id,
        name: classroom.name,
        joinCode: classroom.joinCode,
        active: classroom.active,
        teacherName: `${classroom.teacher.firstName} ${classroom.teacher.lastName}`.trim(),
        focusCourse: classroom.focusCourse ? {
          id: classroom.focusCourse.id,
          title: classroom.focusCourse.title,
          imageEmoji: classroom.focusCourse.imageEmoji,
          published: classroom.focusCourse.published,
          challengeCount: focusChallengeIds.size,
        } : null,
        challenges,
        members: classroom.members.map((membership: any) => {
          const completedIds = membership.user.languageQuestChallenges.map((row: any) => row.challengeId);
          const focusCompleted = focusChallengeIds.size
            ? completedIds.filter((id: string) => focusChallengeIds.has(id)).length
            : completedIds.length;
          const denominator = focusChallengeIds.size || completedIds.length;
          const recentAttempts = byLearner.get(membership.user.id) ?? [];
          const lastAttempt = recentAttempts.reduce((last: Date | null, row: { lastAttemptAt: Date }) =>
            !last || row.lastAttemptAt > last ? row.lastAttemptAt : last, null);
          return {
            intervention: membership.user.isActive
              ? recommendIntervention(recentAttempts, membership.joinedAt, new Date(), Boolean(classroom.focusCourseId))
              : null,
            userId: membership.user.id,
            name: `${membership.user.firstName} ${membership.user.lastName}`.trim(),
            avatarId: membership.user.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
            active: membership.user.isActive,
            joinedAt: membership.joinedAt,
            points: membership.user.languageQuestProgress?.points || 0,
            currentStreak: membership.user.languageQuestProgress?.currentStreak || 0,
            bestStreak: membership.user.languageQuestProgress?.bestStreak || 0,
            lastPlayedDate: lastAttempt ?? membership.user.languageQuestProgress?.lastPlayedDate ?? null,
            completedChallenges: completedIds.length,
            focusCompleted,
            focusProgressPercent: denominator ? Math.round((focusCompleted / denominator) * 100) : 0,
          };
        }),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest classroom roster:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load classroom roster" });
    }
  });

  app.post("/api/language-quest/classrooms/:id/challenges", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    const title = text(req.body?.title, 120);
    const description = nullableText(req.body?.description, 300);
    const rewardLabel = nullableText(req.body?.rewardLabel, 80);
    const targetXp = Number(req.body?.targetXp);
    const durationDays = Number(req.body?.durationDays);
    if (!title) { res.status(400).json({ error: "Challenge title is required" }); return; }
    if (!Number.isInteger(targetXp) || targetXp < 30 || targetXp > 10_000) {
      res.status(400).json({ error: "Target XP must be between 30 and 10,000" });
      return;
    }
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 30) {
      res.status(400).json({ error: "Challenge duration must be between 1 and 30 days" });
      return;
    }
    try {
      const classroom = await prisma.languageQuestClassroom.findUnique({
        where: { id: req.params.id },
        select: { id: true, name: true, teacherId: true, active: true },
      });
      if (!classroom) { res.status(404).json({ error: "Classroom not found" }); return; }
      if (jwtUser.role !== "ADMIN" && classroom.teacherId !== jwtUser.userId) {
        res.status(403).json({ error: "You can only manage your own classroom" });
        return;
      }
      if (!classroom.active) { res.status(409).json({ error: "Activate the classroom before starting a challenge" }); return; }
      const startsAt = new Date();
      const challenge = await prisma.languageQuestClassroomChallenge.create({
        data: {
          classroomId: classroom.id,
          title,
          description,
          rewardLabel,
          targetXp,
          startsAt,
          endsAt: new Date(startsAt.getTime() + durationDays * 24 * 60 * 60 * 1000),
        },
      });
      await createAuditLog(
        jwtUser.userId, jwtUser.email, "CREATE", "LANGUAGE_QUEST_CLASSROOM_CHALLENGE",
        challenge.id, `Started team challenge '${title}' for ${classroom.name}.`,
        req.ip || null, req.headers["user-agent"] || null,
      );
      res.status(201).json(challenge);
    } catch (error) {
      logger.error("Error creating Learning Quest classroom challenge:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to create classroom challenge" });
    }
  });

  app.patch("/api/language-quest/classrooms/:id/challenges/:challengeId", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    if (typeof req.body?.active !== "boolean") {
      res.status(400).json({ error: "Challenge active status is required" });
      return;
    }
    try {
      const classroom = await prisma.languageQuestClassroom.findUnique({
        where: { id: req.params.id },
        select: { teacherId: true },
      });
      if (!classroom) { res.status(404).json({ error: "Classroom not found" }); return; }
      if (jwtUser.role !== "ADMIN" && classroom.teacherId !== jwtUser.userId) {
        res.status(403).json({ error: "You can only manage your own classroom" });
        return;
      }
      const updated = await prisma.languageQuestClassroomChallenge.updateMany({
        where: { id: req.params.challengeId, classroomId: req.params.id },
        data: { active: req.body.active },
      });
      if (!updated.count) { res.status(404).json({ error: "Classroom challenge not found" }); return; }
      res.json({ success: true });
    } catch (error) {
      logger.error("Error updating Learning Quest classroom challenge:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to update classroom challenge" });
    }
  });

  app.delete("/api/language-quest/classrooms/:id/members/:userId", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const classroom = await prisma.languageQuestClassroom.findUnique({ where: { id: req.params.id }, select: { teacherId: true } });
      if (!classroom) { res.status(404).json({ error: "Classroom not found" }); return; }
      if (jwtUser.role !== "ADMIN" && classroom.teacherId !== jwtUser.userId) {
        res.status(403).json({ error: "You can only manage your own classroom roster" });
        return;
      }
      await prisma.languageQuestClassroomMember.deleteMany({
        where: { classroomId: req.params.id, userId: req.params.userId },
      });
      res.json({ success: true });
    } catch (error) {
      logger.error("Error removing Learning Quest classroom member:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to remove learner" });
    }
  });

  app.get("/api/language-quest/admin/learners", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (jwtUser.role !== "ADMIN") { res.status(403).json({ error: "Administrator access required" }); return; }
    const query = text(req.query.q, 100);
    const status = text(req.query.status, 20).toUpperCase();
    const courseId = text(req.query.courseId, 60);
    // "external" (default) matches the original scope of this page — public
    // self-signup learners, whose account lifecycle (deactivate/terminate)
    // lives here. "all" widens the list to every account with any Language
    // Quest activity — students, teachers, everyone — purely so an admin can
    // see and filter by course; the account-management actions below stay
    // restricted to external learners regardless of which scope is loaded.
    const scope = text(req.query.scope, 20).toLowerCase() === "all" ? "all" : "external";
    try {
      const learners = await prisma.user.findMany({
        where: {
          ...(scope === "external" ? { isExternalLearner: true } : { languageQuestProgress: { isNot: null } }),
          ...(status === "ACTIVE" ? { isActive: true } : status === "INACTIVE" ? { isActive: false } : {}),
          ...(courseId ? { languageQuestProgress: { activeCourseId: courseId } } : {}),
          ...(query ? {
            OR: [
              { firstName: { contains: query, mode: "insensitive" } },
              { lastName: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
            ],
          } : {}),
        },
        orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          role: true,
          isActive: true,
          isExternalLearner: true,
          languageQuestAvatar: true,
          languageQuestBio: true,
          lastLoginAt: true,
          createdAt: true,
          languageQuestProgress: {
            include: {
              activeCourse: { select: { id: true, code: true, title: true, language: true, category: true, imageEmoji: true } },
            },
          },
          languageQuestChallenges: { where: { completed: true }, select: { id: true } },
          languageQuestMemberships: {
            select: { classroom: { select: { id: true, name: true } } },
          },
        },
      } as any);

      // Beyond "what course are they on right now", pull each learner's full
      // course history (every course they've ever earned XP in) so an admin
      // can spot patterns like course-hopping or which courses actually hold
      // attention — the activeCourse alone only shows the most recent one.
      const learnerIds = learners.map((learner: any) => learner.id);
      const xpByUserCourse = learnerIds.length
        ? await prisma.languageQuestXpEvent.groupBy({
            by: ["userId", "courseId"],
            where: { userId: { in: learnerIds }, courseId: { not: null } },
            _sum: { points: true },
            _max: { occurredAt: true },
          })
        : [];
      const courseIds = [...new Set(xpByUserCourse.map((row: any) => row.courseId).filter(Boolean))];
      const courses = courseIds.length
        ? await prisma.languageQuestCourse.findMany({
            where: { id: { in: courseIds as string[] } },
            select: { id: true, code: true, title: true, language: true, imageEmoji: true },
          })
        : [];
      const courseById = new Map(courses.map((course: any) => [course.id, course]));
      const historyByUser = new Map<string, any[]>();
      for (const row of xpByUserCourse) {
        const course = courseById.get(row.courseId as string);
        if (!course) continue;
        const list = historyByUser.get(row.userId) ?? [];
        list.push({
          course,
          points: row._sum.points ?? 0,
          lastActivityAt: row._max.occurredAt,
        });
        historyByUser.set(row.userId, list);
      }
      for (const list of historyByUser.values()) {
        list.sort((a, b) => b.points - a.points);
      }

      res.json({
        learners: learners.map((learner: any) => ({
          id: learner.id,
          name: `${learner.firstName} ${learner.lastName}`.trim(),
          email: learner.email,
          role: learner.role,
          isExternalLearner: learner.isExternalLearner,
          active: learner.isActive,
          avatarId: learner.languageQuestAvatar || DEFAULT_LANGUAGE_QUEST_AVATAR,
          bio: learner.languageQuestBio || "",
          points: learner.languageQuestProgress?.points || 0,
          rewards: languageQuestRewardProgress(learner.languageQuestProgress?.points || 0),
          currentStreak: learner.languageQuestProgress?.currentStreak || 0,
          lastPlayedDate: learner.languageQuestProgress?.lastPlayedDate || null,
          completedChallenges: learner.languageQuestChallenges.length,
          lastLoginAt: learner.lastLoginAt,
          createdAt: learner.createdAt,
          classrooms: learner.languageQuestMemberships.map((membership: any) => membership.classroom),
          activeCourse: learner.languageQuestProgress?.activeCourse || null,
          courseHistory: historyByUser.get(learner.id) ?? [],
        })),
      });
    } catch (error) {
      logger.error("Error loading Learning Quest learners:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load learner accounts" });
    }
  });

  app.patch("/api/language-quest/admin/learners/:id/status", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (jwtUser.role !== "ADMIN") { res.status(403).json({ error: "Administrator access required" }); return; }
    if (typeof req.body?.active !== "boolean") { res.status(400).json({ error: "Active status is required" }); return; }
    try {
      const learner = await prisma.user.findFirst({
        where: { id: req.params.id, isExternalLearner: true },
        select: { id: true, email: true, firstName: true, lastName: true },
      });
      if (!learner) { res.status(404).json({ error: "Learning Quest learner not found" }); return; }
      await prisma.$transaction([
        prisma.user.update({ where: { id: learner.id }, data: { isActive: req.body.active } }),
        ...(req.body.active ? [] : [
          prisma.authSession.updateMany({ where: { userId: learner.id, revokedAt: null }, data: { revokedAt: new Date() } }),
        ]),
      ]);
      await createAuditLog(jwtUser.userId, jwtUser.email, "UPDATE", "PUBLIC_LEARNER_ACCOUNT", learner.id,
        `${req.body.active ? "Reactivated" : "Deactivated"} Learning Quest learner '${learner.firstName} ${learner.lastName}' (${learner.email}).`,
        req.ip || null, req.headers["user-agent"] || null, req.body.active ? "SUCCESS" : "WARNING");
      res.json({ success: true, active: req.body.active });
    } catch (error) {
      logger.error("Error updating Learning Quest learner status:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to update learner status" });
    }
  });

  app.patch("/api/language-quest/admin/learners/:id/xp", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (jwtUser.role !== "ADMIN") { res.status(403).json({ error: "Administrator access required" }); return; }
    const requestedDelta = Number(req.body?.delta);
    const reason = text(req.body?.reason, 240);
    if (!Number.isInteger(requestedDelta) || requestedDelta === 0 || Math.abs(requestedDelta) > 10_000) {
      res.status(400).json({ error: "XP change must be a whole number from -10,000 to 10,000, excluding zero" });
      return;
    }
    if (reason.length < 8) {
      res.status(400).json({ error: "Add a short reason (at least 8 characters) for the audit record" });
      return;
    }
    try {
      const learner = await prisma.user.findFirst({
        where: { id: req.params.id, role: { not: "ADMIN" } },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      if (!learner) { res.status(404).json({ error: "Learner not found" }); return; }
      await getProgress(prisma, learner.id);
      const result = await prisma.$transaction(async (tx: any) => {
        const rows: any[] = await tx.$queryRaw`
          SELECT * FROM "LanguageQuestUserProgress" WHERE "userId" = ${learner.id} FOR UPDATE
        `;
        const progress = rows[0];
        const adjustment = languageQuestXpAdjustment(progress?.points || 0, requestedDelta);
        if (!adjustment) return null;
        const updated = await tx.languageQuestUserProgress.update({
          where: { userId: learner.id },
          data: { points: adjustment.nextPoints },
        });
        await tx.languageQuestXpEvent.create({
          data: {
            userId: learner.id,
            source: "ADMIN_ADJUSTMENT",
            sourceId: jwtUser.userId,
            points: adjustment.appliedDelta,
          },
        });
        return { updated, adjustment };
      });
      if (!result) {
        res.status(409).json({ error: "That change would leave the learner's XP unchanged" });
        return;
      }
      const learnerName = `${learner.firstName} ${learner.lastName}`.trim();
      await createAuditLog(
        jwtUser.userId,
        jwtUser.email,
        "UPDATE",
        "LANGUAGE_QUEST_XP",
        learner.id,
        `Adjusted ${learnerName}'s Learning Quest XP by ${result.adjustment.appliedDelta}. Reason: ${reason}`,
        req.ip || null,
        req.headers["user-agent"] || null,
        "WARNING",
      );
      res.json({
        points: result.updated.points,
        appliedDelta: result.adjustment.appliedDelta,
        rewards: languageQuestRewardProgress(result.updated.points),
      });
    } catch (error) {
      logger.error("Error adjusting Learning Quest XP:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to adjust learner XP" });
    }
  });

  app.delete("/api/language-quest/admin/learners/:id", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (jwtUser.role !== "ADMIN") { res.status(403).json({ error: "Administrator access required" }); return; }
    try {
      const learner = await prisma.user.findFirst({
        where: { id: req.params.id, isExternalLearner: true },
        select: { id: true, email: true, firstName: true, lastName: true, isActive: true },
      });
      if (!learner) { res.status(404).json({ error: "Learning Quest learner not found" }); return; }
      if (learner.isActive) {
        res.status(409).json({ error: "Deactivate this learner before permanently terminating the account" });
        return;
      }
      const label = `${learner.firstName} ${learner.lastName}`.trim();
      await prisma.user.delete({ where: { id: learner.id } });
      await createAuditLog(jwtUser.userId, jwtUser.email, "DELETE", "PUBLIC_LEARNER_ACCOUNT", learner.id,
        `Permanently terminated inactive Learning Quest learner '${label}' (${learner.email}).`,
        req.ip || null, req.headers["user-agent"] || null, "WARNING");
      res.json({ success: true });
    } catch (error) {
      logger.error("Error terminating Learning Quest learner:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to terminate learner account" });
    }
  });

  app.post("/api/language-quest/manage/preview", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    const { value, error } = normalizeCourseDraft({
      title: req.body?.title || "Preview", language: req.body?.language, accentColor: req.body?.accentColor,
      units: [{ title: "Preview", lessons: [req.body?.lesson] }],
    });
    const draft = value?.units[0].lessons[0];
    if (!value || !draft?.challenges.length) {
      res.status(400).json({ error: error || "Add a question to preview this lesson" });
      return;
    }
    const lesson = {
      ...draft, id: "preview", unit: { course: { ...value, id: "preview" } },
      challenges: draft.challenges.map((challenge, index) => ({
        ...challenge, id: String(index),
        options: challenge.options.map((option, i) => ({ ...option, id: String(i) })),
      })),
    };
    const progress = { hearts: LANGUAGE_QUEST_MAX_HEARTS, points: 0, currentStreak: 0, bestStreak: 0, activeCourseId: null };
    if (req.body.challengeId === undefined) {
      res.json(lessonPayload(lesson, progress, new Set()));
      return;
    }
    const challenge = lesson.challenges.find(item => item.id === req.body.challengeId);
    if (!challenge) { res.status(400).json({ error: "Unknown preview question" }); return; }
    const graded = gradeLessonChallenge(challenge, req.body.answer);
    if ("error" in graded) { res.status(graded.status).json({ error: graded.error }); return; }
    res.json({ ...graded, profile: profileJson(progress), pointsAwarded: 0, unlockedRewardIds: [] });
  });

  app.post("/api/language-quest/challenges/:id/report", authMiddleware, async (req, res) => {
    const user = (req as any).user as JwtPayload;
    const reason = req.body?.reason;
    const details = text(req.body?.details, 600);
    if (!questReportReasons.includes(reason) || (reason === "Other" && !details)) {
      res.status(400).json({ error: "Select an issue and describe any other problem" });
      return;
    }
    try {
      const challenge = await prisma.languageQuestChallenge.findUnique({
        where: { id: req.params.id }, include: { lesson: { include: { unit: { include: { course: true } } } } },
      });
      if (!challenge || !(await canAccessLanguageQuestCourse(prisma, user, challenge.lesson.unit.course))
        || await lessonLockMessage(prisma, user, challenge.lesson)) {
        res.status(404).json({ error: "Question not available" });
        return;
      }
      const key = { userId: user.userId, challengeId: challenge.id };
      await prisma.languageQuestQuestionReport.upsert({
        where: { userId_challengeId: key }, create: { ...key, reason, details }, update: { reason, details, resolvedAt: null },
      });
      res.json({ submitted: true });
    } catch (error) {
      logger.error("Question report failed", error);
      res.status(500).json({ error: "Could not send this report. Please retry." });
    }
  });

  const reportScope = (user: JwtPayload) => user.role === "ADMIN" ? {} : {
    challenge: { lesson: { unit: { course: { createdById: user.userId } } } },
  };

  app.get("/api/language-quest/manage/reports", authMiddleware, async (req, res) => {
    const user = (req as any).user as JwtPayload;
    if (!isManager(user.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const reports = await prisma.languageQuestQuestionReport.findMany({
        where: { ...reportScope(user), resolvedAt: null }, orderBy: { updatedAt: "asc" }, take: 100,
        select: {
          id: true, reason: true, details: true, updatedAt: true,
          challenge: { select: {
            id: true, question: true, order: true, lesson: { select: {
              title: true, unit: { select: { title: true, course: { select: { id: true, title: true } } } },
            } },
          } },
        },
      });
      res.json(reports);
    } catch (error) {
      logger.error("Question reports unavailable", error);
      res.status(500).json({ error: "Could not load question reports" });
    }
  });

  app.patch("/api/language-quest/manage/reports/:id", authMiddleware, async (req, res) => {
    const user = (req as any).user as JwtPayload;
    if (!isManager(user.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const updatedAt = new Date(req.body?.updatedAt);
      if (!Number.isFinite(updatedAt.getTime())) { res.status(400).json({ error: "Missing report version" }); return; }
      const result = await prisma.languageQuestQuestionReport.updateMany({
        where: { ...reportScope(user), id: req.params.id, updatedAt, resolvedAt: null }, data: { resolvedAt: new Date() },
      });
      if (!result.count) { res.status(409).json({ error: "Report changed or unavailable. Refresh the list." }); return; }
      res.json({ resolved: true });
    } catch (error) {
      logger.error("Report resolution failed", error);
      res.status(500).json({ error: "Could not resolve report" });
    }
  });

  app.get("/api/language-quest/manage/courses", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      await ensureOfficialCoursesOnce(prisma);
      const courses = await prisma.languageQuestCourse.findMany({
        where: jwtUser.role === "ADMIN" ? {} : { createdById: jwtUser.userId },
        orderBy: { updatedAt: "desc" },
        include: { units: { include: { lessons: { include: { challenges: { select: { id: true } } } } } } },
      });
      res.json(courses.map((course: any) => ({
        id: course.id, code: course.code, title: course.title, description: course.description,
        language: course.language, category: course.category,
        imageEmoji: course.imageEmoji, accentColor: course.accentColor,
        published: course.published, official: course.createdById === null,
        reviewRequired: course.reviewRequired, reviewStatus: course.reviewStatus,
        reviewNote: course.reviewNote, submittedForReviewAt: course.submittedForReviewAt,
        reviewedAt: course.reviewedAt, canReview: jwtUser.role === "ADMIN",
        retired: RETIRED_OFFICIAL_COURSE_CODES.has(course.code), updatedAt: course.updatedAt,
        unitCount: course.units.length,
        lessonCount: course.units.reduce((sum: number, unit: any) => sum + unit.lessons.length, 0),
        challengeCount: course.units.reduce((sum: number, unit: any) => sum + unit.lessons.reduce((inner: number, lesson: any) => inner + lesson.challenges.length, 0), 0),
      })));
    } catch (error) {
      logger.error("Error listing managed Learning Quest courses:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load courses" });
    }
  });

  app.get("/api/language-quest/manage/courses/:id", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const course = await prisma.languageQuestCourse.findUnique({
        where: { id: req.params.id },
        include: {
          units: { orderBy: { order: "asc" }, include: {
            lessons: { orderBy: { order: "asc" }, include: {
              challenges: { orderBy: { order: "asc" }, include: { options: { orderBy: { order: "asc" } } } },
            } },
          } },
        },
      });
      if (!course) { res.status(404).json({ error: "Course not found" }); return; }
      if (jwtUser.role !== "ADMIN" && course.createdById !== jwtUser.userId) { res.status(403).json({ error: "You can only edit courses you created" }); return; }
      res.json({
        ...course,
        canReview: jwtUser.role === "ADMIN",
        retired: RETIRED_OFFICIAL_COURSE_CODES.has(course.code),
      });
    } catch (error) {
      logger.error("Error loading managed Learning Quest course:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to load the course editor" });
    }
  });

  async function saveCurriculum(
    courseId: string,
    draft: CourseDraft,
    courseUpdates: Record<string, any> = {},
    expectedUpdatedAt?: Date,
  ): Promise<any> {
    const conflict = (message: string) => Object.assign(new Error(message), { statusCode: 409 });
    const sequenceChanged = (currentItems: any[], draftItems: { id?: string }[]) =>
      currentItems.length !== draftItems.length || draftItems.some((item, index) => item.id !== currentItems[index]?.id);
    const removedIds = (currentItems: any[], savedIds: string[]) => {
      const saved = new Set(savedIds);
      return currentItems.map((item) => item.id).filter((id) => !saved.has(id));
    };

    return prisma.$transaction(async (tx: any) => {
      // Lock the course row before reading its curriculum. The editor sends the
      // updatedAt revision it loaded, so a second tab cannot silently overwrite
      // a newer save while this diff is being calculated.
      const lockedRows: any[] = await tx.$queryRaw`
        SELECT "updatedAt" FROM "LanguageQuestCourse" WHERE "id" = ${courseId} FOR UPDATE
      `;
      if (!lockedRows.length) throw Object.assign(new Error("Course not found"), { statusCode: 404 });
      if (expectedUpdatedAt && new Date(lockedRows[0].updatedAt).getTime() !== expectedUpdatedAt.getTime()) {
        throw conflict("This course was updated in another tab. Reload it before saving your changes.");
      }

      const current = await tx.languageQuestCourse.findUnique({
        where: { id: courseId },
        include: {
          units: { orderBy: { order: "asc" }, include: {
            lessons: { orderBy: { order: "asc" }, include: {
              challenges: { orderBy: { order: "asc" }, include: { options: { orderBy: { order: "asc" } } } },
            } },
          } },
        },
      });
      if (!current) throw Object.assign(new Error("Course not found"), { statusCode: 404 });

      const createdIds = new Map<string, string>();
      const trackIdentity = (item: DraftIdentity, id: string) => {
        if (!item.id && item.clientKey) createdIds.set(item.clientKey, id);
      };
      const unitMap = new Map(current.units.map((unit: any) => [unit.id, unit]));
      const lessonMap = new Map(current.units.flatMap((unit: any) => unit.lessons).map((lesson: any) => [lesson.id, lesson]));
      const challengeMap = new Map(current.units.flatMap((unit: any) => unit.lessons.flatMap((lesson: any) => lesson.challenges)).map((challenge: any) => [challenge.id, challenge]));
      const optionMap = new Map(current.units.flatMap((unit: any) => unit.lessons.flatMap((lesson: any) => lesson.challenges.flatMap((challenge: any) => challenge.options))).map((option: any) => [option.id, option]));

      for (const unit of draft.units) {
        const existingUnit: any = unit.id ? unitMap.get(unit.id) : null;
        if (unit.id && !existingUnit) throw conflict("A unit no longer belongs to this course");
        for (const lesson of unit.lessons) {
          const existingLesson: any = lesson.id ? lessonMap.get(lesson.id) : null;
          if (lesson.id && (!existingLesson || existingLesson.unitId !== unit.id)) throw conflict("A lesson no longer belongs to this unit");
          for (const challenge of lesson.challenges) {
            const existingChallenge: any = challenge.id ? challengeMap.get(challenge.id) : null;
            if (challenge.id && (!existingChallenge || existingChallenge.lessonId !== lesson.id)) throw conflict("A challenge no longer belongs to this lesson");
            for (const option of challenge.options) {
              const existingOption: any = option.id ? optionMap.get(option.id) : null;
              if (option.id && (!existingOption || existingOption.challengeId !== challenge.id)) throw conflict("An option no longer belongs to this challenge");
            }
          }
        }
      }

      const unitsReordered = sequenceChanged(current.units, draft.units);
      if (unitsReordered) {
        await tx.languageQuestUnit.updateMany({ where: { courseId }, data: { order: { increment: 10_000 } } });
      }
      const savedUnitIds: string[] = [];
      for (let unitOrder = 0; unitOrder < draft.units.length; unitOrder += 1) {
        const unitDraft = draft.units[unitOrder];
        const existingUnit: any = unitDraft.id ? unitMap.get(unitDraft.id) : null;
        const unitChanged = existingUnit && (
          unitsReordered || existingUnit.title !== unitDraft.title || existingUnit.description !== unitDraft.description
        );
        const unit = existingUnit
          ? (unitChanged
            ? await tx.languageQuestUnit.update({ where: { id: existingUnit.id }, data: { title: unitDraft.title, description: unitDraft.description, order: unitOrder } })
            : existingUnit)
          : await tx.languageQuestUnit.create({ data: { courseId, title: unitDraft.title, description: unitDraft.description, order: unitOrder } });
        savedUnitIds.push(unit.id);
        trackIdentity(unitDraft, unit.id);

        const currentLessons = existingUnit?.lessons ?? [];
        const lessonsReordered = sequenceChanged(currentLessons, unitDraft.lessons);
        if (lessonsReordered && currentLessons.length) {
          await tx.languageQuestLesson.updateMany({ where: { unitId: unit.id }, data: { order: { increment: 10_000 } } });
        }
        const savedLessonIds: string[] = [];
        for (let lessonOrder = 0; lessonOrder < unitDraft.lessons.length; lessonOrder += 1) {
          const lessonDraft = unitDraft.lessons[lessonOrder];
          const existingLesson: any = lessonDraft.id ? lessonMap.get(lessonDraft.id) : null;
          const lessonChanged = existingLesson && (
            lessonsReordered || existingLesson.title !== lessonDraft.title || existingLesson.description !== lessonDraft.description
            || existingLesson.conceptIntro !== lessonDraft.conceptIntro
          );
          const lesson = existingLesson
            ? (lessonChanged
              ? await tx.languageQuestLesson.update({ where: { id: existingLesson.id }, data: { title: lessonDraft.title, description: lessonDraft.description, conceptIntro: lessonDraft.conceptIntro, order: lessonOrder } })
              : existingLesson)
            : await tx.languageQuestLesson.create({ data: { unitId: unit.id, title: lessonDraft.title, description: lessonDraft.description, conceptIntro: lessonDraft.conceptIntro, order: lessonOrder } });
          savedLessonIds.push(lesson.id);
          trackIdentity(lessonDraft, lesson.id);

          const currentChallenges = existingLesson?.challenges ?? [];
          const challengesReordered = sequenceChanged(currentChallenges, lessonDraft.challenges);
          if (challengesReordered && currentChallenges.length) {
            await tx.languageQuestChallenge.updateMany({ where: { lessonId: lesson.id }, data: { order: { increment: 10_000 } } });
          }
          const savedChallengeIds: string[] = [];
          for (let challengeOrder = 0; challengeOrder < lessonDraft.challenges.length; challengeOrder += 1) {
            const challengeDraft = lessonDraft.challenges[challengeOrder];
            const existingChallenge: any = challengeDraft.id ? challengeMap.get(challengeDraft.id) : null;
            const challengeChanged = existingChallenge && (
              challengesReordered || existingChallenge.type !== challengeDraft.type || existingChallenge.question !== challengeDraft.question
              || existingChallenge.explanation !== challengeDraft.explanation || existingChallenge.hint !== challengeDraft.hint
            );
            const challenge = existingChallenge
              ? (challengeChanged
                ? await tx.languageQuestChallenge.update({ where: { id: existingChallenge.id }, data: { type: challengeDraft.type, question: challengeDraft.question, explanation: challengeDraft.explanation, hint: challengeDraft.hint, order: challengeOrder } })
                : existingChallenge)
              : await tx.languageQuestChallenge.create({ data: { lessonId: lesson.id, type: challengeDraft.type, question: challengeDraft.question, explanation: challengeDraft.explanation, hint: challengeDraft.hint, order: challengeOrder } });
            savedChallengeIds.push(challenge.id);
            trackIdentity(challengeDraft, challenge.id);

            const currentOptions = existingChallenge?.options ?? [];
            const optionsReordered = sequenceChanged(currentOptions, challengeDraft.options);
            if (optionsReordered && currentOptions.length) {
              await tx.languageQuestOption.updateMany({ where: { challengeId: challenge.id }, data: { order: { increment: 10_000 } } });
            }
            const savedOptionIds: string[] = [];
            for (let optionOrder = 0; optionOrder < challengeDraft.options.length; optionOrder += 1) {
              const optionDraft = challengeDraft.options[optionOrder];
              const existingOption: any = optionDraft.id ? optionMap.get(optionDraft.id) : null;
              const optionChanged = existingOption && (
                optionsReordered || existingOption.text !== optionDraft.text || existingOption.correct !== optionDraft.correct
                || existingOption.emoji !== optionDraft.emoji || existingOption.audioText !== optionDraft.audioText
              );
              const option = existingOption
                ? (optionChanged
                  ? await tx.languageQuestOption.update({ where: { id: existingOption.id }, data: { text: optionDraft.text, correct: optionDraft.correct, emoji: optionDraft.emoji, audioText: optionDraft.audioText, order: optionOrder } })
                  : existingOption)
                : await tx.languageQuestOption.create({ data: { challengeId: challenge.id, text: optionDraft.text, correct: optionDraft.correct, emoji: optionDraft.emoji, audioText: optionDraft.audioText, order: optionOrder } });
              savedOptionIds.push(option.id);
              trackIdentity(optionDraft, option.id);
            }
            const deletedOptions = removedIds(currentOptions, savedOptionIds);
            if (deletedOptions.length) await tx.languageQuestOption.deleteMany({ where: { id: { in: deletedOptions }, challengeId: challenge.id } });
          }
          const deletedChallenges = removedIds(currentChallenges, savedChallengeIds);
          if (deletedChallenges.length) await tx.languageQuestChallenge.deleteMany({ where: { id: { in: deletedChallenges }, lessonId: lesson.id } });
        }
        const deletedLessons = removedIds(currentLessons, savedLessonIds);
        if (deletedLessons.length) await tx.languageQuestLesson.deleteMany({ where: { id: { in: deletedLessons }, unitId: unit.id } });
      }
      const deletedUnits = removedIds(current.units, savedUnitIds);
      if (deletedUnits.length) await tx.languageQuestUnit.deleteMany({ where: { id: { in: deletedUnits }, courseId } });

      const saved = await tx.languageQuestCourse.update({
        where: { id: courseId },
        data: {
          title: draft.title, description: draft.description, language: draft.language,
          category: draft.category,
          imageEmoji: draft.imageEmoji, accentColor: draft.accentColor, published: draft.published,
          ...courseUpdates,
        },
      });
      return { ...saved, createdIds: Object.fromEntries(createdIds) };
    }, { timeout: 30_000 });
  }

  app.post("/api/language-quest/manage/courses", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    const normalized = normalizeCourseDraft(req.body);
    if (!normalized.value) { res.status(400).json({ error: normalized.error }); return; }
    try {
      const reviewRequired = jwtUser.role === "TEACHER";
      const draft = reviewRequired
        ? { ...normalized.value, published: false }
        : normalized.value;
      const slug = normalized.value.title.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "COURSE";
      let course: any;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          course = await prisma.languageQuestCourse.create({
            data: {
              code: `${slug}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
              title: normalized.value.title, description: normalized.value.description,
              language: normalized.value.language, category: normalized.value.category,
              imageEmoji: normalized.value.imageEmoji,
              accentColor: normalized.value.accentColor, published: false, createdById: jwtUser.userId,
              reviewRequired,
              reviewStatus: !reviewRequired && draft.published ? "APPROVED" : "DRAFT",
            },
          });
          break;
        } catch (error: any) {
          if (error?.code !== "P2002" || attempt === 2) throw error;
        }
      }
      const saved = await saveCurriculum(course.id, draft);
      await createAuditLog(jwtUser.userId, jwtUser.email, "CREATE", "LANGUAGE_QUEST_COURSE", saved.id, `Created Learning Quest course “${saved.title}”`, req.ip || null, req.headers["user-agent"] || null);
      res.status(201).json({
        id: saved.id,
        createdIds: saved.createdIds,
        updatedAt: saved.updatedAt,
        published: saved.published,
        reviewRequired: saved.reviewRequired,
        reviewStatus: saved.reviewStatus,
      });
    } catch (error) {
      logger.error("Error creating Learning Quest course:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to create the course" });
    }
  });

  app.put("/api/language-quest/manage/courses/:id", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    const normalized = normalizeCourseDraft(req.body);
    if (!normalized.value) { res.status(400).json({ error: normalized.error }); return; }
    const expectedUpdatedAt = new Date(req.body?.updatedAt);
    if (!req.body?.updatedAt || Number.isNaN(expectedUpdatedAt.getTime())) {
      res.status(400).json({ error: "Reload this course before saving changes" });
      return;
    }
    try {
      const course = await prisma.languageQuestCourse.findUnique({ where: { id: req.params.id } });
      if (!course) { res.status(404).json({ error: "Course not found" }); return; }
      if (jwtUser.role !== "ADMIN" && course.createdById !== jwtUser.userId) { res.status(403).json({ error: "You can only edit courses you created" }); return; }
      if (RETIRED_OFFICIAL_COURSE_CODES.has(course.code) && normalized.value.published) {
        res.status(409).json({ error: "This legacy course is retired and cannot be republished. Its learner progress is preserved for records." });
        return;
      }
      if (course.reviewRequired && normalized.value.published && course.reviewStatus !== "APPROVED") {
        res.status(409).json({ error: "This course must be approved by an administrator before it can be published" });
        return;
      }
      const teacherOwnedEdit = course.reviewRequired && jwtUser.role !== "ADMIN";
      const draft = teacherOwnedEdit
        ? { ...normalized.value, published: false }
        : normalized.value;
      const saved = await saveCurriculum(
        course.id,
        draft,
        teacherOwnedEdit ? languageQuestTeacherEditReviewData() : {},
        expectedUpdatedAt,
      );
      await createAuditLog(jwtUser.userId, jwtUser.email, "UPDATE", "LANGUAGE_QUEST_COURSE", saved.id, `Updated Learning Quest course “${saved.title}”`, req.ip || null, req.headers["user-agent"] || null);
      res.json({
        id: saved.id,
        createdIds: saved.createdIds,
        updatedAt: saved.updatedAt,
        published: saved.published,
        reviewRequired: saved.reviewRequired,
        reviewStatus: saved.reviewStatus,
      });
    } catch (error: any) {
      logger.error("Error updating Learning Quest course:", error);
      if (error?.statusCode) { res.status(error.statusCode).json({ error: error.message }); return; }
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to update the course" });
    }
  });

  app.post("/api/language-quest/manage/courses/:id/duplicate", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const source = await prisma.languageQuestCourse.findUnique({
        where: { id: req.params.id },
        include: {
          units: { orderBy: { order: "asc" }, include: {
            lessons: { orderBy: { order: "asc" }, include: {
              challenges: { orderBy: { order: "asc" }, include: { options: { orderBy: { order: "asc" } } } },
            } },
          } },
        },
      });
      if (!source) { res.status(404).json({ error: "Course not found" }); return; }
      if (jwtUser.role !== "ADMIN" && source.createdById !== jwtUser.userId) {
        res.status(403).json({ error: "You can only duplicate courses you created" });
        return;
      }
      const reviewRequired = jwtUser.role === "TEACHER";
      const slug = source.title.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "COURSE";
      let created: any;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          // Duplicating always hands ownership to whoever clicked "Duplicate"
          // (even for an official course an admin is copying) and always
          // starts the copy as an unpublished draft -- copying published
          // status across would let a half-renamed clone go live by accident.
          created = await prisma.languageQuestCourse.create({
            data: {
              code: `${slug}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
              title: `${source.title} (Copy)`,
              description: source.description,
              language: source.language,
              category: source.category,
              imageEmoji: source.imageEmoji,
              accentColor: source.accentColor,
              published: false,
              createdById: jwtUser.userId,
              reviewRequired,
              reviewStatus: "DRAFT",
              units: {
                create: source.units.map((unit: any) => ({
                  title: unit.title,
                  description: unit.description,
                  order: unit.order,
                  lessons: {
                    create: unit.lessons.map((lesson: any) => ({
                      title: lesson.title,
                      description: lesson.description,
                      conceptIntro: lesson.conceptIntro,
                      order: lesson.order,
                      challenges: {
                        create: lesson.challenges.map((challenge: any) => ({
                          type: challenge.type,
                          question: challenge.question,
                          explanation: challenge.explanation,
                          hint: challenge.hint,
                          order: challenge.order,
                          options: {
                            create: challenge.options.map((option: any) => ({
                              text: option.text,
                              correct: option.correct,
                              emoji: option.emoji,
                              audioText: option.audioText,
                              order: option.order,
                            })),
                          },
                        })),
                      },
                    })),
                  },
                })),
              },
            },
          });
          break;
        } catch (error: any) {
          if (error?.code !== "P2002" || attempt === 2) throw error;
        }
      }
      await createAuditLog(jwtUser.userId, jwtUser.email, "CREATE", "LANGUAGE_QUEST_COURSE", created.id, `Duplicated Learning Quest course "${source.title}" as "${created.title}"`, req.ip || null, req.headers["user-agent"] || null);
      res.status(201).json({ id: created.id });
    } catch (error) {
      logger.error("Error duplicating Learning Quest course:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to duplicate the course" });
    }
  });

  app.post("/api/language-quest/manage/courses/:id/submit-review", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const course = await prisma.languageQuestCourse.findUnique({
        where: { id: req.params.id },
        include: { units: { include: { lessons: { include: { challenges: { select: { id: true } } } } } } },
      });
      if (!course) { res.status(404).json({ error: "Course not found" }); return; }
      if (jwtUser.role !== "ADMIN" && course.createdById !== jwtUser.userId) {
        res.status(403).json({ error: "You can only submit courses you created" });
        return;
      }
      if (!course.reviewRequired) {
        res.status(400).json({ error: "This course can be published directly and does not require review" });
        return;
      }
      if (course.reviewStatus === "PENDING") {
        res.status(409).json({ error: "This course is already awaiting review" });
        return;
      }
      if (course.reviewStatus === "APPROVED") {
        res.status(409).json({ error: "This course is already approved. Save an edit before submitting it again" });
        return;
      }
      if (RETIRED_OFFICIAL_COURSE_CODES.has(course.code)) {
        res.status(409).json({ error: "Retired courses cannot be submitted for publication" });
        return;
      }
      const challengeCount = course.units.reduce(
        (total: number, unit: any) => total + unit.lessons.reduce(
          (lessonTotal: number, lesson: any) => lessonTotal + lesson.challenges.length,
          0,
        ),
        0,
      );
      if (challengeCount === 0) {
        res.status(400).json({ error: "Add at least one challenge before submitting this course" });
        return;
      }
      const submitted = await prisma.languageQuestCourse.updateMany({
        where: { id: course.id, reviewStatus: { in: ["DRAFT", "CHANGES_REQUESTED"] } },
        data: {
          published: false,
          reviewStatus: "PENDING",
          reviewNote: null,
          submittedForReviewAt: new Date(),
          reviewedAt: null,
        },
      });
      if (submitted.count !== 1) {
        res.status(409).json({ error: "The course review state changed. Refresh Course Studio and try again" });
        return;
      }
      const submittedCourse = await prisma.languageQuestCourse.findUnique({
        where: { id: course.id },
        select: { updatedAt: true },
      });
      await createAuditLog(jwtUser.userId, jwtUser.email, "SUBMIT", "LANGUAGE_QUEST_COURSE", course.id, `Submitted Learning Quest course “${course.title}” for review`, req.ip || null, req.headers["user-agent"] || null);
      res.json({ id: course.id, reviewStatus: "PENDING", published: false, updatedAt: submittedCourse?.updatedAt });
    } catch (error) {
      logger.error("Error submitting Learning Quest course for review:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to submit the course for review" });
    }
  });

  app.post("/api/language-quest/manage/courses/:id/review", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (jwtUser.role !== "ADMIN") { res.status(403).json({ error: "Only administrators can review courses" }); return; }
    const action = req.body?.action;
    const note = nullableText(req.body?.note, 1000);
    if (!isLanguageQuestCourseReviewAction(action)) {
      res.status(400).json({ error: "Choose approve or request changes" });
      return;
    }
    if (action === "REQUEST_CHANGES" && !note) {
      res.status(400).json({ error: "Explain the changes the teacher should make" });
      return;
    }
    try {
      const course = await prisma.languageQuestCourse.findUnique({ where: { id: req.params.id } });
      if (!course) { res.status(404).json({ error: "Course not found" }); return; }
      if (!course.reviewRequired) {
        res.status(400).json({ error: "This course does not require administrator review" });
        return;
      }
      if (course.reviewStatus !== "PENDING") {
        res.status(409).json({ error: "Only courses awaiting review can be reviewed" });
        return;
      }
      if (RETIRED_OFFICIAL_COURSE_CODES.has(course.code)) {
        res.status(409).json({ error: "Retired courses cannot be approved" });
        return;
      }
      const reviewedAt = new Date();
      const reviewed = await prisma.languageQuestCourse.updateMany({
        where: { id: course.id, reviewRequired: true, reviewStatus: "PENDING" },
        data: languageQuestCourseReviewDecision(action, note, reviewedAt),
      });
      if (reviewed.count !== 1) {
        res.status(409).json({ error: "The course changed while it was being reviewed. Refresh the queue and review the latest draft" });
        return;
      }
      const auditAction = action === "APPROVE" ? "APPROVE" : "REQUEST_CHANGES";
      const auditDescription = action === "APPROVE"
        ? `Approved and published Learning Quest course “${course.title}”`
        : `Requested changes to Learning Quest course “${course.title}”`;
      await createAuditLog(jwtUser.userId, jwtUser.email, auditAction, "LANGUAGE_QUEST_COURSE", course.id, auditDescription, req.ip || null, req.headers["user-agent"] || null);
      res.json({
        id: course.id,
        reviewStatus: action === "APPROVE" ? "APPROVED" : "CHANGES_REQUESTED",
        reviewNote: note,
        published: action === "APPROVE",
        reviewedAt,
      });
    } catch (error) {
      logger.error("Error reviewing Learning Quest course:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to review the course" });
    }
  });

  app.delete("/api/language-quest/manage/courses/:id", authMiddleware, async (req, res) => {
    const jwtUser = (req as any).user as JwtPayload;
    if (!isManager(jwtUser.role)) { res.status(403).json({ error: "Forbidden" }); return; }
    try {
      const course = await prisma.languageQuestCourse.findUnique({ where: { id: req.params.id } });
      if (!course) { res.status(404).json({ error: "Course not found" }); return; }
      if (course.createdById === null) { res.status(400).json({ error: "Official courses cannot be deleted" }); return; }
      if (jwtUser.role !== "ADMIN" && course.createdById !== jwtUser.userId) { res.status(403).json({ error: "You can only delete courses you created" }); return; }
      await prisma.languageQuestCourse.delete({ where: { id: course.id } });
      await createAuditLog(jwtUser.userId, jwtUser.email, "DELETE", "LANGUAGE_QUEST_COURSE", course.id, `Deleted Learning Quest course “${course.title}”`, req.ip || null, req.headers["user-agent"] || null, "WARNING");
      res.json({ success: true });
    } catch (error) {
      logger.error("Error deleting Learning Quest course:", error);
      if (!databaseError(res, error)) res.status(500).json({ error: "Unable to delete the course" });
    }
  });
}
