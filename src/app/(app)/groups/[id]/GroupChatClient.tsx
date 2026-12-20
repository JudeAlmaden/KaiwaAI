"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  chatWithPersona,
  proactiveKaiMessage,
  summarizeConversation,
  type PromptContext,
} from "@/lib/gemini";
import { getAutoMemory } from "@/lib/model-config";
import { keysForRequest } from "@/lib/api-keys";
import { embedText } from "@/lib/embeddings";
import {
  getProactiveChat,
  isKaiChatMuted,
  setKaiChatMuted,
  PROACTIVE,
} from "@/lib/proactive-config";
import { checkJapaneseGrammar, hasJapanese } from "@/lib/grammar-check";
import Avatar from "../../chat/Avatar";
import ModelSwitcher from "../../chat/ModelSwitcher";
import MemorySuggestions from "../../chat/MemorySuggestions";
import PersonaProfileDrawer from "../../chat/PersonaProfileDrawer";
import GroupKeyDialog from "./GroupKeyDialog";
import GroupSettings from "./GroupSettings";
import ConvMenu from "./ConvMenu";
import GroupBubble from "./GroupBubble";
import QuestStrip from "./QuestStrip";
import type { GMsg, GroupInfo } from "./group-types";
import { sessionDivider } from "./group-format";
import { getPusherClient } from "@/lib/pusher-client";
import {
  cacheKeys,
  readCache,
  writeCache,
  clearConversationCache,
  dropFromConvosCache,
  markConversationSeen,
} from "@/lib/chat-cache";
import {
  loadQuestForConv,
  updateQuestState,
  clearQuestForConv,
  buildQuestSystemPromptSuffix,
  extractQuestCompletions,
  type ActiveQuestState,
} from "@/lib/quests";
import {
  MOOD_EMOJI,
  MOOD_LABEL,
  canBeProactiveForMood,
  isMood,
  type Mood,
} from "@/lib/mood";
import { MAX_MESSAGE_CHARS, charLength, type MemorySuggestion } from "@/lib/types";
import { hasAnyKey } from "@/lib/api-keys";

function dedupeMessages(list: GMsg[]): GMsg[] {
  const seen = new Set<string>();
  const out: GMsg[] = [];
  for (const item of list) {
    if (!item || !item.id) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export default function GroupChatClient({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [modeBusy, setModeBusy] = useState(false);
  const [messages, setMessages] = useState<GMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [aiTyping, setAiTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showProfileDrawer, setShowProfileDrawer] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [hasKey, setHasKey] = useState(true);
  const [memSuggestions, setMemSuggestions] = useState<
    Array<MemorySuggestion | string>
  >([]);
  const [chatMood, setChatMood] = useState<Mood>("neutral");
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [quotedMessage, setQuotedMessage] = useState<GMsg | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [questState, setQuestState] = useState<ActiveQuestState | null>(null);
  const [muted, setMuted] = useState(false);
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());

  const handleSavedWord = useCallback((w: string) => {
    setSavedWords((prev) => new Set(prev).add(w));
  }, []);

  useEffect(() => {
    fetch("/api/flashcards?wordsOnly=true")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.words)) {
          setSavedWords(new Set(d.words.map((w: { word: string }) => w.word)));
        }
      })
      .catch(() => { });
  }, []);
  const endRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const didInitialScroll = useRef(false);
  const loadingOlderRef = useRef(false);
  const atBottomRef = useRef(true);
  const scrollThrottleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Proactivity bookkeeping (1:1 persona chats only).
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const followupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastOpenerAt = useRef(0);
  const consecutiveAi = useRef(0);
  const busyRef = useRef(false);
  const messagesRef = useRef<GMsg[]>([]);
  const pollingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const summaryUpToIdRef = useRef<string | null>(null);
  const currentSummaryRef = useRef<string | null>(null);
  const summarizingRef = useRef(false);

  function scrollToBottom(behavior: ScrollBehavior = "smooth") {
    endRef.current?.scrollIntoView({ behavior });
    setAtBottom(true);
    atBottomRef.current = true;
    setUnreadCount(0);
  }

  const cacheKey = cacheKeys.conv(groupId);

  // Load quest state for this conversation (if a quest was started)
  useEffect(() => {
    const state = loadQuestForConv(groupId);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state) setQuestState(state);
  }, [groupId]);

  // Per-chat mute is a browser preference; it only gates Kai speaking first.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMuted(isKaiChatMuted(groupId));
  }, [groupId]);

  // Real-time WebSocket subscription via Pusher
  useEffect(() => {
    if (!group || group.kind === "persona") return;

    const pusher = getPusherClient();
    if (!pusher) return;

    const channelName = `private-group-${groupId}`;
    const channel = pusher.subscribe(channelName);

    channel.bind("new-messages", (data: { messages?: GMsg[] }) => {
      if (!Array.isArray(data?.messages) || data.messages.length === 0) return;
      // While a send is in-flight the HTTP response handler will atomically
      // swap the optimistic row for the persisted messages. Skip the Pusher
      // echo to avoid a race that removes then re-adds the same message.
      if (busyRef.current) return;
      const myUserId = group.members?.find((m) => m.isMe)?.userId;

      const formatted = data.messages.map((msg) => ({
        ...msg,
        isMe: msg.senderUserId ? msg.senderUserId === myUserId : msg.isMe,
      }));

      setMessages((m) => {
        const seen = new Set(m.map((x) => x.id));
        const toAdd = formatted.filter((x) => !seen.has(x.id));
        if (toAdd.length === 0) return m;
        if (!atBottomRef.current) {
          setUnreadCount((c) => c + toAdd.length);
        }
        return dedupeMessages([...m, ...toAdd]);
      });
    });

    return () => {
      channel.unbind_all();
      pusher.unsubscribe(channelName);
    };
  }, [groupId, group]);

  // Poll for new messages (fallback if Pusher is not configured, or periodic safety sync)
  const pollForNewMessages = useCallback(() => {
    if (pollingTimer.current) clearTimeout(pollingTimer.current);

    // Only poll for non-persona chats or group chats (where other users might message)
    if (!group || group.kind === "persona") return;

    const pollDelay = getPusherClient() ? 30000 : 3000;

    const poll = async () => {
      try {
        if (busyRef.current) return;
        const lastMsg = messagesRef.current[messagesRef.current.length - 1];
        if (!lastMsg || lastMsg.id.startsWith("tmp-")) return;

        const res = await fetch(
          `/api/groups/${groupId}?after=${encodeURIComponent(lastMsg.id)}`
        );
        if (!res.ok) return;

        const d = await res.json();
        const newMsgs: GMsg[] = d.messages ?? [];

        if (newMsgs.length > 0) {
          setMessages((m) => {
            const seen = new Set(m.map((x) => x.id));
            const toAdd = newMsgs.filter((x) => !seen.has(x.id));
            if (toAdd.length === 0) return m;
            if (!atBottomRef.current) {
              setUnreadCount((c) => c + toAdd.length);
            }
            return dedupeMessages([...m, ...toAdd]);
          });
        }
      } catch {
        // Polling is best-effort, ignore errors
      } finally {
        pollingTimer.current = setTimeout(poll, pollDelay);
      }
    };

    pollingTimer.current = setTimeout(poll, pollDelay);
  }, [groupId, group]);


  const load = useCallback(() => {
    fetch(`/api/groups/${groupId}`)
      .then(async (r) => {
        if (r.status === 403 || r.status === 404) {
          setNotFound(true);
          return null;
        }
        return r.json();
      })
      .then((d) => {
        if (!d) return;
        setGroup(d.group);
        if (d.group?.summaryUpToId) summaryUpToIdRef.current = d.group.summaryUpToId;
        if (d.group?.summary) currentSummaryRef.current = d.group.summary;
        if (isMood(d.group?.mood)) setChatMood(d.group.mood);
        const msgs: GMsg[] = dedupeMessages(d.messages ?? []);
        setMessages(msgs);
        setHasMore(Boolean(d.hasMore));
        writeCache(cacheKey, { group: d.group, messages: msgs.slice(-50) });
      })
      .catch(() => { });
  }, [groupId, cacheKey]);

  // Fetch the next older page (cursor = oldest loaded message) and prepend it,
  // preserving the user's scroll position so the view doesn't jump.
  const loadOlder = useCallback(() => {
    if (loadingOlderRef.current || !hasMore) return;
    const oldest = messagesRef.current.find((m) => !m.id.startsWith("tmp-"));
    if (!oldest) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    const el = scrollRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    fetch(`/api/groups/${groupId}?before=${encodeURIComponent(oldest.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const older: GMsg[] = d.messages ?? [];
        setHasMore(Boolean(d.hasMore));
        if (older.length === 0) return;
        setMessages((cur) => {
          return dedupeMessages([...older, ...cur]);
        });
        // After the prepend paints, restore scroll so content stays put.
        requestAnimationFrame(() => {
          if (el) el.scrollTop = el.scrollHeight - prevHeight;
        });
      })
      .catch(() => { })
      .finally(() => {
        loadingOlderRef.current = false;
        setLoadingOlder(false);
      });
  }, [groupId, hasMore]);

  useEffect(() => {
    // Paint the cached conversation instantly, then refresh from the server.
    const cached = readCache<{ group: GroupInfo; messages: GMsg[] }>(cacheKey);
    if (cached) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (cached.group) setGroup(cached.group);
      if (Array.isArray(cached.messages)) setMessages(cached.messages);
    }
    load();
    setHasKey(hasAnyKey());
  }, [load, cacheKey]);

  useEffect(() => {
    // Don't yank to the bottom while we're prepending older history.
    if (loadingOlderRef.current) return;
    if (!didInitialScroll.current) {
      // First paint: jump straight to the latest message (no travel animation).
      endRef.current?.scrollIntoView();
      if (messages.length > 0) {
        didInitialScroll.current = true;
        atBottomRef.current = true;
        setTimeout(() => setAtBottom(true), 0);
      }
    } else if (atBottomRef.current) {
      // Only auto-scroll if we're already at the bottom
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  // Keep the local cache fresh as messages change (skips optimistic temp rows).
  useEffect(() => {
    if (!group) return;
    const persistable = messages.filter((m) => !m.id.startsWith("tmp-"));
    writeCache(cacheKey, { group, messages: persistable.slice(-50) });
    messagesRef.current = messages;
    // Viewing the conversation marks everything in it as seen.
    const last = persistable[persistable.length - 1];
    markConversationSeen(groupId, last?.createdAt);
  }, [messages, group, cacheKey, groupId]);

  // Start polling when group loads
  useEffect(() => {
    if (group && group.kind !== "persona") {
      pollForNewMessages();
    }
    return () => {
      if (pollingTimer.current) clearTimeout(pollingTimer.current);
    };
  }, [group, pollForNewMessages]);

  // ── In-chat proactivity: persona messages first while you're online ──
  // Only for 1:1 persona conversations (BYOK, client-generated).
  const canBeProactive = () =>
    group?.kind === "persona" &&
    !!group.persona?.personality &&
    !muted &&
    getProactiveChat() &&
    hasAnyKey() &&
    canBeProactiveForMood(chatMood);

  function clearProactiveTimers() {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (followupTimer.current) clearTimeout(followupTimer.current);
    idleTimer.current = null;
    followupTimer.current = null;
  }

  const fireProactive = useCallback(
    async (kind: "opener" | "followup") => {
      if (busyRef.current || !canBeProactive()) return;
      if (document.hidden) return;
      if (consecutiveAi.current >= PROACTIVE.maxConsecutive) return;
      const persona = group!.persona!;
      busyRef.current = true;
      try {
        const ctx = await buildCtx(persona.id);
        // Only send last 20 messages for context
        const history = messagesRef.current.slice(-20).map((m) => ({
          role: (m.senderKind === "persona" ? "model" : "user") as
            | "user"
            | "model",
          content: m.content,
        }));
        const kai = await proactiveKaiMessage(ctx, { kind }, history);
        if (!kai.reply) return;
        const res = await fetch(`/api/groups/${groupId}/proactive`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reply: kai.reply,
            english: kai.english,
            tokens: kai.tokens,
            correction: kai.correction,
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (res.ok && d.message) {
          stickToBottomProactive();
          const next = [...messagesRef.current, d.message];
          setMessages(next);
          void maybeSummarizeOlderMessages(next);
          consecutiveAi.current += 1;
          maybeScheduleFollowup();
        }
      } catch {
        // proactivity is best-effort; never surface errors
      } finally {
        busyRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group, groupId]
  );

  function stickToBottomProactive() {
    if (!atBottomRef.current) return;
    requestAnimationFrame(() =>
      endRef.current?.scrollIntoView({ behavior: "smooth" })
    );
  }

  function maybeScheduleFollowup() {
    if (!canBeProactive()) return;
    if (consecutiveAi.current >= PROACTIVE.maxConsecutive) return;
    if (Math.random() > PROACTIVE.followupChance) return;
    const delay =
      PROACTIVE.followupDelayMin +
      Math.random() * (PROACTIVE.followupDelayMax - PROACTIVE.followupDelayMin);
    if (followupTimer.current) clearTimeout(followupTimer.current);
    followupTimer.current = setTimeout(() => void fireProactive("followup"), delay);
  }

  const scheduleIdleOpener = useCallback(() => {
    if (!canBeProactive()) return;
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      if (Date.now() - lastOpenerAt.current < PROACTIVE.openerCooldown) return;
      if (Math.random() > PROACTIVE.openerChance) return;
      lastOpenerAt.current = Date.now();
      consecutiveAi.current = 0;
      void fireProactive("opener");
    }, PROACTIVE.idleBeforeOpener);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fireProactive, group]);

  // Arm the idle opener once the conversation (with a persona) is loaded.
  useEffect(() => {
    if (group?.kind === "persona") scheduleIdleOpener();
    return () => {
      clearProactiveTimers();
      if (pollingTimer.current) clearTimeout(pollingTimer.current);
    };
  }, [group?.id, group?.kind, scheduleIdleOpener]);

  const len = charLength(input);
  const over = len > MAX_MESSAGE_CHARS;

  // Background rolling summarization for messages outside the sliding context window.
  const maybeSummarizeOlderMessages = useCallback(
    async (currentMessages: GMsg[]) => {
      if (summarizingRef.current || !hasAnyKey() || group?.kind !== "persona") return;

      const persistable = currentMessages.filter((m) => !m.id.startsWith("tmp-"));
      const SLIDING_WINDOW = 20;
      if (persistable.length <= SLIDING_WINDOW) return;

      const olderMessages = persistable.slice(0, persistable.length - SLIDING_WINDOW);
      if (olderMessages.length === 0) return;

      const cutoffMsg = olderMessages[olderMessages.length - 1];
      if (summaryUpToIdRef.current === cutoffMsg.id) return;

      const lastSummarizedIdx = summaryUpToIdRef.current
        ? olderMessages.findIndex((m) => m.id === summaryUpToIdRef.current)
        : -1;

      const unsummarizedCount =
        lastSummarizedIdx >= 0
          ? olderMessages.length - (lastSummarizedIdx + 1)
          : olderMessages.length;

      // Only summarize if at least 6 older turns have accumulated
      if (unsummarizedCount < 6) return;

      const turnsToSummarize = (
        lastSummarizedIdx >= 0
          ? olderMessages.slice(lastSummarizedIdx + 1)
          : olderMessages
      ).map((m) => ({
        role: (m.senderKind === "persona" ? "kai" : "user") as "kai" | "user",
        content: m.content,
      }));

      summarizingRef.current = true;
      try {
        const updatedSummary = await summarizeConversation(
          turnsToSummarize,
          currentSummaryRef.current
        );
        if (updatedSummary) {
          currentSummaryRef.current = updatedSummary;
          summaryUpToIdRef.current = cutoffMsg.id;
          await fetch(`/api/groups/${groupId}/summary`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              summary: updatedSummary,
              summaryUpToId: cutoffMsg.id,
            }),
          });
        }
      } catch {
        // Summarization is best-effort background maintenance
      } finally {
        summarizingRef.current = false;
      }
    },
    [groupId, group?.kind]
  );

  // Build a PromptContext for client-side persona generation, pulling the
  // persona's own memory from the server and recalling relevant past items.
  async function buildCtx(personaId: string, queryText?: string): Promise<PromptContext> {
    const contextPromise = fetch(
      `/api/chat/context?personaId=${encodeURIComponent(personaId)}&chatId=${encodeURIComponent(groupId)}`
    );

    const recallPromise = (async () => {
      if (!queryText?.trim()) return [];
      try {
        const key = keysForRequest()[0];
        const queryEmbedding = key ? await embedText(queryText, key) : null;
        const res = await fetch("/api/chat/recall", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: queryText,
            personaId,
            chatId: groupId,
            ...(queryEmbedding ? { queryEmbedding } : {}),
          }),
          signal: AbortSignal.timeout(1500),
        });
        if (!res.ok) return [];
        const d = (await res.json()) as { items?: PromptContext["recalled"] };
        return Array.isArray(d?.items) ? d.items : [];
      } catch {
        return [];
      }
    })();

    try {
      const [res, recalled] = await Promise.all([contextPromise, recallPromise]);
      if (res.ok) {
        const data = (await res.json()) as PromptContext & { mood?: string };
        if (isMood(data.mood)) setChatMood(data.mood);
        if (data.summary) currentSummaryRef.current = data.summary;
        if (data.summaryUpToId) summaryUpToIdRef.current = data.summaryUpToId;
        return { ...data, mood: data.mood ?? chatMood, recalled };
      }
    } catch { }
    return {
      level: "N5",
      reinforce: [],
      newWordBudget: 2,
      knownCount: 0,
      memories: [],
      recentTurns: [],
      mood: chatMood,
      summary: currentSummaryRef.current,
      summaryUpToId: summaryUpToIdRef.current,
    };
  }

  function mentionsPersona(message: string, personaName: string): boolean {
    if (!personaName) return false;
    const name = personaName.toLowerCase();
    const compact = name.replace(/\s+/g, "");
    const tokens = message.toLowerCase().match(/@([\p{L}\p{N}_]+)/gu);
    if (!tokens) return false;
    return tokens.some((t) => {
      const h = t.slice(1);
      return h === name || h === compact || (name.startsWith(h) && h.length >= 2);
    });
  }

  const isMentionAllowed = group?.kind === "group" || group?.kind === "dm";
  const mentionCandidates = useMemo(() => {
    if (!group || !isMentionAllowed) return [];
    const list: { id: string; name: string; isAi: boolean }[] = [];
    if (group.persona) {
      list.push({
        id: `ai-${group.persona.id}`,
        name: group.persona.name,
        isAi: true,
      });
    }
    for (const m of group.members ?? []) {
      if (m.isMe) continue;
      const name = m.nickname || m.name;
      if (name && !list.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
        list.push({
          id: m.id || m.userId || name,
          name,
          isAi: m.kind === "persona",
        });
      }
    }
    return list;
  }, [group, isMentionAllowed]);

  const mentionMatch = isMentionAllowed ? input.match(/@([^\s@]*)$/) : null;
  const isMentioning = Boolean(mentionMatch);
  const mentionQuery = mentionMatch ? mentionMatch[1].toLowerCase() : "";

  type MentionCandidate = { id: string; name: string; isAi: boolean };

  const [activeMentionIndex, setActiveMentionIndex] = useState(0);

  const filteredMentions = useMemo(() => {
    if (!isMentioning) return [];
    return mentionCandidates.filter((c: MentionCandidate) =>
      c.name.toLowerCase().startsWith(mentionQuery)
    );
  }, [isMentioning, mentionCandidates, mentionQuery]);

  // Keep selection within bounds when filteredMentions changes
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveMentionIndex(0);
  }, [filteredMentions.length, mentionQuery]);

  const insertMention = useCallback((name: string) => {
    setInput((prev) => prev.replace(/@([^\s@]*)$/, `@${name} `));
    inputRef.current?.focus();
  }, []);

  async function send() {
    const content = input.trim();
    if (!content || over || sending) return;
    setSending(true);
    setError(null);
    setInput("");
    const quotedMsg = quotedMessage;
    setQuotedMessage(null); // Clear quote after sending
    // The user spoke — cancel any pending proactive timers and reset counters.
    clearProactiveTimers();
    consecutiveAi.current = 0;
    busyRef.current = true;

    // Check grammar for Japanese messages (client-side, BYOK) in the background
    // only if the AI isn't going to reply (since Kai's reply already contains grammar correction).
    let userCorrection: unknown = null;
    let grammarPromise: Promise<unknown> | null = null;

    // When the AI should reply: 1:1 persona chats always; group chats only when
    // the persona is @mentioned. Generation is client-side (BYOK).
    const persona = group?.persona;
    const wantsAi =
      !!persona?.personality &&
      group?.clientGenerated &&
      (group.kind === "persona" || mentionsPersona(content, persona.name));

    if (!wantsAi && hasJapanese(content) && hasAnyKey()) {
      grammarPromise = checkJapaneseGrammar(content)
        .then((correction) => {
          if (correction.status !== "none" && correction.status !== "correct") {
            return correction;
          }
          return null;
        })
        .catch((err) => {
          console.warn("Grammar check failed:", err);
          return null;
        });
    }

    if (wantsAi) {
      if (!hasAnyKey()) {
        setHasKey(false);
        setError("Add your Gemini API key in Settings to chat with this persona.");
        setInput(content);
        setSending(false);
        return;
      }
      const optimistic: GMsg = {
        id: `tmp-${Date.now()}`,
        senderName: "You",
        senderKind: "user",
        content,
        userCorrection: null,
        isMe: true,
        createdAt: new Date().toISOString(),
      };
      setMessages((m) => dedupeMessages([...m, optimistic]));

      try {
        setAiTyping(true);
        const ctx = await buildCtx(persona!.id, content);
        // Only send last 20 messages for context (not the entire conversation)
        const isMultiParty = group?.kind === "group" || group?.kind === "dm";
        const history = messages.slice(-20).map((m) => ({
          role: (m.senderKind === "persona" ? "model" : "user") as
            | "user"
            | "model",
          content:
            isMultiParty && m.senderKind !== "persona"
              ? `${m.senderName}: ${m.content}`
              : m.content,
        }));
        // Build persona personality, injecting quest system prompt if active
        const basePersonality = persona!.personality!;
        const questSuffix =
          questState && !questState.completed
            ? buildQuestSystemPromptSuffix(questState.quest)
            : "";
        const kai = await chatWithPersona(
          content,
          ctx,
          basePersonality + questSuffix,
          history
        );
        // Extract and strip [OBJECTIVE_COMPLETED:id] tags from reply
        const { cleanReply, completedIds } = extractQuestCompletions(kai.reply);
        if (completedIds.length > 0 && questState) {
          const allCompleted = [
            ...questState.completedObjectiveIds,
            ...completedIds.filter((id) => !questState.completedObjectiveIds.includes(id)),
          ];
          const isNowDone = allCompleted.length >= questState.quest.objectives.length;
          const next: ActiveQuestState = {
            ...questState,
            completedObjectiveIds: allCompleted,
            completed: isNowDone,
          };
          updateQuestState(groupId, next);
          setQuestState(next);
        }
        // If quest cleaned the reply, store the cleaned version for display
        const displayReply = completedIds.length > 0 ? cleanReply : kai.reply;

        const res = await fetch(`/api/groups/${groupId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content,
            quotedMessageId: quotedMsg?.id,
            userCorrection: userCorrection ? JSON.stringify(userCorrection) : undefined,
            aiReply: {
              reply: displayReply,
              english: kai.english,
              tokens: kai.tokens,
              correction: kai.correction,
              mood: kai.mood,
            },
          }),
        });
        const d = await res.json();
        if (!res.ok) {
          setError(d.error ?? "Couldn't send.");
        } else {
          setMessages((m) => {
            // Replace the optimistic row in-place so there's no removal flash.
            const incoming: GMsg[] = d.messages ?? [];
            const withoutOptimistic = m.filter((x) => x.id !== optimistic.id);
            // Insert the persisted messages at the same position the optimistic
            // row occupied (last position is the common case).
            const next = dedupeMessages([...withoutOptimistic, ...incoming]);
            void maybeSummarizeOlderMessages(next);
            return next;
          });
          // Surface durable facts the AI noticed. Kai's own self_story items
          // are saved silently per-chat; user facts follow getAutoMemory().
          const sugg = kai.memorySuggestions ?? [];
          if (sugg.length > 0) {
            const selfStories = sugg.filter(
              (s) => typeof s !== "string" && s.category === "self_story"
            );
            const userFacts = sugg.filter(
              (s) => typeof s === "string" || s.category !== "self_story"
            );

            const byokKey = keysForRequest()[0];
            const indexSaved = (
              sourceType: "memory" | "self_story",
              sourceId: string,
              text: string,
              chatScopeId: string | null,
              personaScopeId: string | null
            ) => {
              if (!byokKey || !sourceId || !text) return;
              void embedText(text, byokKey).then((vec) => {
                if (!vec) return;
                return fetch("/api/chat/recall/index", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    sourceType,
                    sourceId,
                    content: text,
                    embedding: vec,
                    chatId: chatScopeId,
                    personaId: personaScopeId,
                  }),
                });
              }).catch(() => {});
            };

            for (const s of selfStories) {
              if (typeof s === "string") continue;
              void fetch("/api/memory", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  content: s.content,
                  chatId: groupId,
                  category: "self_story",
                  importance: s.importance,
                }),
              })
                .then((r) => (r.ok ? r.json() : null))
                .then((resData) => {
                  if (resData?.memory?.id) {
                    indexSaved("self_story", resData.memory.id, s.content, groupId, null);
                  }
                })
                .catch(() => {});
            }

            if (userFacts.length > 0) {
              if (getAutoMemory()) {
                const scope =
                  group?.kind === "group" || group?.kind === "dm"
                    ? { chatId: groupId }
                    : { personaId: persona!.id };
                for (const s of userFacts) {
                  const payload =
                    typeof s === "string"
                      ? { content: s, ...scope, category: "fact" }
                      : {
                          content: s.content,
                          ...scope,
                          category: s.category,
                          importance: s.importance,
                        };
                  await fetch("/api/memory", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload),
                  })
                    .then((r) => (r.ok ? r.json() : null))
                    .then((resData) => {
                      if (resData?.memory?.id) {
                        indexSaved(
                          "memory",
                          resData.memory.id,
                          payload.content,
                          "chatId" in scope ? (scope.chatId ?? null) : null,
                          "personaId" in scope ? (scope.personaId ?? null) : null
                        );
                      }
                    })
                    .catch(() => {});
                }
              }
              setMemSuggestions(userFacts);
            }
          }
          if (typeof d.mood === "string" && isMood(d.mood)) setChatMood(d.mood);
          // Kai answered once; maybe a spontaneous follow-up, then re-arm idle.
          consecutiveAi.current = 1;
          maybeScheduleFollowup();
        }
      } catch (e) {
        setMessages((m) => m.filter((x) => x.id !== optimistic.id));
        setInput(content);
        const msg = e instanceof Error ? e.message : "Something went wrong.";
        if (msg === "NO_API_KEY") {
          setHasKey(false);
          setError("Add your Gemini API key in Settings to chat with this persona.");
        } else if (msg === "BAD_API_KEY")
          setError("That Gemini key was rejected. Check it in Settings.");
        else if (msg === "RATE_LIMIT")
          setError("Gemini's rate limit hit. Wait a moment, or switch models in Settings → AI Settings.");
        else setError(msg);
      } finally {
        setAiTyping(false);
        setSending(false);
        busyRef.current = false;
        scheduleIdleOpener();
      }
      return;
    }

    // Otherwise (plain human message — DM, or group without @mention) just save.
    const optimistic: GMsg = {
      id: `tmp-${Date.now()}`,
      senderName: "You",
      senderKind: "user",
      content,
      userCorrection: null,
      isMe: true,
      createdAt: new Date().toISOString(),
    };
    setMessages((m) => dedupeMessages([...m, optimistic]));

    try {
      if (grammarPromise) {
        userCorrection = await grammarPromise;
      }
      const res = await fetch(`/api/groups/${groupId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          quotedMessageId: quotedMsg?.id,
          userCorrection: userCorrection ? JSON.stringify(userCorrection) : undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? "Couldn't send.");
        setMessages((m) => m.filter((x) => x.id !== optimistic.id));
        setInput(content);
      } else {
        setMessages((m) =>
          dedupeMessages([
            ...m.filter((x) => x.id !== optimistic.id),
            ...(d.messages ?? []),
          ])
        );
      }
    } catch {
      setError("Something went wrong.");
      setMessages((m) => m.filter((x) => x.id !== optimistic.id));
      setInput(content);
    } finally {
      setSending(false);
      busyRef.current = false;
      scheduleIdleOpener();
    }
  }

  async function deleteGroup() {
    if (group?.isOwner) {
      // Owner: actually delete the conversation for everyone
      const res = await fetch(`/api/groups/${groupId}`, { method: "DELETE" });
      if (res.ok) {
        clearConversationCache(groupId);
        router.push("/chat");
      }
    } else {
      // Non-owner: just hide it from their list
      const res = await fetch(`/api/groups/${groupId}/hide`, { method: "POST" });
      if (res.ok) {
        dropFromConvosCache(groupId);
        router.push("/chat");
      }
    }
  }

  async function clearMessages() {
    const res = await fetch(`/api/groups/${groupId}/messages`, {
      method: "DELETE",
    });
    if (res.ok) {
      setMessages([]);
      // Keep the conversation, but persist the now-empty transcript and refresh
      // its preview in the list cache.
      if (group) writeCache(cacheKey, { group, messages: [] });
      dropFromConvosCache(groupId);
    }
  }

  if (notFound) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <p className="font-display text-lg font-bold">Conversation not available</p>
        <Link href="/chat" className="mt-3 text-sm font-bold text-indigo-ai">
          ← Back to chat
        </Link>
      </div>
    );
  }

  const personaCount = group?.members.filter((m) => m.kind === "persona").length ?? 0;

  // Group-owned attitude: the owner switches it for everyone; the server
  // revalidates and returns the composed prompt so the next reply uses it.
  async function changeMode(nextModeId: string | null) {
    setModeBusy(true);
    try {
      const res = await fetch(`/api/groups/${groupId}/mode`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modeId: nextModeId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        activeMode?: GroupInfo["activeMode"];
        personality?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Couldn't change Kai's attitude.");
        return;
      }
      setGroup((g) =>
        g
          ? {
            ...g,
            activeMode: data.activeMode ?? null,
            persona:
              g.persona && data.personality
                ? { ...g.persona, personality: data.personality }
                : g.persona,
          }
          : g
      );
    } finally {
      setModeBusy(false);
    }
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setKaiChatMuted(groupId, next);
    // Arming/disarming the idle opener takes effect immediately.
    if (next) clearProactiveTimers();
    else scheduleIdleOpener();
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* header */}
      <div className="flex items-center gap-2 border-b-2 border-border px-3 py-2.5 sm:gap-3 sm:px-8 sm:py-3">
        <Link href="/chat" className="p-1 text-muted hover:text-indigo-ai shrink-0">
          ←
        </Link>
        <div
          onClick={() => group?.persona && setShowProfileDrawer(true)}
          className={`flex min-w-0 flex-1 items-center gap-2 sm:gap-3 ${group?.persona
            ? "cursor-pointer rounded-xl p-1 -ml-1 transition-all hover:bg-indigo-ai/10 active:scale-[0.99]"
            : ""
            }`}
          title={
            group?.persona
              ? `View ${group.persona.name}'s profile & memories`
              : undefined
          }
        >
          <div className="relative shrink-0">
            {group?.persona ? (
              <Avatar name={group.persona.name} emoji={group.persona.avatar} size={36} />
            ) : group?.kind === "group" ? (
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-ai/10 text-lg">
                👥
              </span>
            ) : (
              <Avatar name={group?.name} size={36} />
            )}
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate font-display text-sm font-extrabold">
              {group?.name ?? "…"}
              {group?.kind === "persona" && (
                <span
                  className="ml-2 inline-flex items-center gap-1 text-xs font-bold text-muted"
                  title={`Mood: ${MOOD_LABEL[chatMood]} — how ${group.name} feels about this conversation`}
                >
                  {MOOD_EMOJI[chatMood]}
                  {chatMood !== "neutral" && chatMood !== "cheerful" && (
                    <span className="hidden sm:inline">{MOOD_LABEL[chatMood]}</span>
                  )}
                </span>
              )}
            </p>
            {group?.persona ? (
              <p className="truncate text-[11px] text-muted">
                Tap for profile &amp; memory
              </p>
            ) : (
              <p className="truncate text-[11px] sm:text-xs text-muted">
                {group?.members
                  .filter((m) => m.status !== "pending")
                  .map((m) => m.name)
                  .filter(Boolean)
                  .join(", ")}
              </p>
            )}
          </div>
        </div>


        {group?.clientGenerated && (
          <div className="hidden sm:block">
            <ModelSwitcher />
          </div>
        )}
        {group?.isOwner && !group.clientGenerated && personaCount > 0 && (
          <button
            onClick={() => setShowKey(true)}
            className="shrink-0 rounded-full border-2 border-border px-3 py-1 text-xs font-bold text-muted hover:border-indigo-ai hover:text-indigo-ai"
          >
            {group.hasKey ? "API key ✓" : "Set API key"}
          </button>
        )}
        {group && (
          <ConvMenu
            isOwner={group.isOwner}
            personaId={group.persona?.id ?? null}
            chatKind={group.kind}
            chatId={groupId}
            personaKind={group.persona?.kind ?? null}
            kai={
              group.kind !== "group" && group.persona?.kind === "kai"
                ? {
                  modes: group.kaiModes ?? [],
                  activeMode: group.activeMode ?? null,
                  canEdit: group.isOwner,
                  canAdd: false,
                  canRemove: false,
                  busy: modeBusy,
                  onSelect: (modeId: string | null) => void changeMode(modeId),
                  onAdd: () => { },
                  onRemove: () => { },
                  onReload: () => void load(),
                }
                : null
            }
            mute={
              group.kind === "persona" && group.persona?.kind === "kai"
                ? { muted, onToggle: toggleMute }
                : null
            }
            onOpenSettings={
              group.kind === "group" ? () => setShowSettings(true) : undefined
            }
            showModelPicker={!!group.clientGenerated}
            onClear={clearMessages}
            onDelete={deleteGroup}
          />
        )}
      </div>

      {/* owner-needs-key hint (server-key group chats only) */}
      {group?.isOwner && !group.clientGenerated && !group.hasKey && personaCount > 0 && (
        <p className="bg-amber/10 px-5 py-2 text-xs font-semibold text-amber sm:px-8">
          Add your Gemini API key so the AI personas can reply.
        </p>
      )}

      {/* BYOK hint for solo persona chats */}
      {group?.clientGenerated && !hasKey && (
        <p className="bg-amber/10 px-5 py-2 text-xs font-semibold text-amber sm:px-8">
          Add your Gemini API key in{" "}
          <Link href="/settings" className="underline">
            Settings
          </Link>{" "}
          to chat with this persona.
        </p>
      )}

      {/* Quest objectives — one-line summary; expand for chips */}
      {questState && !questState.completed && (
        <QuestStrip state={questState} />
      )}

      {/* Quest completion overlay */}
      {questState?.completed && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-bg/90 backdrop-blur-sm">
          <div className="mx-4 max-w-sm rounded-3xl border-2 border-indigo-ai/30 bg-card p-8 text-center shadow-xl">
            <div className="text-5xl">🎉</div>
            <h2 className="mt-4 font-display text-2xl font-extrabold">Quest Complete!</h2>
            <p className="mt-2 text-sm text-muted">
              <span className="font-jp">{questState.quest.jpTitle}</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              You completed all {questState.quest.objectives.length} objectives.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <button
                onClick={() => {
                  clearQuestForConv(groupId);
                  setQuestState(null);
                }}
                className="rounded-full border-2 border-border px-5 py-2 text-sm font-bold text-muted transition-colors hover:border-indigo-ai hover:text-indigo-ai"
              >
                Keep chatting
              </button>
              <button
                onClick={() => {
                  clearQuestForConv(groupId);
                  router.push("/chat?compose=quest");
                }}
                className="btn-pop rounded-full bg-indigo-ai px-5 py-2 text-sm font-bold text-white"
              >
                Back to Quests
              </button>
            </div>
          </div>
        </div>
      )}

      {/* stream */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
            if (atBottomRef.current !== near) {
              atBottomRef.current = near;
              setAtBottom(near);
            }
            if (near && unreadCount > 0) setUnreadCount(0);

            if (el.scrollTop < 80) {
              if (!scrollThrottleTimer.current) {
                loadOlder();
                scrollThrottleTimer.current = setTimeout(() => {
                  scrollThrottleTimer.current = null;
                }, 200);
              }
            }
          }}
          className="h-full overflow-y-auto px-4 py-5 sm:px-8"
        >
          <div className="mx-auto flex max-w-2xl flex-col">
            {loadingOlder && (
              <p className="py-2 text-center text-xs text-muted">Loading earlier messages…</p>
            )}
            {messages.length === 0 && (
              <p className="py-10 text-center text-sm text-muted">
                Say hi to start the conversation.
              </p>
            )}
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const next = messages[i + 1];
              // Group consecutive messages from the same sender (Messenger-style).
              const sameAsPrev =
                !!prev && prev.senderKind === m.senderKind && prev.isMe === m.isMe;
              const sameAsNext =
                !!next && next.senderKind === m.senderKind && next.isMe === m.isMe;
              // Show a divider when a message starts a new day, or after a long
              // gap (>1h) from the previous one — separating chat sessions.
              const divider = sessionDivider(prev?.createdAt, m.createdAt);
              return (
                <div key={m.id}>
                  {divider && (
                    <div className="my-4 flex items-center gap-3">
                      <span className="h-px flex-1 bg-border" />
                      <span className="text-[11px] font-bold uppercase tracking-wide text-muted/70">
                        {divider}
                      </span>
                      <span className="h-px flex-1 bg-border" />
                    </div>
                  )}
                  <GroupBubble
                    msg={m}
                    startGroup={!sameAsPrev || !!divider}
                    endGroup={!sameAsNext}
                    onReply={() => setQuotedMessage(m)}
                    savedWords={savedWords}
                    onSavedWord={handleSavedWord}
                  />
                </div>
              );
            })}
            {aiTyping && (
              <div className="mt-2 flex items-end gap-2">
                {group?.persona && (
                  <Avatar name={group.persona.name} emoji={group.persona.avatar} size={28} />
                )}
                <div className="flex flex-col items-start gap-0.5">
                  {group?.persona && (
                    <span className="ml-1 text-[10px] font-bold text-indigo-ai/70">
                      {group.persona.name} is typing…
                    </span>
                  )}
                  <div className="flex gap-1.5 rounded-3xl rounded-bl-md border-2 border-border bg-card px-4 py-3 shadow-sm">
                    <Dot d="0ms" />
                    <Dot d="160ms" />
                    <Dot d="320ms" />
                  </div>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        {/* Scroll-to-bottom FAB */}
        {!atBottom && (
          <button
            onClick={() => scrollToBottom()}
            className="absolute bottom-4 right-4 z-10 flex items-center gap-1.5 rounded-full bg-indigo-ai px-3 py-2 text-xs font-bold text-white shadow-lg transition-all hover:scale-105 hover:shadow-xl"
            aria-label="Scroll to latest"
          >
            {unreadCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-sakura px-1 text-[10px]">
                {unreadCount}
              </span>
            )}
            <span>↓ Latest</span>
          </button>
        )}
      </div>

      {/* composer */}
      <div className="border-t-2 border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8">
        <div className="mx-auto max-w-2xl">
          {error && (
            <p className="mb-2 text-center text-xs font-semibold text-sakura">
              {error}
            </p>
          )}
          {quotedMessage && (
            <div className="mb-2 flex items-start gap-2 overflow-hidden rounded-2xl border-2 border-l-4 border-indigo-ai/20 border-l-indigo-ai bg-indigo-ai/5 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-extrabold ${quotedMessage.senderKind === "persona" ? "text-indigo-ai" : "text-muted"
                  }`}>
                  ↩ {quotedMessage.senderName}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {quotedMessage.content}
                </p>
              </div>
              <button
                onClick={() => setQuotedMessage(null)}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted hover:bg-border hover:text-foreground"
              >
                ✕
              </button>
            </div>
          )}
          {memSuggestions.length > 0 && group?.persona && (
            <MemorySuggestions
              suggestions={memSuggestions}
              personaId={group.persona.id}
              chatId={group.kind === "group" ? groupId : null}
              auto={getAutoMemory()}
              onClear={() => setMemSuggestions([])}
            />
          )}
          {/* Autocomplete mention popover */}
          {isMentioning && filteredMentions.length > 0 && (
            <div className="mb-2 overflow-hidden rounded-2xl border-2 border-border bg-card shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-150">
              <div className="border-b border-border/40 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                Mention
              </div>
              <div className="max-h-40 overflow-y-auto p-1">
                {filteredMentions.map((item, idx) => {
                  const isSelected = idx === activeMentionIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertMention(item.name);
                      }}
                      onMouseEnter={() => setActiveMentionIndex(idx)}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${isSelected
                        ? "bg-indigo-ai text-white"
                        : "hover:bg-indigo-ai/10 hover:text-indigo-ai"
                        }`}
                    >
                      <span className="font-bold">@{item.name}</span>
                      <span
                        className={`text-[10px] ${isSelected ? "text-white/80" : "text-muted"
                          }`}
                      >
                        {item.isAi ? "AI Companion" : "Member"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-full border-2 border-border bg-card px-4 py-2 focus-within:border-indigo-ai/60 transition-colors">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (isMentioning && filteredMentions.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveMentionIndex((prev) =>
                      prev < filteredMentions.length - 1 ? prev + 1 : 0
                    );
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveMentionIndex((prev) =>
                      prev > 0 ? prev - 1 : filteredMentions.length - 1
                    );
                    return;
                  }
                  if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    const chosen = filteredMentions[activeMentionIndex];
                    if (chosen) {
                      insertMention(chosen.name);
                    }
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    // Cancel mention by appending a space
                    setInput((prev) => `${prev} `);
                    return;
                  }
                }
                if (e.key === "Enter") {
                  send();
                }
              }}
              placeholder={
                (group?.kind === "group" || group?.kind === "dm") && group.persona
                  ? `Message… (@${group.persona.name} to summon)`
                  : "Message…"
              }
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60"
            />
            {/* Character counter: hidden until 80% full */}
            {len > MAX_MESSAGE_CHARS * 0.8 && (
              <span
                className={`text-xs tabular-nums font-semibold transition-colors ${over ? "text-sakura font-bold" : len > MAX_MESSAGE_CHARS * 0.9 ? "text-amber" : "text-muted/60"
                  }`}
              >
                {MAX_MESSAGE_CHARS - len}
              </span>
            )}
            <button
              onClick={send}
              disabled={sending || over || !input.trim()}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-ai text-white shadow-sm transition-all hover:bg-indigo-deep disabled:opacity-40"
              aria-label="Send"
            >
              ↑
            </button>
          </div>
        </div>
      </div>

      {showSettings && group && group.kind === "group" && (
        <GroupSettings
          group={group}
          onClose={() => setShowSettings(false)}
          onReload={load}
          onLeft={() => router.push("/chat")}
        />
      )}

      {showKey && group && (
        <GroupKeyDialog
          groupId={groupId}
          hasKey={group.hasKey}
          onClose={() => setShowKey(false)}
          onSaved={() => {
            setShowKey(false);
            load();
          }}
        />
      )}

      {showProfileDrawer && group?.persona && (
        <PersonaProfileDrawer
          persona={group.persona}
          onClose={() => setShowProfileDrawer(false)}
        />
      )}
    </div>
  );
}


function Dot({ d }: { d: string }) {
  return (
    <span
      className="h-2 w-2 animate-bounce rounded-full bg-indigo-ai/50"
      style={{ animationDelay: d }}
    />
  );
}
