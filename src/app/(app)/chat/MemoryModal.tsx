"use client";

import { useEffect, useMemo, useState } from "react";
import { keysForRequest } from "@/lib/api-keys";
import { embedText } from "@/lib/embeddings";

export type Memory = {
  id: string;
  content: string;
  category: string;
  importance?: number;
  createdAt: string;
};

const USER_CATEGORIES = [
  "profile",
  "preference",
  "fact",
  "goal",
  "relationship",
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  profile: "Profile",
  preference: "Preference",
  fact: "Fact",
  goal: "Goal",
  relationship: "Relationship",
  self_story: "Kai's Story",
};

type MemoryTab = "about_you" | "kai_story";

export type MemoryModalProps = {
  chatId?: string | null;
  chatName?: string | null;
  chatKind?: string | null; // "group" | "dm" | "persona"
  personaId?: string | null;
  personaName?: string | null;
  onClose: () => void;
};

export default function MemoryModal({
  chatId,
  chatName,
  chatKind,
  personaId,
  personaName = "Kai",
  onClose,
}: MemoryModalProps) {
  const [memories, setMemories] = useState<Memory[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<MemoryTab>("about_you");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [draft, setDraft] = useState("");
  const [draftCategory, setDraftCategory] = useState<string>("fact");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [busy, setBusy] = useState(false);

  // Close on Escape key and lock body scrolling
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // Load memories for this specific conversation
  const query = chatId
    ? `chatId=${encodeURIComponent(chatId)}`
    : personaId
      ? `personaId=${encodeURIComponent(personaId)}`
      : "";

  useEffect(() => {
    let cancelled = false;
    if (!query) return;

    fetch(`/api/memory?${query}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) {
          setMemories(d?.memories ?? []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMemories([]);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [query]);

  function indexInBackground(mem: Memory) {
    const key = keysForRequest()[0];
    if (!key || !mem.id || !mem.content) return;
    void embedText(mem.content, key)
      .then((vec) => {
        if (!vec) return;
        return fetch("/api/chat/recall/index", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceType: mem.category === "self_story" ? "self_story" : "memory",
            sourceId: mem.id,
            content: mem.content,
            embedding: vec,
            chatId: chatId ?? null,
            personaId: chatId ? null : (personaId ?? null),
          }),
        });
      })
      .catch(() => {});
  }

  async function addMemory() {
    const content = draft.trim();
    if (!content || busy) return;
    setBusy(true);

    const category = tab === "kai_story" ? "self_story" : draftCategory;

    try {
      const payload = {
        content,
        category,
        ...(chatId ? { chatId } : { personaId }),
      };

      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const d = await res.json();
        if (d.memory) {
          setMemories((prev) => [
            d.memory,
            ...(prev ?? []).filter((m) => m.id !== d.memory.id),
          ]);
          setDraft("");
          indexInBackground(d.memory);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(id: string) {
    const content = editDraft.trim();
    if (!content || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/memory/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (res.ok) {
        const d = await res.json();
        if (d.memory) {
          setMemories((prev) =>
            prev?.map((m) => (m.id === id ? d.memory : m)) ?? null
          );
          setEditingId(null);
          setEditDraft("");
          indexInBackground(d.memory);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeMemory(id: string) {
    setMemories((prev) => prev?.filter((m) => m.id !== id) ?? null);
    await fetch(`/api/memory/${id}`, { method: "DELETE" }).catch(() => {});
  }

  const userMemories = useMemo(
    () => (memories ?? []).filter((m) => m.category !== "self_story"),
    [memories]
  );

  const storyMemories = useMemo(
    () => (memories ?? []).filter((m) => m.category === "self_story"),
    [memories]
  );

  const filteredMemories = useMemo(() => {
    const source =
      tab === "kai_story"
        ? storyMemories
        : activeCategory === "all"
          ? userMemories
          : userMemories.filter((m) => m.category === activeCategory);
    return [...source].sort(
      (a, b) => (b.importance ?? 0) - (a.importance ?? 0)
    );
  }, [tab, storyMemories, userMemories, activeCategory]);

  const isGroup = chatKind === "group";
  const isDm = chatKind === "dm";
  const title = isGroup
    ? chatName
      ? `${chatName} memory`
      : "Group memory"
    : isDm
      ? "Chat memory"
      : `${personaName}'s memory`;

  const subtitle =
    tab === "kai_story"
      ? `Stories and details ${personaName} has shared in this chat. Edit anytime.`
      : isGroup
        ? `What ${personaName} remembers from this group. Only you can see this.`
        : isDm
          ? "Notes from this conversation. Only you can see them."
          : `Notes ${personaName} remembers about you in this conversation.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/30 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="memory-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl border-2 border-border bg-card sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/60 px-5 pt-4 pb-3">
          <div className="min-w-0 flex-1">
            <h2 id="memory-modal-title" className="font-display text-lg font-bold">
              {title}
            </h2>
            <p className="truncate text-xs text-muted">{subtitle}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted/70 transition-colors hover:bg-border/60 hover:text-foreground"
          >
            ✕
          </button>
        </div>

        {/* Top-level 2-tab switch: About You vs Kai's Story */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-border/40 px-5 py-2.5">
          <button
            type="button"
            onClick={() => {
              setTab("about_you");
              setEditingId(null);
            }}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              tab === "about_you"
                ? "bg-indigo-ai text-white shadow-xs"
                : "bg-bg/60 text-muted hover:text-foreground"
            }`}
          >
            About You {memories ? `(${userMemories.length})` : ""}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("kai_story");
              setEditingId(null);
            }}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              tab === "kai_story"
                ? "bg-sakura text-white shadow-xs"
                : "bg-bg/60 text-muted hover:text-foreground"
            }`}
          >
            {personaName}&apos;s Story {memories ? `(${storyMemories.length})` : ""}
          </button>
        </div>

        {/* Sub-category filter pills for About You (wrap cleanly, never clip) */}
        {tab === "about_you" && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/40 px-5 py-2">
            <button
              type="button"
              onClick={() => setActiveCategory("all")}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                activeCategory === "all"
                  ? "bg-indigo-ai text-white"
                  : "border border-border bg-card text-muted hover:border-indigo-ai/50 hover:text-foreground"
              }`}
            >
              All ({userMemories.length})
            </button>
            {USER_CATEGORIES.map((cat) => {
              const count = userMemories.filter((m) => m.category === cat).length;
              const label = CATEGORY_LABELS[cat] ?? cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                    activeCategory === cat
                      ? "bg-indigo-ai text-white"
                      : "border border-border bg-card text-muted hover:border-indigo-ai/50 hover:text-foreground"
                  }`}
                >
                  {label} {count > 0 && `(${count})`}
                </button>
              );
            })}
          </div>
        )}

        {/* Scrollable Memory List */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {loading ? (
            <div className="py-10 text-center text-xs text-muted">
              Loading memories…
            </div>
          ) : filteredMemories.length === 0 ? (
            <div className="my-4 rounded-2xl border-2 border-dashed border-border p-8 text-center">
              <p className="text-sm font-bold text-foreground">
                {tab === "kai_story"
                  ? `No ${personaName} stories yet`
                  : "No memories yet"}
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs text-muted">
                {tab === "kai_story"
                  ? `As you chat, ${personaName} will share anecdotes about her life—or you can write one below.`
                  : `${personaName} will naturally keep notes from this conversation, or you can add details below.`}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {filteredMemories.map((m) => {
                const isStory = m.category === "self_story";
                const label = CATEGORY_LABELS[m.category] ?? m.category;
                return (
                  <div
                    key={m.id}
                    className={`flex items-start justify-between gap-3 rounded-2xl border bg-card p-3 transition-colors ${
                      isStory
                        ? "border-sakura/30 hover:border-sakura/60"
                        : "border-border/80 hover:border-indigo-ai/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span
                        className={`mb-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          isStory
                            ? "bg-sakura/15 text-sakura"
                            : "text-muted/70"
                        }`}
                      >
                        {isStory ? `${personaName}'s Story` : label}
                      </span>
                      {editingId === m.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void saveEdit(m.id);
                          }}
                          className="flex flex-col gap-2"
                        >
                          <textarea
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            rows={2}
                            className="w-full rounded-xl border border-indigo-ai/60 bg-bg/50 px-3 py-1.5 text-sm outline-none focus:border-indigo-ai"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={busy || !editDraft.trim()}
                              className="rounded-full bg-indigo-ai px-3 py-1 text-[11px] font-bold text-white disabled:opacity-40"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditDraft("");
                              }}
                              className="rounded-full border border-border px-3 py-1 text-[11px] font-semibold text-muted"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <p className="font-jp text-sm font-medium leading-relaxed text-foreground">
                          {m.content}
                        </p>
                      )}
                    </div>
                    {editingId !== m.id && (
                      <div className="flex shrink-0 items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(m.id);
                            setEditDraft(m.content);
                          }}
                          className="text-xs font-semibold text-muted/70 transition-colors hover:text-indigo-ai"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeMemory(m.id)}
                          className="text-xs font-semibold text-muted/60 transition-colors hover:text-sakura"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Add Memory Form at Bottom */}
        <div className="border-t border-border/60 bg-card p-3 sm:px-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addMemory();
            }}
            className="flex items-center gap-2"
          >
            {tab === "about_you" && (
              <select
                value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value)}
                className="rounded-full border border-border bg-bg/50 px-3 py-1.5 text-xs font-semibold text-foreground outline-none focus:border-indigo-ai"
              >
                {USER_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            )}
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                tab === "kai_story"
                  ? `Add a story or detail about ${personaName}…`
                  : "Add a memory note about you…"
              }
              className="min-w-0 flex-1 rounded-full border border-border bg-bg/50 px-3.5 py-1.5 text-xs outline-none placeholder:text-muted/60 transition-colors focus:border-indigo-ai focus:bg-card"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold text-white transition-colors disabled:opacity-40 ${
                tab === "kai_story"
                  ? "bg-sakura hover:brightness-105"
                  : "bg-indigo-ai hover:bg-indigo-deep"
              }`}
            >
              {busy ? "…" : "Add"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
