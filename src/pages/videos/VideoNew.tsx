import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Save, Info, Upload, X, Film } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { videoSchema, videoPayload, useAutomaticThumbnail, useVideoFormOptions, type FormValues } from './useVideoFormOptions';
import { LoadError } from '../../components/ui/load-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { useUser } from '../../lib/permissions';
import {
  MAX_VIDEO_FILE_SIZE_DISPLAY,
  ALLOWED_VIDEO_EXTENSIONS,
} from '../../lib/video/constants';
import { useVideoFileUpload } from '../../hooks/useVideoFileUpload';
import { CaptionUploadButton } from '../../components/video/CaptionUploadButton';
import { VideoSourcePreview } from '../../components/video/VideoSourcePreview';
import {
  discardTemporaryVideoAsset,
  uploadVideoThumbnail,
  VideoThumbnailField,
} from '../../components/video/VideoThumbnailField';

export default function VideoNew() {
  const navigate = useNavigate();
  const { user } = useUser();
  const options = useVideoFormOptions();
  const { classes, subjects } = options;
  const [uploadMethod, setUploadMethod] = useState<'url' | 'file'>('url');
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(videoSchema) as Resolver<FormValues>,
    defaultValues: {
      visibility: 'ALL',
      status: 'PUBLISHED',
      isRequired: false,
    },
  });

  const {
    file: videoFile,
    uploading: uploadingVideo,
    uploadProgress: videoUploadProgress,
    uploadedUrl: uploadedVideoUrl,
    inputRef: videoInputRef,
    handleFileChange,
    removeUploaded,
    triggerFileSelect,
  } = useVideoFileUpload({
    onUploadComplete: (url) => setValue('videoUrl', url, { shouldValidate: true }),
    onUploadRemoved: () => setValue('videoUrl', '', { shouldValidate: true }),
  });

  const videoUrl = watch('videoUrl');
  const thumbnailUrl = watch('thumbnailUrl');

  useAutomaticThumbnail(videoUrl, thumbnailUrl, setValue);

  const onSubmit = async (data: FormValues) => {
    let uploadedThumbnailUrl: string | null = null;
    try {
      const token = sessionStorage.getItem('auth_token');
      if (thumbnailFile) uploadedThumbnailUrl = await uploadVideoThumbnail(thumbnailFile);
      const payload = {
        ...videoPayload(data, uploadedThumbnailUrl),
        uploadedByName: user?.name || 'Unknown',
      };

      const res = await fetch('/api/videos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to save video lesson');
      }

      toast.success('Video lesson added successfully.');
      navigate('/videos');
    } catch (error: any) {
      if (uploadedThumbnailUrl) await discardTemporaryVideoAsset(uploadedThumbnailUrl);
      toast.error(error.message || 'Failed to save video lesson');
    }
  };

  return (
    <div className="space-y-6 max-w-[800px] mx-auto pb-10">
      <div>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3 mb-2 text-muted-foreground hover:text-foreground"
          render={<Link to="/videos" />}
          nativeButton={false}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Video Lessons
        </Button>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Add Video Lesson</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Link a YouTube, Vimeo, or direct video URL to the lesson library.
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="bg-card border border-border rounded-sm p-6 shadow-sm space-y-6">

          {/* Upload Method Selector */}
          <div className="space-y-3">
            <Label>How do you want to add the video?</Label>
            <div className="flex gap-4">
              <button
                type="button"
                onClick={async () => {
                  if (uploadedVideoUrl) await removeUploaded();
                  setUploadMethod('url');
                }}
                className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-lg border-2 text-sm font-medium transition-colors ${
                  uploadMethod === 'url'
                    ? 'border-aubergine-600 bg-aubergine-50 text-aubergine-700 dark:bg-aubergine-900/20 dark:text-aubergine-300'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted/50'
                }`}
              >
                <Film className="h-4 w-4" />
                Video URL
              </button>
              <button
                type="button"
                onClick={() => setUploadMethod('file')}
                className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-lg border-2 text-sm font-medium transition-colors ${
                  uploadMethod === 'file'
                    ? 'border-aubergine-600 bg-aubergine-50 text-aubergine-700 dark:bg-aubergine-900/20 dark:text-aubergine-300'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted/50'
                }`}
              >
                <Upload className="h-4 w-4" />
                Upload File
              </button>
            </div>
          </div>

          {/* Video URL Input */}
          {uploadMethod === 'url' && (
            <div className="space-y-2">
              <Label htmlFor="videoUrl">Video URL *</Label>
              <Input
                id="videoUrl"
                {...register('videoUrl')}
                placeholder="https://www.youtube.com/watch?v=..."
              />
              {errors.videoUrl && <p className="text-xs text-destructive font-medium">{errors.videoUrl.message}</p>}
              <div className="flex items-start gap-2 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 p-3 rounded-lg text-xs border border-blue-100 dark:border-blue-900">
                <Info className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>Paste a YouTube, Vimeo, or direct .mp4/.webm URL. The player will auto-embed supported links.</span>
              </div>
            </div>
          )}

          {/* Video File Upload */}
          {uploadMethod === 'file' && (
            <div className="space-y-2">
              <Label htmlFor="videoFile">Upload Video File *</Label>
              <div className="space-y-3">
                {!uploadedVideoUrl ? (
                  <>
                    <input
                      ref={videoInputRef}
                      type="file"
                      accept="video/*,.mp4,.webm,.mov,.avi,.mkv,.flv,.wmv,.mts,.m2ts,.ts,.m4v,.mpg,.mpeg,.3gp"
                      className="hidden"
                      onChange={handleFileChange}
                      disabled={uploadingVideo}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={triggerFileSelect}
                      disabled={uploadingVideo}
                      className="w-full"
                    >
                      <Upload className="mr-2 h-4 w-4" />
                      {uploadingVideo ? `Uploading ${videoUploadProgress}%…` : 'Choose Video File'}
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      Supports {ALLOWED_VIDEO_EXTENSIONS.map((e) => e.replace('.', '').toUpperCase()).join(', ')} files up to {MAX_VIDEO_FILE_SIZE_DISPLAY}.
                      Non-MP4 files (e.g. MTS, AVI, MKV) are automatically converted to MP4 for web playback, and files over 250MB are automatically compressed — large files may take a few minutes.
                    </p>
                  </>
                ) : (
                  <div className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-900 rounded-lg">
                    <div className="flex items-center gap-2">
                      <Film className="h-4 w-4 text-green-600 dark:text-green-400" />
                      <span className="text-sm text-green-700 dark:text-green-300">
                        {videoFile?.name || 'Video uploaded successfully'}
                      </span>
                    </div>
                    <Button aria-label="Close"
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={removeUploaded}
                      className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )}
                <Input
                  type="hidden"
                  {...register('videoUrl')}
                />
                {errors.videoUrl && <p className="text-xs text-destructive font-medium">{errors.videoUrl.message}</p>}
              </div>
            </div>
          )}

          {/* Title */}
          <VideoSourcePreview source={videoUrl || ''} />
          <div className="space-y-2">
            <Label htmlFor="title">Title *</Label>
            <Input id="title" {...register('title')} placeholder="e.g. Introduction to Algebra" />
            {errors.title && <p className="text-xs text-destructive font-medium">{errors.title.message}</p>}
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              {...register('description')}
              placeholder="Briefly describe what this video covers..."
              rows={3}
            />
          </div>

          {options.error && <LoadError message="Classes and subjects couldn’t load. Retry before saving to confirm who can see this lesson." onRetry={options.retry} />}
          {options.loading && <p role="status" className="text-sm text-muted-foreground">Loading classes and subjects…</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Visibility */}
            <div className="space-y-2">
              <Label>Visibility *</Label>
              <Select value={watch('visibility')} onValueChange={(val: any) => setValue('visibility', val)}>
                <SelectTrigger aria-label="Visibility" className="w-full">
                  <SelectValue placeholder="Who can see this?" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Everyone</SelectItem>
                  <SelectItem value="STUDENTS">Students Only</SelectItem>
                  <SelectItem value="TEACHERS_ONLY">Teachers Only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Status */}
            <div className="space-y-2">
              <Label>Status *</Label>
              <Select value={watch('status')} onValueChange={(val: any) => setValue('status', val)}>
                <SelectTrigger aria-label="Status" className="w-full">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PUBLISHED">Published</SelectItem>
                  <SelectItem value="DRAFT">Save as Draft</SelectItem>
                  <SelectItem value="ARCHIVED">Archived</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Class */}
            <div className="space-y-2">
              <Label>Assign to Class (Optional)</Label>
              <Select disabled={options.loading || options.error} value={watch('classId') || 'none'} onValueChange={(val) => setValue('classId', val === 'none' ? undefined : val)}>
                <SelectTrigger aria-label="Assign to class" className="w-full">
                  <SelectValue placeholder="All Classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">-- All Classes --</SelectItem>
                  {classes.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Subject */}
            <div className="space-y-2">
              <Label>Assign to Subject (Optional)</Label>
              <Select disabled={options.loading || options.error} value={watch('subjectId') || 'none'} onValueChange={(val) => setValue('subjectId', val === 'none' ? undefined : val)}>
                <SelectTrigger aria-label="Assign to subject" className="w-full">
                  <SelectValue placeholder="General" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">-- General --</SelectItem>
                  {subjects.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Duration */}
            <div className="space-y-2">
              <Label htmlFor="duration">Duration (seconds, optional)</Label>
              <Input
                id="duration"
                type="number"
                min={0}
                {...register('duration')}
                placeholder="e.g. 1845"
              />
              {errors.duration && <p className="text-xs text-destructive font-medium">{errors.duration.message}</p>}
            </div>

            <VideoThumbnailField
              value={thumbnailUrl || ''}
              file={thumbnailFile}
              error={errors.thumbnailUrl?.message}
              onUrlChange={(value) => setValue('thumbnailUrl', value, { shouldValidate: true })}
              onFileChange={setThumbnailFile}
            />

            {/* Captions */}
            <div className="space-y-2">
              <Label htmlFor="captionsUrl">Captions / Subtitles (Optional)</Label>
              <div className="flex gap-2">
                <Input
                  id="captionsUrl"
                  {...register('captionsUrl')}
                  placeholder="https://... .vtt  — or upload a file →"
                />
                <CaptionUploadButton onUploaded={(url) => setValue('captionsUrl', url)} />
              </div>
              <p className="text-xs text-muted-foreground">Paste a WebVTT URL or upload a .vtt/.srt file. Shown as a CC toggle for uploaded videos — a big help for second-language learners.</p>
            </div>

            {/* Required viewing */}
            {watch('visibility') !== 'TEACHERS_ONLY' && <div className="space-y-2 md:col-span-2 rounded-sm border border-border p-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className="h-4 w-4 rounded border-input" {...register('isRequired')} />
                <span className="text-sm font-medium text-foreground">Required viewing for {watch('classId') ? 'the assigned class' : 'all classes'}</span>
              </label>
              {watch('isRequired') && (
                <div className="pt-2">
                  <Label htmlFor="dueDate">Due date (optional)</Label>
                  <Input id="dueDate" type="date" className="mt-1 max-w-[220px]" {...register('dueDate')} />
                  <p className="text-xs text-muted-foreground mt-1">Students can finish the lesson through the end of the due date in Malaysia.</p>
                </div>
              )}
            </div>}
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={async () => {
            await removeUploaded();
            navigate('/videos');
          }}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="bg-primary hover:bg-primary/90 text-primary-foreground"
            disabled={isSubmitting || uploadingVideo || options.loading || options.error}
          >
            {isSubmitting ? 'Saving...' : (
              <>
                <Save className="mr-2 h-4 w-4" />
                Save Video Lesson
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
