import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { isLibraryLink, isLibraryUpload, libraryFileFormat, libraryVideoEmbed } from '@/shared/libraryResources';
import { apiSend } from '@/src/lib/api';
import {
  BackToLibrary,
  LoadingError,
  ResourceControls,
  resourceMeta,
  useLibraryAccess,
  useResource,
  type Resource,
} from './ResourceControls';

function Preview({ resource: r }: { resource: Resource }) {
  const url = r.externalUrl || '';
  const file = isLibraryUpload(url);
  const format = file ? libraryFileFormat(url) : null;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [version, refresh] = useState(0);
  const embed = libraryVideoEmbed(url);
  useEffect(() => {
    if (format !== 'IMAGE' && format !== 'PDF') return;
    const controller = new AbortController();
    setFailed(false);
    setReady(false);
    apiSend('/api/library/media-session', 'POST', {}, { signal: controller.signal })
      .then(() => {
        if (!controller.signal.aborted) setReady(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [format, version]);
  if (embed) return <iframe title={r.title} className="aspect-video w-full" src={embed} allowFullScreen />;
  if (!file)
    return (
      <p className="border-t border-border px-5 py-4 text-sm text-muted-foreground [overflow-wrap:anywhere]">
        {isLibraryLink(url)
          ? 'Opens in a new tab on ' + new URL(url).hostname
          : 'This resource has no usable file or link. Contact the library for help.'}
      </p>
    );
  if (format !== 'PDF' && format !== 'IMAGE')
    return (
      <p className="border-t border-border px-5 py-4 text-sm text-muted-foreground">
        Download the file to open it on your device.
      </p>
    );
  if (failed) return <LoadingError message="Could not load the preview." retry={() => refresh((v) => v + 1)} />;
  if (!ready)
    return (
      <p className="p-5 text-sm" role="status">
        Loading preview…
      </p>
    );
  if (format === 'IMAGE')
    return (
      <img
        className="mx-auto max-h-[75vh] max-w-full object-contain"
        alt={r.title}
        src={url}
        onError={() => setFailed(true)}
      />
    );
  return <iframe className="h-[70vh] w-full border-t border-border" title={r.title} src={url} />;
}

export default function LibraryDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { libraryPath } = useLibraryAccess();
  const { resource, error, retry } = useResource(id);
  return (
    <div className="space-y-3">
      <BackToLibrary />
      {error ? (
        <LoadingError message={error} retry={retry} />
      ) : !resource ? (
        <p role="status">Loading resource…</p>
      ) : (
        <article key={resource.id} className="overflow-hidden rounded-lg border border-border bg-card">
          <header className="space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-72 space-y-1 [overflow-wrap:anywhere]">
                <h1 className="text-2xl font-bold leading-relaxed">{resource.title}</h1>
                <p className="text-sm leading-relaxed text-muted-foreground">{resourceMeta(resource)}</p>
              </div>
              <ResourceControls
                detail
                resource={resource}
                onDeleted={() => navigate(libraryPath, { replace: true })}
              />
            </div>
            {resource.description && (
              <p className="max-w-prose whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]">
                {resource.description}
              </p>
            )}
            {resource.uploadedByName && (
              <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                Shared by {resource.uploadedByName}
              </p>
            )}
          </header>
          <Preview resource={resource} />
        </article>
      )}
    </div>
  );
}
