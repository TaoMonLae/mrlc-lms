import path from "node:path";

export type UploadRoots = Record<string, string>;

export function resolveStoredUpload(url: string | null | undefined, roots: UploadRoots): string | null {
  if (!url) return null;
  for (const [prefix, dir] of Object.entries(roots)) {
    if (!url.startsWith(prefix)) continue;
    const name = url.slice(prefix.length);
    if (!name || name !== path.basename(name) || name === "." || name === "..") return null;
    return path.join(dir, name);
  }
  return null;
}
