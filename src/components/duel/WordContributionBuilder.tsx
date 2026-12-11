"use client";

import { useEffect, useRef, useState } from "react";
import { BookmarkSimple, Check, MagnifyingGlass, Plus, X } from "@phosphor-icons/react";
import type { DuelWordInput } from "@/lib/duel/queries";

type VocabChoice = {
  id?: string;
  wordId?: number | null;
  word: string;
  reading: string;
  meaning: string;
  pos?: string;
  inMyVocab?: boolean;
};

type SlotState = DuelWordInput & {
  pos?: string;
  fromDictionary?: boolean;
  saveToMyVocab?: boolean;
};

const EMPTY_SLOT = (): SlotState => ({
  word: "",
  reading: "",
  meaning: "",
  hint: "",
  associationPrompt: null,
  fromDictionary: false,
  saveToMyVocab: false,
});

export default function WordContributionBuilder({
  submitLabel,
  submitting,
  error,
  onSubmit,
}: {
  submitLabel: string;
  submitting: boolean;
  error: string | null;
  onSubmit: (word: DuelWordInput) => void;
}) {
  const [slot, setSlot] = useState<SlotState>(EMPTY_SLOT);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"vocab" | "dictionary">("vocab");
  const [vocabList, setVocabList] = useState<VocabChoice[]>([]);
  const [dictList, setDictList] = useState<VocabChoice[]>([]);
  const [search, setSearch] = useState("");
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [dictHasMore, setDictHasMore] = useState(false);
  const [vocabLimit, setVocabLimit] = useState(30);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  function fetchVocab() {
    if (vocabList.length > 0) return;
    setLoadingList(true);
    fetch("/api/flashcards")
      .then((r) => r.json())
      .then((d) => {
        const cards = (d.cards ?? []) as {
          id: string;
          word: string;
          reading: string;
          meaning: string;
          partOfSpeech?: string;
        }[];
        setVocabList(
          cards.map((c) => ({
            id: c.id,
            word: c.word,
            reading: c.reading ?? "",
            meaning: c.meaning,
            pos: c.partOfSpeech ?? "noun",
            inMyVocab: true,
          }))
        );
      })
      .catch(() => {})
      .finally(() => setLoadingList(false));
  }

  function fetchDictionary(query: string, offset = 0) {
    if (offset === 0) setLoadingList(true);
    else setLoadingMore(true);

    fetch(`/api/duel/words?q=${encodeURIComponent(query)}&offset=${offset}`)
      .then((r) => r.json())
      .then((d) => {
        const next = (d.words ?? []) as VocabChoice[];
        setDictList((prev) => (offset === 0 ? next : [...prev, ...next]));
        setDictHasMore(Boolean(d.hasMore));
      })
      .catch(() => {})
      .finally(() => {
        setLoadingList(false);
        setLoadingMore(false);
      });
  }

  function openPicker() {
    setPickerOpen(true);
    setSearch("");
    setVocabLimit(30);
    setPickerTab("vocab");
    fetchVocab();
  }

  function switchTab(nextTab: "vocab" | "dictionary") {
    setPickerTab(nextTab);
    setVocabLimit(30);
    if (nextTab === "vocab") fetchVocab();
    else fetchDictionary(search, 0);
  }

  function handlePick(item: VocabChoice) {
    const fromDict = !item.inMyVocab;
    setSlot((prev) => ({
      ...prev,
      word: item.word,
      reading: item.reading ?? "",
      meaning: item.meaning,
      pos: item.pos ?? "noun",
      fromDictionary: fromDict,
      saveToMyVocab: false,
    }));
    setPickerOpen(false);
    setSearch("");
  }

  async function handleFormSubmit() {
    if (slot.fromDictionary && slot.saveToMyVocab && slot.word && slot.meaning) {
      await fetch("/api/flashcards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word: {
            word: slot.word,
            reading: slot.reading ?? "",
            romaji: "",
            meaning: slot.meaning,
            pos: slot.pos ?? "noun",
          },
        }),
      }).catch(() => {});
    }

    onSubmit({
      word: slot.word,
      reading: slot.reading,
      meaning: slot.meaning,
      hint: slot.hint,
      associationPrompt: slot.associationPrompt,
    });
  }

  const allFilteredVocab = vocabList.filter((v) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      v.word.includes(q) ||
      v.reading.includes(q) ||
      v.meaning.toLowerCase().includes(q)
    );
  });
  const filteredVocab = allFilteredVocab.slice(0, vocabLimit);
  const vocabHasMore = filteredVocab.length < allFilteredVocab.length;

  useEffect(() => {
    if (!pickerOpen) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        if (pickerTab === "vocab" && vocabHasMore) {
          setVocabLimit((prev) => prev + 30);
        } else if (pickerTab === "dictionary" && dictHasMore && !loadingList && !loadingMore) {
          fetchDictionary(search, dictList.length);
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [pickerOpen, pickerTab, vocabHasMore, dictHasMore, loadingList, loadingMore, search, dictList.length]);

  const visibleList = pickerTab === "vocab" ? filteredVocab : dictList;
  const selected = slot.word.trim().length > 0;
  const valid = selected && slot.meaning.trim().length > 0;

  return (
    <div className="space-y-3">
      {!selected ? (
        <button
          type="button"
          onClick={openPicker}
          className="group flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-border bg-background/60 py-8 px-4 text-center transition hover:border-indigo-ai hover:bg-indigo-ai/5 cursor-pointer"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-ai/10 text-indigo-ai transition group-hover:scale-105">
            <Plus size={18} weight="bold" />
          </span>
          <span className="text-sm font-extrabold text-foreground group-hover:text-indigo-ai">
            Choose Word to Send
          </span>
          <span className="text-[11px] text-muted">
            Pick from your /vocab or search the dictionary
          </span>
        </button>
      ) : (
        <div className="rounded-2xl border-2 border-border bg-card p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-ai">
                Your Word (+1)
              </span>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="font-jp text-lg font-bold text-foreground">
                  {slot.word}
                </span>
                {slot.reading && slot.reading !== slot.word && (
                  <span className="font-jp text-xs text-indigo-ai/80">{slot.reading}</span>
                )}
              </div>
              <p className="text-xs font-medium text-muted line-clamp-1">{slot.meaning}</p>
            </div>
            <button
              type="button"
              onClick={openPicker}
              className="shrink-0 rounded-xl border border-border bg-background px-2.5 py-1 text-[11px] font-bold text-muted hover:border-indigo-ai hover:text-indigo-ai cursor-pointer"
            >
              Change
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-muted mb-1">
                JP → EN Hint
              </label>
              <input
                value={slot.hint ?? ""}
                onChange={(e) => setSlot((p) => ({ ...p, hint: e.target.value }))}
                placeholder="Hint when guessing English"
                className="w-full rounded-xl border-2 border-border bg-background px-3 py-2 text-xs font-medium text-foreground outline-none focus:border-indigo-ai"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-muted mb-1">
                Optional 3rd Card (Association → JP)
              </label>
              <input
                value={slot.associationPrompt ?? ""}
                onChange={(e) =>
                  setSlot((p) => ({
                    ...p,
                    associationPrompt: e.target.value.trim() ? e.target.value : null,
                  }))
                }
                placeholder="Personal prompt to unlock a 3rd quiz card"
                className="w-full rounded-xl border-2 border-border bg-background px-3 py-2 text-xs font-medium text-foreground outline-none focus:border-indigo-ai"
              />
            </div>
          </div>

          {slot.fromDictionary && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setSlot((p) => ({ ...p, saveToMyVocab: !p.saveToMyVocab }))
                }
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                  slot.saveToMyVocab
                    ? "border-emerald-500 bg-emerald-500/10 text-emerald-600"
                    : "border-border bg-background text-muted hover:border-emerald-500"
                }`}
              >
                {slot.saveToMyVocab ? <Check size={12} weight="bold" /> : <BookmarkSimple size={12} />}
                {slot.saveToMyVocab ? "Will save to /vocab" : "+ Save to my /vocab"}
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-500">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={!valid || submitting}
        onClick={handleFormSubmit}
        className="w-full rounded-2xl bg-indigo-ai border-b-4 border-indigo-deep py-3 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 active:translate-y-[1px] disabled:opacity-45 cursor-pointer"
      >
        {submitting ? "Sending..." : submitLabel}
      </button>

      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="flex h-[75vh] max-h-[620px] w-full max-w-md flex-col rounded-3xl border border-border bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3">
              <h3 className="font-display text-base font-bold">Choose a Japanese Word</h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-border/50 text-muted hover:bg-border"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-border/40 p-1">
              <button
                type="button"
                onClick={() => switchTab("vocab")}
                className={`rounded-xl py-1.5 text-xs font-bold transition cursor-pointer ${
                  pickerTab === "vocab"
                    ? "bg-card text-indigo-ai shadow-sm"
                    : "text-muted"
                }`}
              >
                My Vocab
              </button>
              <button
                type="button"
                onClick={() => switchTab("dictionary")}
                className={`rounded-xl py-1.5 text-xs font-bold transition cursor-pointer ${
                  pickerTab === "dictionary"
                    ? "bg-card text-indigo-ai shadow-sm"
                    : "text-muted"
                }`}
              >
                Dictionary
              </button>
            </div>

            <div className="relative mb-3">
              <MagnifyingGlass
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                value={search}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearch(val);
                  if (pickerTab === "dictionary") fetchDictionary(val);
                }}
                placeholder={
                  pickerTab === "vocab"
                    ? "Filter your vocab..."
                    : "Search dictionary (JP, kana, or English)..."
                }
                className="w-full rounded-xl border-2 border-border bg-background pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-ai"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto space-y-1.5 pr-1">
              {loadingList ? (
                <p className="py-8 text-center text-xs text-muted">Loading words...</p>
              ) : visibleList.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <p className="text-xs text-muted">
                    {pickerTab === "vocab"
                      ? "No matching words in your vocab."
                      : "No matching dictionary words found."}
                  </p>
                  {pickerTab === "vocab" && (
                    <button
                      type="button"
                      onClick={() => switchTab("dictionary")}
                      className="text-xs font-bold text-indigo-ai underline cursor-pointer"
                    >
                      Search Dictionary instead →
                    </button>
                  )}
                </div>
              ) : (
                visibleList.map((v, i) => (
                  <button
                    key={v.id ?? `${v.word}-${i}`}
                    type="button"
                    onClick={() => handlePick(v)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-left transition hover:border-indigo-ai cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="font-jp text-sm font-bold text-foreground">
                          {v.word}
                        </span>
                        {v.reading && v.reading !== v.word && (
                          <span className="font-jp text-xs text-indigo-ai/80">
                            {v.reading}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted">{v.meaning}</p>
                    </div>
                    {pickerTab === "dictionary" && (
                      <span className="shrink-0 rounded-full bg-border/50 px-2 py-0.5 text-[10px] font-bold text-muted">
                        {v.inMyVocab ? "In Vocab" : v.pos ?? "word"}
                      </span>
                    )}
                  </button>
                ))
              )}
              {(pickerTab === "vocab" ? vocabHasMore : dictHasMore) && (
                <div ref={sentinelRef} className="py-2 text-center text-[11px] text-muted">
                  {loadingMore ? "Loading more..." : "Scroll for more"}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
