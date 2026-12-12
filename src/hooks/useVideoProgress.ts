import { useState, useEffect, useCallback, useRef } from 'react';
import { apiGet, apiSend } from '../lib/api';
import { VIDEO_PROGRESS_SAVE_DELAY } from '../lib/video/constants';
import type { VideoProgress } from '../lib/video/types';

/**
 * Custom error class for video-related errors
 */
export class VideoProgressError extends Error {
  constructor(message: string, public cause?: Error) {
    super(message);
    this.name = 'VideoProgressError';
  }
}

interface UseVideoProgressOptions {
  /** The ID of the video to track progress for */
  videoId: string;
  /** Whether progress tracking is enabled (default: true) */
  enabled?: boolean;
  /** Saved duration, used until browser media metadata is available */
  duration?: number | null;
}

interface PendingVideoProgress {
  currentPosition: number;
  isCompleted: boolean;
  duration?: number;
}

/**
 * Custom hook for managing video progress tracking and persistence.
 * Automatically saves watch progress with debouncing to avoid excessive API calls.
 *
 * @param options - Configuration options
 * @returns Object containing progress state and save functions
 * @returns progress - Current progress data, or null if no progress exists
 * @returns loading - Whether progress is being loaded
 * @returns saveProgress - Function to save progress with debouncing (2 second delay)
 * @returns saveProgressImmediate - Function to save progress immediately without debouncing
 * @returns startPosition - The position (in seconds) to resume from
 * @returns isCompleted - Whether the video has been marked as completed
 *
 * @example
 * ```tsx
 * function VideoPlayer({ videoId }) {
 *   const { progress, saveProgress, startPosition } = useVideoProgress({ videoId });
 *
 *   // Resume from last position
 *   useEffect(() => {
 *     if (videoRef.current && startPosition > 0) {
 *       videoRef.current.currentTime = startPosition;
 *     }
 *   }, [startPosition]);
 *
 *   // Track progress during playback
 *   const handleTimeUpdate = () => {
 *     saveProgress(videoRef.current.currentTime);
 *   };
 * ```
 */
export function useVideoProgress({
  videoId,
  enabled = true,
  duration,
}: UseVideoProgressOptions) {
  const [progress, setProgress] = useState<VideoProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedFor, setLoadedFor] = useState('');
  const [error, setError] = useState('');
  const activeVideoRef = useRef(videoId);
  activeVideoRef.current = videoId;
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingSaveRef = useRef<PendingVideoProgress | null>(null);
  const mountedRef = useRef(true);

  // Fetch progress on mount
  useEffect(() => {
    const controller = new AbortController();
    setProgress(null);
    setError('');
    setLoading(true);
    if (!enabled || !videoId) {
      setLoading(false);
      setLoadedFor('');
      return;
    }

    apiGet<VideoProgress>(`/api/videos/${videoId}/progress`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setProgress(data);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setError('Saved playback could not load. Your resume point may be unavailable.');
        setProgress(null);
      })
      .finally(() => { if (!controller.signal.aborted) { setLoadedFor(videoId); setLoading(false); } });
    return () => controller.abort();
  }, [videoId, enabled]);

  const buildPayload = useCallback(
    (
      position: number,
      completed: boolean,
      mediaDuration?: number,
    ): PendingVideoProgress => {
      const resolvedDuration = Number.isFinite(mediaDuration) && Number(mediaDuration) > 0
        ? Math.round(Number(mediaDuration))
        : Number.isFinite(duration) && Number(duration) > 0
          ? Math.round(Number(duration))
          : undefined;
      return {
        currentPosition: Number.isFinite(position)
          ? Math.max(0, Math.round(position))
          : 0,
        isCompleted: completed,
        ...(resolvedDuration ? { duration: resolvedDuration } : {}),
      };
    },
    [duration],
  );

  const sendProgress = useCallback(
    async (payload: PendingVideoProgress, updateState = true) => {
      try {
        const updated = await apiSend<VideoProgress>(
          `/api/videos/${videoId}/progress`,
          'POST',
          payload,
          { keepalive: true },
        );
        if (updateState && mountedRef.current && activeVideoRef.current === videoId) { setProgress(updated); setError(''); }
      } catch (error) {
        console.warn('Failed to save video progress:', error);
        if (updateState && mountedRef.current && activeVideoRef.current === videoId) setError('Watch progress could not be saved. Check your connection; saving will retry while you watch.');
      }
    },
    [videoId],
  );

  const flushPending = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    const pending = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (pending) void sendProgress(pending);
  }, [sendProgress]);

  const saveProgress = useCallback(
    (position: number, completed = false, mediaDuration?: number) => {
      if (!enabled || !videoId) return;
      pendingSaveRef.current = buildPayload(position, completed, mediaDuration);
      if (!saveTimeoutRef.current) {
        saveTimeoutRef.current = setTimeout(flushPending, VIDEO_PROGRESS_SAVE_DELAY);
      }
    },
    [videoId, enabled, buildPayload, flushPending],
  );

  const saveProgressImmediate = useCallback(
    (position: number, completed = false, mediaDuration?: number) => {
      if (!enabled || !videoId) return;
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      pendingSaveRef.current = null;
      void sendProgress(buildPayload(position, completed, mediaDuration));
    },
    [videoId, enabled, buildPayload, sendProgress],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      const pending = pendingSaveRef.current;
      pendingSaveRef.current = null;
      if (pending) void sendProgress(pending, false);
    };
  }, [sendProgress]);

  return {
    progress,
    error,
    loading: loading || enabled && loadedFor !== videoId,
    saveProgress,
    saveProgressImmediate,
    startPosition: progress?.resumePosition ?? progress?.currentPosition ?? 0,
    isCompleted: progress?.isCompleted ?? false,
  };
}

// Hook to get all video progress for the current user
export function useAllVideoProgress(enabled: boolean) {
  const [progressMap, setProgressMap] = useState<Record<string, VideoProgress>>({});
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError(false);
    apiGet<VideoProgress[]>('/api/videos/progress', { signal, timeoutMs: 20000 })
      .then(rows => {
        if (!signal.aborted) setProgressMap(Object.fromEntries(rows.map(row => [row.videoId, row])));
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [enabled, revision]);

  return { progressMap, loading: enabled && loading, error: enabled && error, retry: () => setRevision(r => r + 1) };
}
