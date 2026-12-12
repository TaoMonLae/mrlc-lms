import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Sticker, Plus, Upload, Trash2, ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { apiGet, apiSend, authHeaders } from '../../lib/api';

interface Pack { name: string; editable: boolean; stickers: string[] }

export default function ChatStickers() {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newPack, setNewPack] = useState('');
  const [uploadingTo, setUploadingTo] = useState<string | null>(null);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  async function load() {
    setLoading(true);
    setFailed(false);
    try { setPacks((await apiGet<{ packs: Pack[] }>('/api/chat/stickers')).packs ?? []); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function createPack() {
    if (creating) return;
    const name = newPack.trim();
    if (!name) { toast.error('Enter a pack name'); return; }
    setCreating(true);
    try {
      await apiSend('/api/chat/sticker-packs', 'POST', { name });
      toast.success('Pack created');
      setNewPack('');
      load();
    } catch (err: any) { toast.error(err.message || 'Could not create pack'); }
    finally { setCreating(false); }
  }

  async function uploadTo(pack: string, files: FileList) {
    setUploadingTo(pack);
    try {
      const fd = new FormData();
      Array.from(files).forEach((f) => fd.append('files', f));
      const res = await fetch(`/api/chat/sticker-packs/${encodeURIComponent(pack)}/stickers`, { method: 'POST', headers: authHeaders(), body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      toast.success(`Added ${data.urls?.length ?? 0} sticker(s)`);
      load();
    } catch (err: any) { toast.error(err.message || 'Upload failed'); }
    finally { setUploadingTo(null); if (fileRefs.current[pack]) fileRefs.current[pack]!.value = ''; }
  }

  async function deleteSticker(pack: string, url: string) {
    if (!window.confirm(`Remove this sticker from ${pack}?`)) return;
    const file = url.split('/').pop()!;
    try {
      await apiSend(`/api/chat/sticker-packs/${encodeURIComponent(pack)}/stickers/${file}`, 'DELETE');
      load();
    } catch (err: any) { toast.error(err.message || 'Could not delete'); }
  }

  async function deletePack(pack: string) {
    if (!window.confirm(`Delete the “${pack}” pack and all its stickers?`)) return;
    try {
      await apiSend(`/api/chat/sticker-packs/${encodeURIComponent(pack)}`, 'DELETE');
      toast.success('Pack deleted');
      load();
    } catch (err: any) { toast.error(err.message || 'Could not delete pack'); }
  }

  return (
    <div className="space-y-6">
      <Link to="/chat" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to chat
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-aubergine-100 p-2 text-aubergine-700 dark:bg-aubergine-900/30 dark:text-aubergine-400"><Sticker className="h-5 w-5" /></div>
          <h1 className="text-xl font-semibold text-foreground">Sticker packs</h1>
        </div>
        <div className="flex max-w-full items-end gap-2">
          <div className="min-w-0 space-y-1"><Label htmlFor="pack-name" className="text-sm">New pack</Label><Input id="pack-name" disabled={creating} value={newPack} onChange={(e) => setNewPack(e.target.value)} placeholder="e.g. School fun" className="h-10 w-full sm:w-48" /></div>
          <Button disabled={creating || !newPack.trim()} onClick={createPack}><Plus className="mr-1 h-4 w-4" /> Create</Button>
        </div>
      </div>

      {loading ? <p className="text-sm text-muted-foreground">Loading…</p> :
        failed ? <p role="alert">Could not load sticker packs. <button className="text-primary underline" onClick={load}>Try again</button></p> :
        packs.length === 0 ? <p className="rounded-lg border border-dashed border-border py-16 text-center text-sm text-muted-foreground">No sticker packs yet. Create one above.</p> :
        <div className="space-y-5">
          {packs.map((p) => (
            <div key={p.name} className="rounded-lg border border-border p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-foreground [overflow-wrap:anywhere]">{p.name}</h2>
                  <Badge variant="outline" className="text-[11px]">{p.stickers.length}</Badge>
                  {!p.editable && <Badge className="bg-muted text-muted-foreground text-[11px]">Built-in</Badge>}
                </div>
                {p.editable && (
                  <div className="flex items-center gap-2">
                    <input ref={(el) => { fileRefs.current[p.name] = el; }} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" className="hidden"
                      onChange={(e) => { if (e.target.files?.length) uploadTo(p.name, e.target.files); }} />
                    <Button size="sm" variant="outline" disabled={Boolean(uploadingTo)} onClick={() => fileRefs.current[p.name]?.click()}>
                      {uploadingTo === p.name ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />} Upload
                    </Button>
                    <Button aria-label={`Delete pack ${p.name}`} size="sm" variant="ghost" className="text-rose-600" onClick={() => deletePack(p.name)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {p.stickers.map((url, index) => (
                  <div key={url} className="group relative">
                    <img loading="lazy" src={url} alt={`${p.name} sticker ${index + 1}`} className="h-16 w-16 rounded-lg border border-border object-contain p-1" />
                    {p.editable && url.startsWith('/uploads/stickers/') && (
                      <button aria-label={`Remove ${p.name} sticker ${index + 1}`} onClick={() => deleteSticker(p.name, url)} className="absolute -top-1.5 -right-1.5 grid size-7 place-items-center rounded-full bg-card ring-1 ring-border" title="Remove">
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </button>
                    )}
                  </div>
                ))}
                {p.stickers.length === 0 && <p className="text-xs text-muted-foreground">No stickers — upload some.</p>}
              </div>
            </div>
          ))}
        </div>}
    </div>
  );
}
