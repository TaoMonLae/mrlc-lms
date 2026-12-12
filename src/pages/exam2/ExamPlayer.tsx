import { essayDisplayClock, type EssayDisplayClock, type EssayTimer } from "../../../shared/examEssayTimer";
import { useEffect, useMemo, useRef, useState, useCallback, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useParams, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { authHeaders } from '../../lib/api';
import { Save, Pause, AlertTriangle, Loader2, Coffee, PenLine } from 'lucide-react';
import MathText from '../../components/MathText';
import ExamPaper from '../../components/exams/ExamPaper';
import OrderedAnswer from '../../components/exams/OrderedAnswer';
import { orderedBlanks, hasDragBlanks, splitDragPrompt, splitDragText } from '../../lib/dragBlanks';
import PassageView, { type PassageSlot } from '../../components/exams/PassageView';
import { mapSelectSlots, passageHash } from '../../lib/passageSlots';

/**
 * Server-authoritative exam player.
 *  - Autosaves every 8s, on navigation, on pause and on submit.
 *  - Recovers full state on mount (refresh / reconnection safe).
 *  - The countdown is seeded from the server's remainingSeconds + serverTime and
 *    is re-synced on every save; the browser timer is display-only.
 *  - Handles SESSION_CONFLICT (another session) and TIME_EXPIRED (auto-submit).
 */
type DragBankItem = { key: string; label: string };
type Q = { id: string; text: string; type: string; points: number; options: any; partialCredit?: boolean; multipleSelection?: boolean; passageText?: string | null; imageUrl?: string | null; dragText?: string; dragBank?: DragBankItem[] };
type Answer = { answerText?: string; selectedOptions?: string[] | Record<string, string>; flaggedForReview?: boolean; timeSpentSeconds?: number | null };
type ExamSettings = { audience?: string; questionTheme?: string; lockdownBrowser?: boolean; antiCheat?: { requireFullscreen?: boolean; blockClipboard?: boolean; warnOnFocusLoss?: boolean }; essayMinutes?: number; breakMinutes?: number };

function dragBlankIds(question: Q): string[] {
  return splitDragText(question.dragText || '').filter((segment) => segment.kind === 'blank').map((segment: any) => segment.blankId);
}

function answerIsComplete(question: Q, answer?: Answer): boolean {
  if (question.type === 'DRAG_DROP') {
    const blankIds = dragBlankIds(question);
    const matches = answer?.selectedOptions && !Array.isArray(answer.selectedOptions) ? answer.selectedOptions : {};
    return blankIds.length > 0 && blankIds.every((blankId) => Boolean(matches[blankId]));
  }
  if (Array.isArray(answer?.selectedOptions) && answer.selectedOptions.length > 0) return true;
  return Boolean(answer?.answerText?.trim());
}

/** Short label for a started but unfinished drag-and-drop answer, e.g. "1 of 4 placed". */
function partialLabel(question: Q, answer?: Answer): string | undefined {
  if (question.type !== 'DRAG_DROP') return undefined;
  const blankIds = dragBlankIds(question);
  const matches = answer?.selectedOptions && !Array.isArray(answer.selectedOptions) ? answer.selectedOptions : {};
  const placed = blankIds.filter((blankId) => Boolean(matches[blankId])).length;
  return placed > 0 && placed < blankIds.length ? `${placed} of ${blankIds.length} placed` : undefined;
}

/**
 * Drag-and-drop questions authored in the Studio store the same text as the
 * question and as the blanks. Show the instructions once as the heading and
 * the blanks once in the answer area.
 */
function dragDisplay(question: Q): { prompt: string; body: string } {
  const dragText = question.dragText || '';
  if (!hasDragBlanks(question.text || '')) return { prompt: question.text, body: dragText };
  const { lead, body } = splitDragPrompt(dragText);
  return { prompt: lead || 'Fill in each blank using the word bank.', body };
}

const countWords = (text: string) => (text.trim().match(/\S+/g) || []).length;
const LONG_ANSWER_TYPES = ['ESSAY', 'EXTENDED', 'WRITTEN'];
/** Minutes-left warnings, announced once each. */
const TIME_WARNINGS = [15 * 60, 5 * 60, 60];

const clock = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const sec = String(safe % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${String(m).padStart(2, '0')}:${sec}`;
};

/** Value stored for a choice option (matches what the grader expects). */
const optionValue = (opt: any, i: number) => String(typeof opt === 'object' ? opt.value ?? opt.text ?? i : opt);
const optionLabel = (opt: any) => String(typeof opt === 'object' ? opt.text ?? opt.value : opt);

type BreakState = { endsAt: number; taken: true };
const readBreak = (key: string): BreakState | null => {
  try { const parsed = JSON.parse(localStorage.getItem(key) || 'null'); return parsed?.taken ? parsed : null; } catch { return null; }
};

// A small rotating palette so drag chips read as playful/colorful (Wayground
// style) rather than one flat color — purely cosmetic, keyed by chip index.
const CHIP_COLORS = [
  'border-aubergine-300 bg-aubergine-50 text-aubergine-800 dark:border-aubergine-700 dark:bg-aubergine-900/30 dark:text-aubergine-200',
  'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-900/30 dark:text-sky-200',
  'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200',
  'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-200',
  'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-900/30 dark:text-rose-200',
];

// Written-answer types always render a free-text box (never multiple choice),
// even if stray options exist on the record.
const TEXT_ANSWER_TYPES = ['SHORT_ANSWER', 'ESSAY', 'WRITTEN', 'EXTENDED'];
const SUBMITTED_STATES = ['SUBMITTED', 'AUTO_SUBMITTED', 'PENDING_GRADING', 'FINALIZED', 'RELEASED'];

export default function ExamPlayer() {
  const { attemptId } = useParams();
  return <AttemptPlayer key={attemptId} attemptId={attemptId} />;
}

function AttemptPlayer({ attemptId }: { attemptId: string }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [questions, setQuestions] = useState<Q[]>([]);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [idx, setIdx] = useState(0);
  const [remaining, setRemaining] = useState<number>(0);
  const [sessionToken, setSessionToken] = useState<string>('');
  const [canPause, setCanPause] = useState(false);
  const [savedAt, setSavedAt] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [submissionFailed, setSubmissionFailed] = useState(false);
  const [pausing, setPausing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const loadRequest = useRef<AbortController | null>(null);
  const saveInFlight = useRef<Promise<boolean> | null>(null);
  const submitPending = useRef(false);
  const attemptFinished = useRef(false);
  const countdownDeadline = useRef<number | null>(null);
  const [timerTick, setTimerTick] = useState(0);
  const lastAutoSubmit = useRef(0);
  const [submitting, setSubmitting] = useState(false);
  const [examTitle, setExamTitle] = useState('');
  const [examSettings, setExamSettings] = useState<ExamSettings>({});
  const [securityWarnings, setSecurityWarnings] = useState(0);
  const [blocked, setBlocked] = useState<string>('');
  const [selectedDragItem, setSelectedDragItem] = useState<string | null>(null);
  const dirty = useRef<Set<string>>(new Set());
  const answerVersions = useRef<Record<string, number>>({});
  const answersRef = useRef(answers);
  answersRef.current = answers;
  // True only once a real countdown has been seeded (remaining > 0). Guards the
  // auto-submit effect so a seeded remaining=0 (untimed exam / missing
  // serverDeadline) can't submit the attempt the instant it loads.
  const timerArmed = useRef(false);
  const fullscreenEntered = useRef(false);
  const lastIntegrityEvent = useRef<Record<string, number>>({});
  const warnedAt = useRef<Set<number>>(new Set());
  // Text the student copied or cut from their own answer box. Pasting it back
  // is editing their own work, not bringing in outside text.
  const ownClipboard = useRef('');
  // The server persists the start before editing is enabled. The browser only
  // displays the remaining wall-clock allowance, including time spent closed.
  const [essayTimer, setEssayTimer] = useState<EssayTimer | null>(null);
  const essayDeadline = useRef<number | null>(null);
  const essayClockAnchor = useRef<EssayDisplayClock | null>(null);
  const essayStartInFlight = useRef(false);
  const [essayStartError, setEssayStartError] = useState('');
  const essayLockAnnounced = useRef(false);
  const syncEssayTimer = useCallback((timer: EssayTimer | null, requestElapsedMs = 0) => {
    const now = Date.now();
    essayClockAnchor.current = timer ? essayDisplayClock(timer, now, requestElapsedMs, essayClockAnchor.current) : null;
    essayDeadline.current = essayClockAnchor.current?.localDeadline ?? null;
    if (essayDeadline.current !== null && essayDeadline.current > now) essayLockAnnounced.current = false;
    setEssayTimer(timer);
  }, []);
  const breakKey = `mrlc:exam-break:${attemptId}`;
  const [breakState, setBreakState] = useState<BreakState | null>(() => readBreak(`mrlc:exam-break:${attemptId}`));
  const essayMinutes = Math.max(0, Number(examSettings.essayMinutes) || 0);
  const breakMinutes = Math.max(0, Number(examSettings.breakMinutes) || 0);
  const essayIndex = useMemo(() => essayTimer ? questions.findIndex((question) => question.id === essayTimer.questionId) : essayMinutes > 0 ? questions.findIndex((question) => LONG_ANSWER_TYPES.includes(question.type)) : -1, [questions, essayMinutes, essayTimer]);
  const essayIdRef = useRef<string | null>(null);
  essayIdRef.current = essayIndex >= 0 ? questions[essayIndex]?.id ?? null : null;
  const essayLimit = essayTimer?.durationSeconds ?? essayMinutes * 60;
  const essayUsedRef = useRef<() => number>(() => 0);
  essayUsedRef.current = () => essayDeadline.current !== null ? Math.min(essayLimit, Math.max(0, essayLimit - (essayDeadline.current - Date.now()) / 1000)) : 0;
  const essayStarted = essayIndex >= 0 && essayDeadline.current !== null;
  const essayRemaining = essayStarted ? Math.max(0, Math.ceil((essayDeadline.current! - Date.now()) / 1000)) : essayLimit;
  const essayLocked = essayStarted && essayRemaining <= 0;
  const onBreak = !!breakState && breakState.endsAt > Date.now();

  const startBreak = () => {
    if (breakMinutes <= 0) return;
    const next: BreakState = { endsAt: Date.now() + breakMinutes * 60 * 1000, taken: true };
    setBreakState(next);
    try { localStorage.setItem(breakKey, JSON.stringify(next)); } catch { /* break still works for this page */ }
  };

  const openResult = useCallback(() => {
    if (attemptFinished.current) return;
    attemptFinished.current = true;
    dirty.current.clear();
    sessionStorage.removeItem(`exam_attempt_session_${attemptId}`);
    navigate(`/exam2/attempts/${attemptId}/result`, { replace: true });
  }, [attemptId, navigate]);

  const post = useCallback(async (path: string, body?: any) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: body ? JSON.stringify(body) : undefined, signal: controller.signal });
      const data = await res.json();
      if (!data || typeof data !== 'object') throw new Error();
      return { ok: res.ok, status: res.status, data };
    } catch {
      return { ok: false, status: 0, data: { error: 'Connection lost. Your answers remain on this page. Retry when connected.' } };
    } finally {
      clearTimeout(timeout);
    }
  }, []);

  // ── load / recover state ───────────────────────────────────────────────────
  const loadState = useCallback(async () => {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 20000);
    setLoadError(''); setLoading(true);
    try {
    const storedToken = attemptId ? sessionStorage.getItem(`exam_attempt_session_${attemptId}`) || '' : '';
    if (!storedToken) { setBlocked('This exam session has expired. Resume the attempt from My Exams.'); setLoading(false); return; }
    const requestStarted = performance.now();
    const res = await fetch(`/api/attempts/${attemptId}/state`, { headers: { ...authHeaders(), 'X-Exam-Session': storedToken }, signal: controller.signal });
    const data = await res.json();
    if (controller !== loadRequest.current) return;
    if (!res.ok) {
      if (res.status >= 500) setLoadError(data.message || data.error || 'Could not load your exam. Please retry.');
      else setBlocked(data.message || data.error || 'Could not load attempt');
      setLoading(false); return;
    }
    if (data.autoSubmitted) { toast.info('Time expired — your attempt was submitted.'); openResult(); return; }
    if (SUBMITTED_STATES.includes(data.attempt?.state) || data.attempt?.state === 'INVALIDATED') {
      openResult();
      return;
    }
    if (data.attempt?.state !== 'IN_PROGRESS' || !data.attempt.sessionToken || !Array.isArray(data.questions)) {
      throw new Error('Incomplete exam state');
    }
    setQuestions(data.questions || []);
    setExamTitle(data.exam?.title || 'Exam');
    setExamSettings(data.exam?.settings || {});
    setSessionToken(data.attempt?.sessionToken || '');
    setCanPause(!!data.attempt?.canPause);
    const seeded = data.attempt?.remainingSeconds ?? 0;
    timerArmed.current = seeded > 0;
    countdownDeadline.current = seeded > 0 ? Date.now() + seeded * 1000 : null;
    setRemaining(seeded);
    setSavedAt(data.attempt?.lastSavedAt || '');
    const map: Record<string, Answer> = {};
    for (const a of data.answers || []) map[a.questionId] = { answerText: a.answerText ?? '', selectedOptions: a.selectedOptions ?? [], flaggedForReview: a.flaggedForReview, timeSpentSeconds: a.timeSpentSeconds ?? null };
    setAnswers(map);
    essayClockAnchor.current = null;
    syncEssayTimer(data.attempt?.essayTimer ?? null, performance.now() - requestStarted);
    essayLockAnnounced.current = false;
    setEssayStartError('');
    setLoading(false);
    } catch {
      if (controller === loadRequest.current) {
        setLoadError('Could not load your exam. Check your connection and retry.');
        setLoading(false);
      }
    } finally {
      clearTimeout(timeout);
    }
  }, [attemptId, openResult, syncEssayTimer]);

  useEffect(() => {
    attemptFinished.current = false;
    void loadState();
    return () => {
      loadRequest.current?.abort();
      loadRequest.current = null;
      attemptFinished.current = true;
    };
  }, [loadState]);

  // ── display countdown (re-synced by server on each save) ────────────────────
  useEffect(() => {
    if (loading || blocked || loadError) return;
    const t = setInterval(() => {
      if (countdownDeadline.current !== null) setRemaining(Math.max(0, Math.ceil((countdownDeadline.current - Date.now()) / 1000)));
      setTimerTick(n => n + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [loading, blocked, loadError]);

  // The stored timeSpentSeconds is never sent back as-is; only the live essay
  // clock is, so a stale value can't rewind the Extended Response time.
  const answerPayload = (qid: string) => {
    const { timeSpentSeconds: _stored, ...answer } = answersRef.current[qid] || {};
    return { questionId: qid, ...answer, ...(qid === essayIdRef.current && essayDeadline.current !== null ? { timeSpentSeconds: Math.floor(essayUsedRef.current()) } : {}) };
  };

  const save = useCallback(async (reason: string) => {
    if (!attemptId || attemptFinished.current || submitPending.current) return false;
    // Serialize saves so a slow older answer cannot overwrite a newer one.
    while (saveInFlight.current) {
      if (!(await saveInFlight.current)) return false;
    }
    if (attemptFinished.current || submitPending.current) return false;
    const performSave = async (): Promise<boolean> => {
      const toSave = Array.from(dirty.current);
      const savedVersions = Object.fromEntries(toSave.map((qid) => [qid, answerVersions.current[qid] || 0]));
      const payload = toSave.map((qid) => answerPayload(qid));
      setSaving(true);
      const requestStarted = performance.now();
      const { ok, status, data } = await post(`/api/attempts/${attemptId}/save`, { sessionToken, reason, answers: payload });
      setSaving(false);
      if (ok && data.ok === true) {
        if (data.essayTimer) syncEssayTimer(data.essayTimer, performance.now() - requestStarted);
        setSaveError('');
        for (const questionId of toSave) {
          if ((answerVersions.current[questionId] || 0) === savedVersions[questionId]) dirty.current.delete(questionId);
        }
        setSavedAt(data.lastSavedAt || new Date().toISOString());
        if (typeof data.remainingSeconds === 'number') {
          if (data.remainingSeconds > 0) timerArmed.current = true;
          countdownDeadline.current = timerArmed.current ? Date.now() + data.remainingSeconds * 1000 : null;
          setRemaining(data.remainingSeconds);
        }
        return true;
      }
      if (status === 409 && data.error === 'SESSION_CONFLICT') { setBlocked('This attempt was opened in another window or device. This session is now read-only.'); return false; }
      if (status === 409 && data.error === 'ATTEMPT_PAUSED') { setBlocked('This attempt has been paused. Return to My Exams; an invigilator may need to resume it.'); return false; }
      if (status === 409 && (data.autoSubmitted || SUBMITTED_STATES.includes(data.state))) { toast.info('Your attempt has been submitted.'); openResult(); return false; }
      if (status === 409 && data.state === 'INVALIDATED') { setBlocked('This attempt has been voided by your teacher.'); return false; }
      setSaveError(data.error || 'Your answers could not be saved. Please retry.');
      if (reason !== 'AUTOSAVE') toast.error(data.error || 'Your answers could not be saved. Check your connection and try again.');
      return false;
    };
    const pending = performSave();
    saveInFlight.current = pending;
    try { return await pending; } finally { if (saveInFlight.current === pending) saveInFlight.current = null; }
  }, [attemptId, sessionToken, post, openResult, syncEssayTimer]);

  // autosave loop (every 8s)
  useEffect(() => {
    if (loading || blocked || loadError || pausing) return;
    // Empty saves are lightweight check-ins: an idle reader stays connected,
    // receives time extensions, and notices a teacher pause or submission.
    const t = setInterval(() => {
      if (attemptFinished.current || saveInFlight.current || submitPending.current || (countdownDeadline.current && Date.now() >= countdownDeadline.current)) return;
      if (essayIdRef.current && essayDeadline.current !== null && !essayLockAnnounced.current) dirty.current.add(essayIdRef.current);
      void save('AUTOSAVE');
    }, 8000);
    return () => clearInterval(t);
  }, [loading, blocked, loadError, save, pausing]);

  // save on unload
  useEffect(() => {
    // sendBeacon cannot attach the bearer token used by this app, so those
    // unload saves were rejected with 401. keepalive fetch preserves auth while
    // still allowing the browser to finish the request during navigation.
    const h = () => {
      if (attemptFinished.current || !dirty.current.size) return;
      void fetch(`/api/attempts/${attemptId}/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ sessionToken, reason: 'AUTOSAVE', answers: Array.from(dirty.current, answerPayload) }),
        keepalive: true,
      }).catch(() => { /* The page may already be closing. */ });
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [attemptId, sessionToken]);

  useEffect(() => { setSelectedDragItem(null); }, [idx]);

  const setAnswer = (qid: string, patch: Answer) => {
    if (pausing || submitPending.current || attemptFinished.current) return;
    setSubmissionFailed(false);
    setAnswers((p) => ({ ...p, [qid]: { ...p[qid], ...patch } }));
    answerVersions.current[qid] = (answerVersions.current[qid] || 0) + 1;
    dirty.current.add(qid);
  };

  // Move straight away and save in the background. A failed save keeps the
  // answers marked unsaved, shows the retry notice and is retried by autosave,
  // so a weak connection never traps a student on one question.
  const goTo = (next: number) => {
    const target = Math.max(0, Math.min(questions.length - 1, next));
    // Leaving the Extended Response for a later question starts the break once.
    if (breakMinutes > 0 && essayIndex >= 0 && idx === essayIndex && target > essayIndex && !breakState) startBreak();
    setIdx(target);
    if (dirty.current.size || essayDeadline.current !== null) {
      if (essayIdRef.current && essayDeadline.current !== null && !essayLockAnnounced.current) dirty.current.add(essayIdRef.current);
      void save('NAVIGATE');
    }
    return true;
  };

  const reportIntegrity = useCallback(async (type: string, detail?: string) => {
    if (!attemptId || !sessionToken || !examSettings.lockdownBrowser) return;
    const now = Date.now();
    if (now - (lastIntegrityEvent.current[type] || 0) < 1500) return;
    lastIntegrityEvent.current[type] = now;
    const { ok, data } = await post(`/api/attempts/${attemptId}/integrity-event`, { sessionToken, type, detail });
    if (ok) setSecurityWarnings(Number(data.securityWarnings) || 0);
  }, [attemptId, sessionToken, examSettings.lockdownBrowser, post]);

  useEffect(() => {
    if (!examSettings.lockdownBrowser || loading || blocked) return;
    const anti = examSettings.antiCheat || {};
    const visibility = () => { if (document.hidden && anti.warnOnFocusLoss !== false) void reportIntegrity('FOCUS_LOST', 'Exam tab became hidden'); };
    const fullscreen = () => { if (fullscreenEntered.current && !document.fullscreenElement) void reportIntegrity('FULLSCREEN_EXIT'); };
    const inAnswerBox = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest('.ep-answer textarea, .ep-answer input');
    const clipboard = (event: ClipboardEvent) => {
      if (inAnswerBox(event.target)) {
        // Copy, cut and paste inside the student's own answer are normal
        // editing (the GED essay tool allows them). Only text that came from
        // somewhere else is treated as a paste attempt.
        if (event.type !== 'paste') {
          const box = event.target as HTMLTextAreaElement;
          ownClipboard.current = typeof box.selectionStart === 'number' ? box.value.slice(box.selectionStart, box.selectionEnd ?? box.selectionStart) : '';
          return;
        }
        const pasted = event.clipboardData?.getData('text/plain') ?? '';
        if (pasted && pasted === ownClipboard.current) return;
      }
      const type = event.type === 'paste' ? 'PASTE_ATTEMPT' : 'COPY_ATTEMPT';
      if (anti.blockClipboard) event.preventDefault();
      void reportIntegrity(type);
    };
    const context = (event: MouseEvent) => { if (inAnswerBox(event.target)) return; if (anti.blockClipboard) event.preventDefault(); void reportIntegrity('CONTEXT_MENU'); };
    const keydown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'p') { if (anti.blockClipboard) event.preventDefault(); void reportIntegrity('PRINT_ATTEMPT'); }
      if ((event.key === 'F12') || (mod && event.shiftKey && ['i', 'j', 'c'].includes(event.key.toLowerCase()))) void reportIntegrity('DEVTOOLS_SHORTCUT');
    };
    document.addEventListener('visibilitychange', visibility); document.addEventListener('fullscreenchange', fullscreen);
    document.addEventListener('copy', clipboard); document.addEventListener('cut', clipboard); document.addEventListener('paste', clipboard);
    document.addEventListener('contextmenu', context); document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('visibilitychange', visibility); document.removeEventListener('fullscreenchange', fullscreen); document.removeEventListener('copy', clipboard); document.removeEventListener('cut', clipboard); document.removeEventListener('paste', clipboard); document.removeEventListener('contextmenu', context); document.removeEventListener('keydown', keydown); };
  }, [examSettings, loading, blocked, reportIntegrity]);

  const enterFullscreen = async () => {
    try { await document.documentElement.requestFullscreen(); fullscreenEntered.current = true; }
    catch { toast.error('Fullscreen could not be started on this device.'); }
  };

  const handlePause = async () => {
    if (!canPause || pausing || submitPending.current) return;
    setPausing(true);
    try {
      if (!(await save('PAUSE'))) return;
      const { ok, data } = await post(`/api/attempts/${attemptId}/pause`, { sessionToken });
      if (attemptFinished.current) return;
      if (data.autoSubmitted || SUBMITTED_STATES.includes(data.state)) { openResult(); return; }
      if (!ok || data.state !== 'PAUSED') { toast.error(data.error || 'Could not pause attempt'); return; }
      attemptFinished.current = true;
      toast.success('Attempt paused. You can resume later.');
      navigate('/exam2/resume');
    } finally {
      setPausing(false);
    }
  };

  const handleSubmit = async (auto = false) => {
    if (pausing || submitPending.current || attemptFinished.current) return;
    submitPending.current = true;
    setSubmitting(true);
    try {
      // Submit carries the final answer snapshot atomically. A preceding save or
      // state GET can finalize an expired attempt before these answers arrive.
      if (saveInFlight.current) await saveInFlight.current;
      if (attemptFinished.current) return;
      const finalAnswers = Object.keys(answersRef.current).map((questionId) => answerPayload(questionId));
      const { ok, data } = await post(`/api/attempts/${attemptId}/submit`, { sessionToken, answers: finalAnswers, autoSubmit: auto });
      if (auto && ok && data.ok === false && typeof data.remainingSeconds === 'number') {
        setSubmissionFailed(false);
        timerArmed.current = data.timed !== false;
        const reconciled = timerArmed.current ? Math.max(1, data.remainingSeconds) : 0;
        countdownDeadline.current = timerArmed.current ? Date.now() + reconciled * 1000 : null;
        setRemaining(reconciled);
      } else if ((ok && data.ok === true) || SUBMITTED_STATES.includes(data.state)) {
        // The final snapshot is now persisted. Result-route recovery can reload
        // the page; its unload handler must not try to save a completed exam.
        toast.success(data.autoSubmitted ? 'Time expired — your exam was submitted.' : 'Exam submitted.');
        openResult();
      } else {
        if (data.error === 'SESSION_CONFLICT' || data.state === 'PAUSED' || data.error === 'ATTEMPT_PAUSED') setBlocked(data.message || 'Resume the attempt from My Exams.');
        if (data.state === 'INVALIDATED') setBlocked('This attempt has been voided by your teacher.');
        setSubmissionFailed(true);
        if (!auto) toast.error('Submission could not be confirmed. Keep the exam open and retry.');
      }
    } finally {
      submitPending.current = false;
      setSubmitting(false);
    }
  };

  const startEssay = useCallback(async () => {
    if (essayStartInFlight.current || essayDeadline.current !== null) return;
    essayStartInFlight.current = true;
    setEssayStartError('');
    try {
      const requestStarted = performance.now();
      const { ok, data } = await post(`/api/attempts/${attemptId}/essay/start`, { sessionToken });
      if (ok && data.essayTimer?.started) {
        syncEssayTimer(data.essayTimer, performance.now() - requestStarted);
        toast.info('Extended Response clock started', { description: 'It keeps running if you move to other questions or close the page.' });
      } else if (data.error === 'SESSION_CONFLICT' || data.error === 'ATTEMPT_PAUSED' || data.error === 'ATTEMPT_CHANGED') {
        setBlocked(data.message || 'This attempt changed. Resume it from My Exams.');
      } else if (data.error === 'TIME_EXPIRED') {
        timerArmed.current = true;
        countdownDeadline.current = Date.now();
        setRemaining(0);
      } else {
        setEssayStartError('Could not start the Extended Response clock. Check your connection and retry.');
      }
    } finally { essayStartInFlight.current = false; }
  }, [attemptId, sessionToken, post, syncEssayTimer]);

  useEffect(() => {
    if (loading || blocked || loadError || onBreak || essayIndex < 0 || idx !== essayIndex || essayStarted || essayStartError) return;
    void startEssay();
  }, [idx, essayIndex, loading, blocked, loadError, onBreak, essayStarted, essayStartError, startEssay]);

  // When the Extended Response time ends, the response is saved and locked.
  useEffect(() => {
    if (!essayLocked || essayLockAnnounced.current) return;
    if (essayIdRef.current) dirty.current.add(essayIdRef.current);
    essayLockAnnounced.current = true;
    void save('AUTOSAVE');
    toast.warning('Extended Response time is over', { description: 'You can still read your response. Editing is now locked.' });
    if (idx === essayIndex && breakMinutes > 0 && !breakState) startBreak();
  }, [essayLocked, timerTick]);

  // Extended Response 5-minute warning.
  useEffect(() => {
    if (!essayStarted || essayLocked || essayRemaining > 300 || warnedAt.current.has(-300)) return;
    warnedAt.current.add(-300);
    if (300 - essayRemaining <= 10) toast.warning('5 minutes left for the Extended Response');
  }, [essayRemaining, essayStarted, essayLocked]);

  // Announce 15, 5 and 1 minute left once each. Thresholds already passed when
  // the attempt loads (e.g. resuming with 3 minutes left) are not announced.
  useEffect(() => {
    if (loading || !timerArmed.current || remaining <= 0) return;
    for (const threshold of TIME_WARNINGS) {
      if (warnedAt.current.has(threshold) || remaining > threshold) continue;
      warnedAt.current.add(threshold);
      if (threshold - remaining > 10) continue;
      const minutes = threshold / 60;
      toast.warning(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`, { description: minutes === 1 ? 'Your exam will be submitted automatically when time runs out.' : 'Check your flagged and unanswered questions.' });
    }
  }, [remaining, loading]);

  useEffect(() => {
    if (loading || loadError || blocked || submitting || pausing || remaining !== 0 || !timerArmed.current) return;
    // Retry a failed expiry submission without a tight request loop.
    if (Date.now() - lastAutoSubmit.current < 8000) return;
    lastAutoSubmit.current = Date.now();
    void handleSubmit(true);
  }, [remaining, loading, loadError, blocked, submitting, pausing, timerTick]);

  if (loading) return <div className="flex items-center justify-center py-32 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin mr-2" /> Loading exam…</div>;
  if (loadError) return <div role="alert" className="max-w-xl mx-auto space-y-4 border border-border bg-card p-6"><p>{loadError}</p><Button onClick={() => void loadState()}>Retry</Button></div>;
  if (blocked) return (
    <div className="max-w-xl mx-auto mt-20 p-8 rounded-sm border border-amber-200 bg-amber-50 dark:bg-amber-900/10 text-center space-y-3">
      <AlertTriangle className="h-10 w-10 text-amber-500 mx-auto" />
      <h2 className="text-lg font-bold text-foreground">Session locked</h2>
      <p className="text-sm text-muted-foreground">{blocked}</p>
      <Button onClick={() => navigate('/exam2/resume')}>Back to my exams</Button>
    </div>
  );
  if (!questions.length) return <div className="mx-auto mt-20 max-w-xl rounded-sm border border-amber-200 bg-amber-50 p-8 text-center text-amber-900 dark:bg-amber-900/10 dark:text-amber-100"><AlertTriangle className="mx-auto mb-3 h-9 w-9" /><h2 className="font-bold">No questions are available</h2><p className="mt-1 text-sm">Ask your teacher to review this exam before you continue.</p></div>;

  const expired = timerArmed.current && remaining === 0;
  const busy = submitting || pausing;
  const answerDisabled = busy || expired;
  const retrySubmission = submissionFailed || expired;
  const retryNotice = (submissionFailed || saveError) && (
    <div role="alert" className="mb-4 rounded-lg border border-destructive/40 bg-card p-4 text-sm">
      <p>{submissionFailed ? 'Submission could not be confirmed.' : onBreak ? 'Changes could not be saved.' : saveError}</p>
      <p className="mt-1 text-muted-foreground">Keep this page open so you can retry without losing your answers.</p>
      <Button variant="outline" className="mt-3" disabled={saving || busy} onClick={() => retrySubmission ? void handleSubmit(expired) : void save('AUTOSAVE')}>
        {retrySubmission ? 'Retry submission' : onBreak ? 'Retry save' : 'Retry'}
      </Button>
    </div>
  );

  if (onBreak && breakState) {
    const breakLeft = Math.max(0, Math.ceil((breakState.endsAt - Date.now()) / 1000));
    return <section className="exam-paper ep-break" data-no-i18n>
      <div className="ep-break-card" role="dialog" aria-modal="true" aria-labelledby="ep-break-title">
        <Coffee size={36} aria-hidden="true" />
        <span className="ep-eyebrow">Break</span>
        <h1 id="ep-break-title">Take a short break</h1>
        <p className="ep-break-clock" aria-live="off">{clock(breakLeft)}</p>
        <p>Your questions are hidden during the break.</p>
        {retryNotice}
        {timerArmed.current && <p className="ep-break-note">The exam clock keeps running during the break: <strong>{clock(remaining)}</strong> left for the rest of the exam.</p>}
        <Button className="mt-2" onClick={() => { const ended: BreakState = { ...breakState, endsAt: Date.now() - 1 }; setBreakState(ended); try { localStorage.setItem(breakKey, JSON.stringify(ended)); } catch { /* ignore */ } }}>Return to the exam</Button>
      </div>
    </section>;
  }

  const q = questions[idx];

  // Drop-downs written into the passage as "[Select 13]".
  let passageSlots: Record<string, PassageSlot> | undefined;
  if (q?.passageText && q.passageText.includes('[Select')) {
    const linked = mapSelectSlots(q.passageText, questions);
    passageSlots = {};
    for (const [number, questionIndex] of Object.entries(linked)) {
      const target = questions[questionIndex];
      passageSlots[number] = {
        questionIndex, label: String(questionIndex + 1), active: questionIndex === idx,
        value: answers[target.id]?.answerText ?? '',
        options: (Array.isArray(target.options) ? target.options : []).map((opt: any, i: number) => ({ value: optionValue(opt, i), label: optionLabel(opt) })),
      };
    }
  }

  const selectedChoices = (questionId: string) => {
    const selected = answers[questionId]?.selectedOptions;
    return Array.isArray(selected) ? selected : [];
  };
  // { [blankId]: bankKey } — which word-bank chip (by its stable key) is
  // sitting in each blank.
  const dragMatches = (questionId: string): Record<string, string> => {
    const selected = answers[questionId]?.selectedOptions;
    return selected && !Array.isArray(selected) ? (selected as Record<string, string>) : {};
  };
  const placeChip = (blankId: string, key: string) => {
    if (!q) return;
    const next = { ...dragMatches(q.id) };
    // A chip can only occupy one blank — lift it out of wherever it was.
    for (const [bId, k] of Object.entries(next)) if (k === key) delete next[bId];
    next[blankId] = key;
    setAnswer(q.id, { selectedOptions: next });
    setSelectedDragItem(null);
  };
  const clearBlank = (blankId: string) => {
    if (!q) return;
    const next = { ...dragMatches(q.id) };
    const key = next[blankId];
    delete next[blankId];
    setAnswer(q.id, { selectedOptions: next });
    setSelectedDragItem(key ?? null);
  };

  // Wayground-style fill-in-the-blank: the passage renders inline with each
  // blank as a drop target; matching (and any extra distractor) words sit in
  // a word bank below as draggable chips. Tap-to-select is supported
  // alongside native HTML5 drag for touch devices / accessibility.
  const renderDragDrop = () => {
    const bank = q?.dragBank || [];
    const { body } = dragDisplay(q);
    const segments = splitDragText(body);
    const matches = dragMatches(q.id);
    const rows = orderedBlanks(body);
    if (rows) return <OrderedAnswer key={q.id} rows={rows} options={bank} matches={matches} onPlace={placeChip} onClear={clearBlank} />;
    const usedKeys = new Set(Object.values(matches));
    const availableChips = bank.filter((chip) => !usedKeys.has(chip.key));
    const blankIds = segments.filter((segment) => segment.kind === 'blank').map((segment: any) => segment.blankId);
    const allPlaced = blankIds.length > 0 && blankIds.every((blankId) => Boolean(matches[blankId]));
    const chipColor = (key: string) => CHIP_COLORS[Math.max(0, bank.findIndex((c) => c.key === key)) % CHIP_COLORS.length];
    return (
      <div key={q.id} className="animate-in fade-in slide-in-from-bottom-2 space-y-5 duration-300">
        <p className="text-sm text-muted-foreground">Drag a word into each blank, or tap a word then tap a blank.</p>
        <div className="whitespace-pre-wrap rounded-sm border border-border bg-card p-5 text-lg leading-loose">
          {segments.map((seg, i) => {
            if (seg.kind === 'text') return <span key={i}>{seg.text}</span>;
            const key = matches[seg.blankId];
            const chip = key ? bank.find((c) => c.key === key) : undefined;
            return (
              <button key={i} type="button" aria-label={chip ? `Blank filled with ${chip.label}` : 'Empty answer blank'}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => { event.preventDefault(); const k = event.dataTransfer.getData('text/plain'); if (bank.some((c) => c.key === k)) placeChip(seg.blankId, k); }}
                onClick={() => (selectedDragItem ? placeChip(seg.blankId, selectedDragItem) : chip ? clearBlank(seg.blankId) : undefined)}
                className={`mx-1 inline-flex min-w-[6rem] cursor-pointer items-center justify-center rounded-lg border-2 px-3 py-1 align-middle text-base font-bold transition-all ${
                  chip
                    ? 'border-solid shadow-sm'
                    : selectedDragItem
                    ? 'border-dashed border-aubergine-400 bg-aubergine-50/70 dark:bg-aubergine-900/10'
                    : 'border-dashed border-input bg-muted/50'
                }`}>
                {chip ? <span key={key} className={`animate-in zoom-in-75 -mx-1 rounded px-1 duration-200 ${chipColor(key)}`}>{chip.label}</span> : ' '}
              </button>
            );
          })}
        </div>
        <div className="rounded-sm border border-border bg-muted/36 p-4">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-widest text-muted-foreground">Word bank — drag from here</p>
          {allPlaced ? (
            <p className="animate-in zoom-in-95 flex items-center gap-1.5 text-sm font-bold text-emerald-600 duration-300">✓ All blanks filled — you can tap a blank to change it.</p>
          ) : (
            <div className="flex flex-wrap gap-2" aria-label="Draggable words">
              {availableChips.map((chip) => (
                <button key={chip.key} type="button" draggable
                  onDragStart={(event) => { event.dataTransfer.setData('text/plain', chip.key); event.dataTransfer.effectAllowed = 'move'; setSelectedDragItem(chip.key); }}
                  onClick={() => setSelectedDragItem((current) => (current === chip.key ? null : chip.key))}
                  aria-pressed={selectedDragItem === chip.key}
                  className={`cursor-grab rounded-full border-2 px-4 py-2 text-sm font-bold shadow-sm transition-transform hover:-translate-y-0.5 active:cursor-grabbing ${chipColor(chip.key)} ${selectedDragItem === chip.key ? 'ring-2 ring-aubergine-400 ring-offset-2 dark:ring-offset-canvas' : ''}`}>
                  {chip.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Up/Down (or Left/Right) moves between answer choices, like a radio group.
  const moveBetweenChoices = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const choices = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const at = choices.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
    choices[(at + step + choices.length) % choices.length]?.focus();
  };

  const renderAnswerInput = () => {
    if (q?.type === 'DRAG_DROP') return renderDragDrop();
    // Drop-down: single-select rendered as a native <select> (graded as a choice).
    if (q?.type === 'DROPDOWN' && Array.isArray(q?.options) && q.options.length) {
      return (
        <select
          aria-label="Your answer"
          value={answers[q.id]?.answerText ?? ''}
          onChange={(e) => setAnswer(q.id, { answerText: e.target.value })}
          className="ep-choice-select w-full rounded-lg border border-border bg-card">
          <option value="">Select an answer…</option>
          {(q.options as any[]).map((opt, i) => {
            const val = String(typeof opt === 'object' ? opt.value ?? opt.text ?? i : opt);
            return <option key={i} value={val}>{String(typeof opt === 'object' ? opt.text ?? opt.value : opt)}</option>;
          })}
        </select>
      );
    }
    if (!TEXT_ANSWER_TYPES.includes(q?.type) && Array.isArray(q?.options) && q.options.length) {
      return (
        <div className="space-y-2" role="group" aria-label="Answer choices" onKeyDown={moveBetweenChoices}>
          <p className="text-sm text-muted-foreground">{(q.multipleSelection ?? q.partialCredit) ? 'Select all answers that apply.' : 'Select one answer.'}</p>
          {(q.options as any[]).map((opt, i) => {
            const val = String(typeof opt === 'object' ? opt.value ?? opt.text ?? i : opt);
            const multi = q.multipleSelection ?? q.partialCredit;
            const selected = multi ? selectedChoices(q.id).includes(val) : answers[q.id]?.answerText === val;
            return (
              <button key={i} type="button"
                aria-pressed={selected}
                onClick={() => multi
                  ? setAnswer(q.id, { selectedOptions: selected ? selectedChoices(q.id).filter((v) => v !== val) : [...selectedChoices(q.id), val] })
                  : setAnswer(q.id, { answerText: val })}
                className={`flex min-h-11 w-full items-center gap-3 text-left px-4 py-3 rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${selected ? 'border-aubergine-500 bg-aubergine-50 dark:bg-aubergine-900/20' : 'border-border hover:border-input'}`}>
                <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded border text-xs font-semibold ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground'}`}>{selected ? '✓' : String.fromCharCode(65 + i)}</span>
                <MathText className="text-sm font-medium text-foreground">{String(typeof opt === 'object' ? opt.text ?? opt.value : opt)}</MathText>
              </button>
            );
          })}
        </div>
      );
    }

    const longAnswer = LONG_ANSWER_TYPES.includes(q?.type);
    const text = answers[q?.id]?.answerText || '';
    const words = countWords(text);
    const timedEssay = idx === essayIndex;
    const lockedEssay = timedEssay && essayLocked;
    return (
      <div>
        {timedEssay && <div className={`ep-essay-clock ${lockedEssay ? 'is-over' : essayRemaining <= 300 ? 'is-low' : ''}`} role="timer">
          <PenLine size={15} aria-hidden="true" />
          {lockedEssay ? 'Extended Response time is over. Your response is locked.' : !essayStarted ? 'Starting Extended Response clock…' : <>Extended Response time left: <strong>{clock(essayRemaining)}</strong></>}
        </div>}
        {timedEssay && essayStartError && <div role="alert"><p>{essayStartError}</p><Button onClick={() => void startEssay()}>Retry essay clock</Button></div>}
        <textarea
          readOnly={lockedEssay || (timedEssay && !essayStarted)}
          aria-label="Your answer"
          aria-describedby={longAnswer ? `words-${q.id}` : undefined}
          className={`w-full rounded-lg border border-border bg-card p-3 text-sm ${longAnswer ? 'ep-essay' : 'min-h-[140px]'}`}
          placeholder={longAnswer ? 'Plan, write and revise your response here…' : 'Type your answer…'}
          spellCheck={false}
          value={text}
          onChange={(e) => setAnswer(q.id, { answerText: e.target.value })}
        />
        {longAnswer && <p id={`words-${q.id}`} className="ep-word-count">{words} {words === 1 ? 'word' : 'words'}</p>}
      </div>
    );
  };

  return <ExamPaper
    title={examTitle} theme={examSettings.questionTheme}
    status={submissionFailed ? 'Submission not confirmed' : saveError ? 'Changes not saved' : saving ? 'Saving…' : dirty.current.size ? 'Changes pending · saves automatically' : savedAt ? `Saved ${new Date(savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · saves automatically` : 'Your answers save automatically'}
    remaining={timerArmed.current ? remaining : null}
    questions={questions.map(question => ({ id: question.id, points: question.points, answered: answerIsComplete(question, answers[question.id]), partial: partialLabel(question, answers[question.id]), flagged: !!answers[question.id]?.flaggedForReview }))}
    writtenResponse={LONG_ANSWER_TYPES.includes(q.type)} index={idx} prompt={<MathText>{q.type === 'DRAG_DROP' ? dragDisplay(q).prompt : q.text}</MathText>} passage={q.passageText ? <PassageView text={q.passageText} slots={passageSlots} disabled={answerDisabled} storageKey={`mrlc:exam-hl:${attemptId}:${passageHash(q.passageText)}`}
      onSlotChange={(questionIndex, value) => { const target = questions[questionIndex]; if (target) setAnswer(target.id, { answerText: value }); }} /> : undefined} passageKey={q.passageText || undefined} imageUrl={q.imageUrl}
    onNavigate={goTo} onFlag={() => setAnswer(q.id, { flaggedForReview: !answers[q.id]?.flaggedForReview })}
    onSubmit={() => void handleSubmit(false)} busy={busy} answerDisabled={answerDisabled}
    tools={<>{essayStarted && !essayLocked && idx !== essayIndex && <span className="ep-essay-chip" title="Extended Response time left"><PenLine size={13} aria-hidden="true" /> Essay {clock(essayRemaining)}</span>}<Button variant="outline" size="sm" disabled={saving || answerDisabled} onClick={() => save('AUTOSAVE')} aria-label="Save answers"><Save className="h-4 w-4 mr-1" />Save</Button>{canPause && <Button variant="outline" size="sm" disabled={saving || answerDisabled} onClick={handlePause} aria-label="Pause exam"><Pause className="h-4 w-4 mr-1" />Pause</Button>}</>}
    notices={<>
      {retryNotice}
      {examSettings.lockdownBrowser && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-100">
          <div><span className="font-bold">Integrity monitoring active.</span> Focus, fullscreen, clipboard, print, and restricted shortcut events may be recorded. {securityWarnings > 0 && <span className="ml-1 font-bold">Warnings: {securityWarnings}</span>}</div>
          {examSettings.antiCheat?.requireFullscreen && !document.fullscreenElement && <Button size="sm" variant="outline" onClick={enterFullscreen}>Enter fullscreen</Button>}
        </div>
      )}

    </>}
  >
    {['ESSAY', 'SHORT_ANSWER', 'EXTENDED', 'WRITTEN'].includes(q.type) && <p className="mb-4 text-sm" style={{ color: 'var(--ep-muted)' }}>{LONG_ANSWER_TYPES.includes(q.type) ? 'Write your response below. You can cut, copy and paste within your own response.' : 'Write your response below.'}</p>}
    {q.type === 'DROPDOWN' && <p className="mb-4 text-sm" style={{ color: 'var(--ep-muted)' }}>{passageSlots && Object.values(passageSlots).some((slot) => slot.active) ? 'Choose your answer in the passage, or from the list below.' : 'Choose an answer from the list.'}</p>}
    {renderAnswerInput()}
  </ExamPaper>;
}
