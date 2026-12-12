import React, { useEffect, useState } from 'react';
import { Plus, Trash2, RefreshCw, AlertCircle, CheckCircle2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiSend } from '@/src/lib/api';
import { toast } from 'sonner';
import { SettingsPanelHeader } from './SettingsPanel';

type RefreshResult = { ok: boolean; count: number; error?: string };

interface NewsSource {
  id: string;
  name: string;
  feedUrl: string;
  category: string | null;
  enabled: boolean;
  lastFetchedAt: string | null;
  lastError: string | null;
  _count: { articles: number };
  fullArticles: number;
}

export default function NewsSources() {
  const [sources, setSources] = useState<NewsSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', feedUrl: '', category: '' });
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const load = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      setSources(await apiGet<NewsSource[]>('/api/news-sources'));
    } catch {
      setLoadError(true);
      toast.error('Failed to load news sources');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.feedUrl.trim()) { toast.error('Name and feed URL are required'); return; }
    setSaving(true);
    try {
      const { refresh } = await apiSend<{ refresh: RefreshResult }>('/api/news-sources', 'POST', {
        name: form.name.trim(),
        feedUrl: form.feedUrl.trim(),
        category: form.category.trim() || undefined,
      });
      if (refresh.ok) toast.success(`Source added. Imported ${refresh.count} stories.`);
      else toast.warning(`Source saved. ${refresh.error || 'Check the feed address and try again.'}`);
      setForm({ name: '', feedUrl: '', category: '' });
      await load();
    } catch (e: any) {
      toast.error(e.message || 'Failed to add source');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (source: NewsSource) => {
    try {
      await apiSend(`/api/news-sources/${source.id}`, 'PUT', { enabled: !source.enabled });
      setSources((prev) => prev.map((s) => (s.id === source.id ? { ...s, enabled: !s.enabled } : s)));
    } catch (e: any) {
      toast.error(e.message || 'Failed to update source');
    }
  };

  const handleDelete = async (source: NewsSource) => {
    if (!confirm(`Remove "${source.name}"? Its ${source._count.articles} cached article(s) will also be deleted.`)) return;
    try {
      await apiSend(`/api/news-sources/${source.id}`, 'DELETE');
      setSources((prev) => prev.filter((s) => s.id !== source.id));
      toast.success('Source removed');
    } catch (e: any) {
      toast.error(e.message || 'Failed to remove source');
    }
  };

  const handleRefresh = async (source: NewsSource) => {
    setRefreshingId(source.id);
    try {
      const result = await apiSend<RefreshResult>(`/api/news-sources/${source.id}/refresh`, 'POST');
      if (result.ok) toast.success(`Refreshed ${result.count} stories from ${source.name}`);
      else toast.error(result.error || 'Fetch failed');
      await load();
    } catch (e: any) {
      toast.error(e.message || 'Refresh failed');
    } finally {
      setRefreshingId(null);
    }
  };

  return (
    <div>
      <SettingsPanelHeader title="News sources" description="Newsroom imports stories and photos from feeds and, where allowed, the original pages. Full articles can be read here. Summaries link to the publisher." />
      <div className="space-y-6 px-5 py-6 sm:px-7">
      <form onSubmit={handleAdd} className="grid grid-cols-1 gap-3 border border-border bg-muted/40 p-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="src-name">Name</Label>
          <Input id="src-name" required placeholder="e.g. BBC World News" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="src-url">RSS Feed URL</Label>
          <Input id="src-url" type="url" required placeholder="https://example.com/rss.xml" value={form.feedUrl} onChange={(e) => setForm((f) => ({ ...f, feedUrl: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="src-cat">Category (optional)</Label>
          <div className="flex gap-2">
            <Input id="src-cat" placeholder="World" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} />
            <Button type="submit" disabled={saving} className="shrink-0 min-h-11" aria-label={saving ? 'Adding source' : 'Add source'}>
              <Plus className="h-4 w-4" /> {saving ? 'Adding…' : 'Add'}
            </Button>
          </div>
        </div>
      </form>

      {loadError && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        <p className="text-destructive">News sources could not be loaded. Check the connection and try again.</p>
        <Button variant="outline" onClick={load}>Retry loading sources</Button>
      </div>}

      <div className="overflow-hidden border border-border">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <caption className="sr-only">News sources and feed status</caption>
            <thead className="bg-muted/50 text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-3 font-semibold">Source</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Full articles</th>
                <th className="px-4 py-3 font-semibold">Last fetched</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={6} className="px-4 py-8 text-center" role="status">Loading news sources…</td></tr>}
              {!loading && !loadError && sources.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">No feeds yet. Add an RSS feed above and its articles appear on the News page.</td></tr>
              )}
              {sources.map((s) => (
                <tr key={s.id} className="border-b border-border hover:bg-muted/50">
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">{s.name}</div>
                    <div className="text-sm text-muted-foreground truncate max-w-[280px]" title={s.feedUrl}>{s.feedUrl}</div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{s.category || '—'}</td>
                  <td className="px-4 py-3 text-muted-foreground tabular-nums whitespace-nowrap">{s.fullArticles} of {s._count.articles}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {s.lastFetchedAt ? formatDistanceToNow(new Date(s.lastFetchedAt), { addSuffix: true }) : 'Never'}
                  </td>
                  <td className="px-4 py-3">
                    {!s.enabled ? <span className="text-muted-foreground">Turned off</span> : s.lastError ? (
                      <div className="max-w-[260px] text-destructive">
                        <span className="flex items-center gap-1.5 font-medium"><AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Last fetch failed</span>
                        <span className="mt-0.5 block break-words text-xs">{s.lastError}</span>
                      </div>
                    ) : !s.lastFetchedAt ? (
                      <span className="text-muted-foreground">Awaiting refresh</span>
                    ) : (
                      <div className="flex items-center gap-1.5 text-success">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Working
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="sm" className="h-11 min-w-11" aria-label={`Refresh ${s.name}`} onClick={() => handleRefresh(s)} disabled={!s.enabled || refreshingId !== null || loading}>
                        <RefreshCw className={`h-3.5 w-3.5 ${refreshingId === s.id ? 'animate-spin' : ''}`} />
                      </Button>
                      <Button variant="ghost" size="sm" className="h-11 text-sm" aria-label={`${s.enabled ? 'Turn off' : 'Turn on'} ${s.name}`} disabled={refreshingId === s.id || loading} onClick={() => handleToggle(s)}>
                        {s.enabled ? 'Turn off' : 'Turn on'}
                      </Button>
                      <Button variant="ghost" size="sm" className="h-11 min-w-11 text-destructive hover:text-destructive" aria-label={`Remove ${s.name}`} disabled={refreshingId === s.id || loading} onClick={() => handleDelete(s)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </div>
    </div>
  );
}
