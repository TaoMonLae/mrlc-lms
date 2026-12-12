import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { FileUp, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiGet, authHeaders } from '@/src/lib/api';
import {
  isLibraryLink,
  isLibraryUpload,
  libraryAudiences,
  libraryExtensions,
  libraryFileFormat,
  libraryFileLimit,
  libraryFormats,
  type LibraryFormat,
} from '@/shared/libraryResources';
import {
  BackToLibrary,
  LoadingError,
  fileSize,
  selectClass,
  useLibraryAccess,
  useResource,
  type Resource,
} from './ResourceControls';

type Option = { id: string; name: string };
type Options = { classes: Option[]; subjects: Option[] };
const labelClass = 'flex min-w-0 flex-col gap-2 text-sm font-medium';

function ResourceForm({ item, options }: { item: Resource | null; options: Options }) {
  const navigate = useNavigate();
  const { libraryPath } = useLibraryAccess();
  const original = item?.externalUrl || '';
  const hasFile = isLibraryUpload(original);
  const [upload, setUpload] = useState(!item || hasFile);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState(item?.title || '');
  const [url, setUrl] = useState(isLibraryLink(original) ? original : '');
  const [type, setType] = useState<LibraryFormat>(
    !hasFile && item && Object.hasOwn(libraryFormats, item.type) ? item.type : 'LINK',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const cancel = item ? '/library/' + item.id : libraryPath;
  const problem = file
    ? !file.size
      ? 'This file is empty.'
      : file.size > libraryFileLimit
        ? 'Choose a file up to 50 MB.'
        : !libraryFileFormat(file.name)
          ? 'Choose a supported file type.'
          : ''
    : '';
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const format = upload ? libraryFileFormat(file?.name || original) : type;
    if (!title.trim()) {
      setError('Enter a title.');
      return;
    }
    if (upload && (problem || !format)) {
      setError(problem || 'Choose a file.');
      return;
    }
    if (!upload && !isLibraryLink(url.trim())) {
      setError('Enter a valid link starting with https:// or http://.');
      return;
    }
    const values = new FormData(e.currentTarget);
    values.set('type', format!);
    values.set('title', title.trim());
    if (upload && file) values.set('file', file);
    if (!upload) values.set('externalUrl', url.trim());
    setSaving(true);
    setError('');
    try {
      const res = await fetch(item ? '/api/library/' + item.id : '/api/library', {
        method: item ? 'PUT' : 'POST',
        headers: authHeaders(),
        body: values,
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Could not save the resource.');
      toast.success(item ? 'Resource updated.' : 'Resource added.');
      navigate('/library/' + result.id, { replace: true });
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof SyntaxError)
          ? e.message
          : 'Could not save the resource. Check your connection and try again.',
      );
      setSaving(false);
    }
  }
  function chooseFile(next: File | null) {
    setFile(next);
    setError('');
    if (next && !title.trim()) setTitle(next.name.replace(/\.[^.]+$/, '').slice(0, 250));
  }
  const target = (name: 'classId' | 'subjectId', label: string, all: string, items: Option[]) => {
    const initial = item?.[name] || '';
    return (
      <label className={labelClass}>
        {label}
        <select name={name} defaultValue={initial} className={selectClass}>
          <option value="">{all}</option>
          {initial && !items.some((x) => x.id === initial) && (
            <option value={initial}>Current {label.toLowerCase()}</option>
          )}
          {items.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
    );
  };
  return (
    <form onSubmit={submit} className="rounded-lg border border-border bg-card">
      <fieldset disabled={saving} className="min-w-0 divide-y divide-border">
        <div className="space-y-5 p-5 sm:p-6">
          <fieldset className="min-w-0 space-y-3">
            <legend className="text-sm font-semibold">Source</legend>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant={upload ? 'secondary' : 'ghost'}
                aria-pressed={upload}
                onClick={() => {
                  setUpload(true);
                  setError('');
                }}
              >
                <FileUp />
                File
              </Button>
              <Button
                type="button"
                variant={!upload ? 'secondary' : 'ghost'}
                aria-pressed={!upload}
                onClick={() => {
                  setUpload(false);
                  setError('');
                }}
              >
                <Link2 />
                Web link
              </Button>
            </div>
            {upload ? (
              <div className="space-y-2">
                {hasFile && (
                  <p className="text-sm">
                    Current file · {libraryFormats[item!.type]} {fileSize(item!.fileSize)}
                  </p>
                )}
                <label className="relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-input bg-muted/40 p-4 text-center text-sm focus-within:outline-2 focus-within:outline-ring">
                  <input
                    type="file"
                    ref={input}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                    aria-label={hasFile ? 'Replace file' : 'Choose file'}
                    accept={libraryExtensions.join(',')}
                    required={!hasFile && !file}
                    onChange={(e) => chooseFile(e.target.files?.[0] || null)}
                  />
                  <span className="max-w-full font-semibold text-primary [overflow-wrap:anywhere]">
                    {file
                      ? file.name + ' · ' + fileSize(file.size)
                      : hasFile
                        ? 'Choose a replacement file'
                        : 'Choose a file or drag it here'}
                  </span>
                  <span className="text-muted-foreground">PDF, Office, image or text · Up to 50 MB</span>
                </label>
                {problem && (
                  <p role="alert" className="text-sm text-destructive">
                    {problem}
                  </p>
                )}
                {file && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (input.current) input.current.value = '';
                      chooseFile(null);
                    }}
                  >
                    Remove selection
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
                <label className={labelClass}>
                  Web address
                  <Input
                    type="url"
                    maxLength={4096}
                    required
                    placeholder="https://example.org"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </label>
                <label className={labelClass}>
                  Format
                  <select
                    className={selectClass}
                    value={type}
                    onChange={(e) => setType(e.target.value as LibraryFormat)}
                  >
                    {Object.entries(libraryFormats).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {hasFile && (!upload || file) && (
              <p className="text-sm text-muted-foreground">Saving will replace the current file.</p>
            )}
          </fieldset>
          <label className={labelClass}>
            Title
            <Input value={title} maxLength={250} required onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className={labelClass}>
            Description (optional)
            <textarea
              name="description"
              defaultValue={item?.description || ''}
              maxLength={10000}
              className="min-h-24 rounded-sm border border-input bg-card p-3 font-normal leading-relaxed focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-3 sm:p-6">
          <label className={labelClass}>
            Audience
            <select name="visibility" className={selectClass} defaultValue={item?.visibility || 'ALL'}>
              {Object.entries(libraryAudiences).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {target('classId', 'Class', 'All classes', options.classes)}
          {target('subjectId', 'Subject', 'All subjects', options.subjects)}
        </div>
        <div className="space-y-3 p-5 sm:px-6">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {!saving && (
              <Link to={cancel} className={buttonVariants({ variant: 'outline' })}>
                Cancel
              </Link>
            )}
            <Button type="submit" disabled={saving || (upload && !!problem)}>
              {saving ? 'Saving…' : item ? 'Save changes' : 'Add resource'}
            </Button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}

export default function LibraryNew() {
  const { id } = useParams();
  const { canEdit } = useLibraryAccess();
  const { resource, error, retry } = useResource(id);
  const [options, setOptions] = useState<Options | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    apiGet<Options>('/api/library/options', { signal: controller.signal, timeoutMs: 15000 })
      .then((data) => {
        if (!Array.isArray(data?.classes) || !Array.isArray(data?.subjects)) throw new Error('Missing options');
        if (!controller.signal.aborted) setOptions(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [revision]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <BackToLibrary />
      <h1 className="text-2xl font-bold">{id ? 'Edit resource' : 'Add resource'}</h1>
      {failed || error ? (
        <LoadingError
          message={error || 'Could not load classes and subjects.'}
          retry={() => {
            retry();
            refresh((n) => n + 1);
          }}
        />
      ) : !options || (id && !resource) ? (
        <p role="status">Loading details…</p>
      ) : resource && !canEdit(resource) ? (
        <p role="alert">You can only edit your own resources.</p>
      ) : (
        <ResourceForm key={id || 'new'} item={resource} options={options} />
      )}
    </div>
  );
}
