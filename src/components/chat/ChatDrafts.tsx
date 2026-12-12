import { createContext, useContext, useState, type ReactNode } from 'react';

type Draft = { body: string; attachment: string | null };
type DraftStore = {
  drafts: Map<string, Draft>;
  update: (id: string, change: Partial<Draft>) => void;
};

const Drafts = createContext<DraftStore | null>(null);
const empty: Draft = { body: '', attachment: null };

export function ChatDrafts({ children }: { children: ReactNode }) {
  const [drafts, setDrafts] = useState(() => new Map<string, Draft>());
  function update(id: string, change: Partial<Draft>) {
    setDrafts(previous => {
      const next = new Map(previous);
      const draft = { ...(previous.get(id) ?? empty), ...change };
      if (draft.body || draft.attachment) next.set(id, draft);
      else next.delete(id);
      return next;
    });
  }
  return <Drafts.Provider value={{ drafts, update }}>{children}</Drafts.Provider>;
}

export function useChatDraft(id: string | null) {
  const store = useContext(Drafts);
  if (!store) throw new Error('ChatDrafts provider missing');
  const draft = id ? store.drafts.get(id) ?? empty : empty;
  return {
    draft: draft.body,
    attachment: draft.attachment,
    setDraft: (body: string) => { if (id) store.update(id, { body }); },
    setAttachment: (attachment: string | null) => { if (id) store.update(id, { attachment }); },
    clearDraft: () => { if (id) store.update(id, empty); },
  };
}
