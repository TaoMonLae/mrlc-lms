import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { MessageSquare, X, ArrowLeft, Send, Maximize2, Camera, Clock, Download, Pin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useChatDraft } from './ChatDrafts';
import { UserAvatar } from '@/components/ui/user-avatar';
import { format, isToday } from 'date-fns';
import { toast } from 'sonner';
import { apiGet, apiSend } from '../../lib/api';
import { useChat } from '../../providers/ChatProvider';
import { useAuth } from '../../providers/AuthProvider';
import { useFloatingPanel } from '../../providers/FloatingPanelProvider';
import { StickerPicker, isStickerUrl } from './StickerPicker';
import CameraCapture from '../CameraCapture';
import { chatTextParts } from '../../lib/chatLinks';

const timeLeftShort = (iso: string) => { const m = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60000)); return m < 60 ? `${m}m` : `${Math.round(m / 60)}h`; };

interface Contact { id: string; name: string; role: string; profilePhotoUrl?: string | null }
interface Participant extends Contact { lastReadAt?: string | null }
interface ConvSummary {
  id: string; type: string; title: string; unread: number; lastMessageAt: string; isPinned?: boolean;
  participants: Contact[];
  lastMessage: { body: string } | null;
}
interface ChatMsg { id: string; body: string; attachmentUrl?: string | null; expiresAt?: string | null; sender: Contact; createdAt: string; mine: boolean }
interface ConvDetail { id: string; title: string | null; participants: Participant[]; oversight: boolean; messages: ChatMsg[]; pinnedMessages?: { id: string; body: string; senderName: string; attachmentUrl?: string | null }[] }

const POLL_MS = 8000;
const timeLabel = (iso: string) => { const d = new Date(iso); return isToday(d) ? format(d, 'HH:mm') : format(d, 'd MMM'); };

/** Messenger-style floating chat, available on every page (hidden on /chat). */
export default function ChatWidget() {
  const location = useLocation();
  const { onlineUserIds, eventTick, setActiveConversation, typingNames, sendTyping } = useChat();
  const { user } = useAuth();
  const myId = user?.id;
  const canSave = user?.role === 'ADMIN' || user?.role === 'TEACHER';
  const isChatRoute = location.pathname.startsWith('/chat');
  const { isOpen: open, setOpen } = useFloatingPanel('chat');
  const [camera, setCamera] = useState(false);
  const [conversations, setConversations] = useState<ConvSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConvDetail | null>(null);
  const { draft, setDraft } = useChatDraft(activeId);
  const [sending, setSending] = useState(false);
  const [showPinned, setShowPinned] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef<string | null>(null);
  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);

  const unread = conversations.reduce((n, c) => n + (c.unread || 0), 0);

  async function loadList() {
    try { setConversations(await apiGet<ConvSummary[]>('/api/chat/conversations')); } catch { /* keep */ }
  }
  async function openConversation(id: string) {
    activeIdRef.current = id;
    setActiveId(id);
    setDetail(null);
    setShowPinned(false);
    try {
      const d = await apiGet<ConvDetail>(`/api/chat/conversations/${id}/messages`);
      if (activeIdRef.current !== id) return; // user already switched to another conversation
      setDetail(d);
      if (!d.oversight) {
        apiSend(`/api/chat/conversations/${id}/read`, 'POST').catch(() => {});
        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
      }
    } catch {
      if (activeIdRef.current === id) {
        activeIdRef.current = null;
        setActiveId(null);
        toast.error('Could not open this conversation. Try again.');
      }
    }
  }

  // A slower/older response for a thread the user has since navigated away
  // from can resolve after a newer one -- only apply it if it's still for
  // the currently-open conversation, otherwise it silently overwrites the
  // active thread with stale/unrelated data (this is what made chat appear
  // to "disappear" intermittently).
  function applyDetailIfStillActive(id: string, d: ConvDetail) {
    if (activeIdRef.current === id) setDetail(d);
  }

  // Poll the open thread when active (the full /chat page handles its own).
  useEffect(() => {
    if (isChatRoute) return;
    let cancelled = false;
    loadList();
    const t = setInterval(() => {
      if (cancelled) return;
      loadList();
      const id = activeIdRef.current;
      if (id && open && !cancelled) {
        apiGet<ConvDetail>(`/api/chat/conversations/${id}/messages`).then((d) => applyDetailIfStillActive(id, d)).catch(() => {});
      }
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [open, isChatRoute]);

  // React to the app-wide live connection (provided by ChatProvider).
  useEffect(() => {
    if (isChatRoute || eventTick === 0) return;
    let cancelled = false;
    loadList();
    const id = activeIdRef.current;
    if (id && !cancelled) {
      apiGet<ConvDetail>(`/api/chat/conversations/${id}/messages`).then((d) => applyDetailIfStillActive(id, d)).catch(() => {});
    }
    return () => { cancelled = true; };
  }, [eventTick, isChatRoute]);

  // Tell the provider which thread is open so it suppresses its toast for it.
  useEffect(() => {
    if (isChatRoute) return;
    setActiveConversation(open ? activeId : null);
  }, [open, activeId, isChatRoute, setActiveConversation]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [detail?.messages.length, activeId, open]);

  async function send() {
    const body = draft.trim();
    if (sending || !body || !activeId) return;
    const conversationId = activeId;
    const originalDraft = draft;
    setSending(true);
    setDraft('');
    try {
      const msg = await apiSend<ChatMsg>(`/api/chat/conversations/${conversationId}/messages`, 'POST', { body });
      setDetail((d) => (d && d.id === conversationId && !d.messages.some((m) => m.id === msg.id) ? { ...d, messages: [...d.messages, msg] } : d));
      loadList();
    } catch (err: any) {
      toast.error(err.message || 'Could not send message');
      setDraft(originalDraft);
    } finally { setSending(false); }
  }

  async function sendSticker(url: string) {
    if (!activeId || sending) return;
    const conversationId = activeId;
    setSending(true);
    try {
      const msg = await apiSend<ChatMsg>(`/api/chat/conversations/${conversationId}/messages`, 'POST', { body: '', attachmentUrl: url });
      setDetail((d) => (d && d.id === conversationId && !d.messages.some((m) => m.id === msg.id) ? { ...d, messages: [...d.messages, msg] } : d));
      loadList();
    } catch { /* ignore */ }
    finally { setSending(false); }
  }

  async function sendCameraPhoto(blob: Blob) {
    if (!activeId || sending) {
      if (sending) return;
      toast.error('Please open a conversation first');
      return;
    }
    const conversationId = activeId;
    setCamera(false);
    setSending(true);
    try {
      const fd = new FormData();
      fd.append('file', blob, 'photo.jpg');
      const token = sessionStorage.getItem('auth_token');
      const upRes = await fetch('/api/chat-media', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
      const up = await upRes.json().catch(() => ({}));
      if (!upRes.ok) throw new Error(up.error || 'Upload failed');
      const msg = await apiSend<ChatMsg>(`/api/chat/conversations/${conversationId}/messages`, 'POST', { attachmentUrl: up.url, ephemeral: true });
      setDetail((d) => (d && d.id === conversationId && !d.messages.some((m) => m.id === msg.id) ? { ...d, messages: [...d.messages, msg] } : d));
      loadList();
    } catch (err: any) {
      toast.error(err.message || 'Could not send photo');
    } finally { setSending(false); }
  }

  // The full chat page has its own UI; don't double up there.
  if (location.pathname.startsWith('/chat')) return null;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        aria-label="Open chat"
        className="fixed bottom-4 right-4 z-50 grid size-11 place-items-center rounded-sm border border-academic-navy-deep bg-academic-navy-deep text-white transition-colors hover:bg-action-solid"
      >
        <MessageSquare className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white ring-2 ring-white dark:ring-canvas">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="fixed inset-x-3 bottom-3 z-50 flex h-[75vh] max-h-[560px] flex-col overflow-hidden rounded-sm border border-border bg-card shadow-lg sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-96">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <div className="flex items-center gap-2">
          {activeId && <button aria-label="Back" onClick={() => { setActiveId(null); setDetail(null); }} className="text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /></button>}
          <span className="font-semibold text-foreground">
            {detail ? (
              <span className="flex flex-col leading-tight">
                <span>{detail.title || detail.participants.filter((p) => p.id !== myId).map((p) => p.name).join(', ')}</span>
                {(() => {
                  const others = detail.participants.filter((p) => p.id !== myId);
                  const anyOnline = others.some((o) => onlineUserIds.has(o.id));
                  return <span className={`text-[11px] font-medium ${anyOnline ? 'text-emerald-600' : 'text-muted-foreground'}`}>{anyOnline ? 'Active now' : 'Offline'}</span>;
                })()}
              </span>
            ) : <span className="flex items-center gap-2"><MessageSquare className="h-4 w-4 text-aubergine-600" /> Messages</span>}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Link to="/chat" state={{ conversationId: activeId }} onClick={() => setOpen(false)} aria-label="Open full chat" title="Open full chat" className="text-muted-foreground hover:text-muted-foreground"><Maximize2 className="h-4 w-4" /></Link>
          <button onClick={() => setOpen(false)} aria-label="Close chat" className="text-muted-foreground hover:text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
      </div>

      {!detail ? (
        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <div className="grid h-full place-items-center px-6 text-center text-sm text-muted-foreground">
              No conversations yet.
              <Link to="/chat" className="mt-2 text-aubergine-600 hover:underline">Open chat to start one</Link>
            </div>
          ) : conversations.map((c) => {
            const others = c.participants?.filter((p) => p.id !== myId) ?? [];
            // For a 1:1 chat, show the other person's real photo; a GROUP's
            // title is a group name, not one person, so keep the initials
            // fallback there.
            const avatarSrc = c.type === 'DIRECT' ? others[0]?.profilePhotoUrl : null;
            return (
            <button key={c.id} onClick={() => openConversation(c.id)} className="flex w-full items-start gap-3 border-b border-border p-3 text-left hover:bg-muted/50">
              <div className="relative shrink-0">
                <UserAvatar name={c.title} src={avatarSrc} className="h-9 w-9 text-xs" />
                {others.some((p) => onlineUserIds.has(p.id)) && (
                  <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-surface-indigo" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1 truncate text-sm font-medium text-foreground">{c.isPinned && <Pin aria-label="Pinned" className="h-3 w-3 shrink-0 text-academic-teal" />}<span className="truncate">{c.title}</span></span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{timeLabel(c.lastMessageAt)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-muted-foreground">{c.lastMessage?.body ?? 'No messages yet'}</span>
                  {c.unread > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-aubergine-600 px-1 text-[11px] font-bold text-white">{c.unread}</span>}
                </div>
              </div>
            </button>
            );
          })}
        </div>
      ) : (
        <>
          {!!detail.pinnedMessages?.length && <div className="border-b border-border bg-muted/30 px-3 py-2">
            <button type="button" onClick={() => setShowPinned((value) => !value)} className="flex w-full items-center gap-2 text-left text-xs font-medium text-foreground" aria-expanded={showPinned}><Pin className="h-3.5 w-3.5 text-academic-teal" /> {detail.pinnedMessages.length} pinned {detail.pinnedMessages.length === 1 ? 'message' : 'messages'}</button>
            {showPinned && <div className="mt-2 max-h-36 space-y-2 overflow-y-auto">{detail.pinnedMessages.map((message) => <div key={message.id} className="border-t border-border pt-2 text-xs"><span className="font-semibold text-muted-foreground">{message.senderName}</span><p className="mt-1 whitespace-pre-wrap break-words text-foreground">{chatTextParts(message.body || (message.attachmentUrl ? 'Image' : '')).map((part, index) => part.href ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">{part.text}</a> : <span key={index}>{part.text}</span>)}</p></div>)}</div>}
          </div>}
          <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto p-3">
            {detail.messages.length === 0 ? <p className="py-8 text-center text-xs text-muted-foreground">No messages yet.</p> :
              detail.messages.map((m) => {
                const sticker = isStickerUrl(m.attachmentUrl) && !m.body;
                return (
                <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[80%] text-sm ${sticker ? '' : `rounded-sm px-3 py-1.5 ${m.mine ? 'bg-aubergine-600 text-white' : 'bg-muted text-foreground'}`}`}>
                    {!m.mine && <p className={`mb-0.5 text-[11px] font-bold uppercase tracking-wide ${sticker ? 'text-muted-foreground' : 'opacity-70'}`}>{m.sender.name}</p>}
                    {m.attachmentUrl && <img src={m.attachmentUrl} alt={sticker ? 'sticker' : 'attachment'} className={sticker ? 'h-24 w-24' : 'mb-1 max-h-40 rounded-lg'} />}
                    {m.expiresAt && (
                      <div className={`mb-0.5 flex items-center gap-1.5 text-[11px] ${m.mine ? 'text-white/80' : 'text-muted-foreground'}`}>
                        <Clock className="h-3 w-3" /> {timeLeftShort(m.expiresAt)}
                        {canSave && m.attachmentUrl && <a href={m.attachmentUrl} download className="inline-flex items-center gap-0.5 underline"><Download className="h-3 w-3" /> Save</a>}
                      </div>
                    )}
                    {m.body && <p className="whitespace-pre-wrap break-words">{chatTextParts(m.body).map((part, index) => part.href
                      ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2 hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">{part.text}</a>
                      : <span key={index}>{part.text}</span>)}</p>}
                    <p className={`mt-0.5 text-[11px] ${m.mine ? 'text-right text-muted-foreground' : 'text-muted-foreground'} ${sticker ? '' : m.mine ? 'text-white/70' : ''}`}>{timeLabel(m.createdAt)}</p>
                  </div>
                </div>
                );
              })}
            {(() => {
              const last = detail.messages[detail.messages.length - 1];
              if (!last?.mine) return null;
              const others = detail.participants.filter((p) => p.id !== myId);
              const seen = others.some((o) => o.lastReadAt && new Date(o.lastReadAt) >= new Date(last.createdAt));
              return <p className="pr-1 text-right text-[11px] text-muted-foreground">{seen ? 'Seen' : 'Sent'}</p>;
            })()}
            {(() => {
              const names = activeId ? typingNames(activeId) : [];
              if (names.length === 0) return null;
              const label = names.length === 1 ? `${names[0]} is typing` : `${names.length} people typing`;
              return (
                <div className="flex justify-start" aria-live="polite">
                  <div className="flex items-center gap-1.5 rounded-sm bg-muted px-2.5 py-1.5">
                    <span className="flex gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                      <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                      <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                    </span>
                    <span className="text-[11px] text-muted-foreground">{label}…</span>
                  </div>
                </div>
              );
            })()}
          </div>
          {detail.oversight ? (
            <div className="border-t border-border p-2 text-center text-[11px] text-muted-foreground">Admin oversight — read only</div>
          ) : (
            <div className="flex items-center gap-1 border-t border-border p-2">
              <Button aria-label="Camera (disappears in 24h)" variant="ghost" size="icon" className="h-9 w-9 shrink-0" title="Camera (disappears in 24h)" onClick={() => setCamera(true)} disabled={sending}><Camera className="h-4 w-4 text-muted-foreground" /></Button>
              <StickerPicker onSelect={sendSticker} />
              <Textarea rows={1} aria-label="Message" value={draft} maxLength={5000} onChange={(e) => { setDraft(e.target.value); if (e.target.value.trim() && activeId) sendTyping(activeId); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} placeholder="Type a message…" className="min-h-10 max-h-28 min-w-0 resize-none" disabled={sending} />
              <Button aria-label="Send message" size="icon" className="h-9 w-9 shrink-0" onClick={send} disabled={sending || !draft.trim()}>{sending ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Send className="h-4 w-4" />}</Button>
            </div>
          )}
        </>
      )}
      {camera && <CameraCapture onCapture={sendCameraPhoto} onClose={() => setCamera(false)} />}
    </div>
  );
}
