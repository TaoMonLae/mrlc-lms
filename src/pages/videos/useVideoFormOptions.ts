import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { UseFormSetValue } from 'react-hook-form';
import { isValidThumbnailUrl } from '../../components/video/VideoThumbnailField';
import { apiGet } from '../../lib/api';
import { getVideoThumbnailUrl, isValidVideoSourceUrl, normalizeVideoSourceUrl } from '../../lib/video';

export const videoSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters'),
  description: z.string().optional(),
  videoUrl: z
    .string()
    .trim()
    .min(1, 'Video URL is required')
    .refine(isValidVideoSourceUrl, 'Must be a YouTube, Vimeo, direct video URL, or uploaded video file')
    .transform(normalizeVideoSourceUrl),
  thumbnailUrl: z.string().refine(isValidThumbnailUrl, 'Must be a valid HTTP(S) URL').optional(),
  captionsUrl: z.string().optional(),
  duration: z.coerce.number().int().min(0).optional(),
  classId: z.string().optional(),
  subjectId: z.string().optional(),
  isRequired: z.boolean().optional(),
  dueDate: z.string().optional(),
  visibility: z.enum(['ALL', 'STUDENTS', 'TEACHERS_ONLY']),
  status: z.enum(['PUBLISHED', 'DRAFT', 'ARCHIVED']),
});

export type FormValues = z.infer<typeof videoSchema>;

export function videoPayload(data: FormValues, uploadedThumbnailUrl?: string | null) {
  const isRequired = data.visibility !== 'TEACHERS_ONLY' && !!data.isRequired;
  return {
    ...data,
    classId: data.classId || null,
    subjectId: data.subjectId || null,
    thumbnailUrl: uploadedThumbnailUrl || data.thumbnailUrl || null,
    duration: data.duration || null,
    isRequired,
    dueDate: isRequired && data.dueDate ? data.dueDate : null,
  };
}

export function useAutomaticThumbnail(
  videoUrl: string,
  thumbnailUrl: string | undefined,
  setValue: UseFormSetValue<FormValues>,
) {
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const next = videoUrl ? getVideoThumbnailUrl(videoUrl) : null;
    if (previous.current === next) return;
    const automatic = !thumbnailUrl || previous.current === thumbnailUrl;
    previous.current = next;
    if (automatic) setValue('thumbnailUrl', next ?? '', { shouldValidate: true });
  }, [videoUrl, thumbnailUrl, setValue]);
}

type Option = { id: string; name: string };

export function useVideoFormOptions() {
  const [classes, setClasses] = useState<Option[]>([]);
  const [subjects, setSubjects] = useState<Option[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, timeoutMs: 20000 };
    setLoading(true);
    setError(false);
    Promise.all([apiGet<Option[]>('/api/classes', options), apiGet<Option[]>('/api/subjects', options)])
      .then(([groups, subjects]) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(groups) || !Array.isArray(subjects)) throw new Error('Invalid lesson options');
        setClasses(groups);
        setSubjects(subjects);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  return { classes, subjects, error, loading, retry: () => setRevision((r) => r + 1) };
}
