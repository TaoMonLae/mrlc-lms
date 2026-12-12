export const libraryFormats = {
  PDF: 'PDF',
  DOCUMENT: 'Document',
  IMAGE: 'Image',
  VIDEO: 'Video',
  LINK: 'Link',
  OTHER: 'Other',
} as const;

export const libraryAudiences = {
  ALL: 'Everyone',
  STUDENTS: 'Students only',
  TEACHERS_ONLY: 'Teachers only',
} as const;

export type LibraryFormat = keyof typeof libraryFormats;
export type LibraryAudience = keyof typeof libraryAudiences;

export const libraryFileLimit = 50 * 1024 * 1024;
const formatsByExtension: Record<string, LibraryFormat> = {
  pdf: 'PDF',
  doc: 'DOCUMENT',
  docx: 'DOCUMENT',
  ppt: 'DOCUMENT',
  pptx: 'DOCUMENT',
  xls: 'DOCUMENT',
  xlsx: 'DOCUMENT',
  png: 'IMAGE',
  jpg: 'IMAGE',
  jpeg: 'IMAGE',
  webp: 'IMAGE',
  gif: 'IMAGE',
  txt: 'DOCUMENT',
};
export const libraryExtensions = Object.keys(formatsByExtension).map((ext) => '.' + ext);

export function libraryFileFormat(filename: string): LibraryFormat | null {
  const extension = /\.([a-z]+)$/i.exec(filename)?.[1]?.toLowerCase();
  return extension && Object.hasOwn(formatsByExtension, extension) ? formatsByExtension[extension] : null;
}

export function isLibraryUpload(value?: string | null): boolean {
  return Boolean(
    value && /^\/uploads\/library\/[a-zA-Z0-9_-]+\.[a-zA-Z]+$/.test(value) && libraryFileFormat(value),
  );
}

export function isLibraryLink(value?: string | null): boolean {
  if (!value || !/^https?:\/\/[^/]/i.test(value) || /[\s\\\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password && !!url.hostname;
  } catch {
    return false;
  }
}

export function libraryVideoEmbed(value: string) {
  if (!isLibraryLink(value)) return null;
  const url = new URL(value);
  const hostname = url.hostname.replace(/^www\./, '');
  if (hostname === 'vimeo.com' || hostname === 'player.vimeo.com') {
    const id = /^\/(?:video\/)?(\d+)\/?$/.exec(url.pathname)?.[1];
    return id ? 'https://player.vimeo.com/video/' + id : null;
  }
  if (!['youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(hostname)) return null;
  const id =
    hostname === 'youtu.be'
      ? url.pathname.slice(1)
      : url.pathname === '/watch'
        ? url.searchParams.get('v')
        : /^\/(?:embed|shorts|live)\/([^/]+)/.exec(url.pathname)?.[1];
  return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? 'https://www.youtube-nocookie.com/embed/' + id : null;
}
