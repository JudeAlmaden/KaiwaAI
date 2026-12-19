# Proposal: Chat Recall (RAG for Kai chat)

Status: idea / not implemented
Date: 2026-12-19

## Problem

Kai only sees a fixed set of notes in a chat turn (`/api/chat/context`):

- 12 active memories, picked by `importance`, `lastUsedAt` and `updatedAt`.
- 5 due or learning words (`reinforce`).
- The rolling chat summary and the last 3 corrections in this chat.

Two limits come from that:

- As the history grows, important-but-old notes get pushed out by newer or higher-importance ones. A correction or topic from a month ago is not found unless it happens to be in the top 12.
- Semantic matches are missed. If the user talks about food, an old correction about `は` vs `が` or a saved word like `約束` could help, but the context picks by date, not by meaning.

RAG means **retrieval-augmented generation**: fetch a few relevant notes first, put them in the prompt, then let the model answer.

## Idea

One per-user retrieval layer called **"Recall what we learned together"**. Before Kai answers, fetch the top relevant items from the user's own learning history and inject them as one extra prompt block.

### What gets indexed

All sources are scoped to one user (`userId`):

| Source | Content to embed | Why it helps |
| --- | --- | --- |
| `correction` | The user's wrong sentence and the short explanation | Kai can revisit a repeated mistake naturally |
| `flashcard` | Dictionary form, reading, meaning, notes | Kai reuses saved words in the right topic |
| `memory` | Existing persona memories | More precise than "top 12 by date" |
| `summary` | Closed-chat summaries | Old topics and shared jokes can come back |

### Storage

Supabase Postgres is already the database, so `pgvector` can be enabled.

```prisma
model UserEmbedding {
  id         String   @id @default(cuid())
  userId     String
  sourceType String   // correction | flashcard | memory | summary
  sourceId   String
  content    String   // text that was embedded
  embedding  Unsupported("vector(768)")?
  personaId  String?
  chatId     String?
  updatedAt  DateTime @updatedAt

  @@unique([userId, sourceType, sourceId])
  @@index([userId])
}
```

- HNSW index on `embedding` filtered by `userId`.
- Every query filters on `userId`. No cross-user reads.
- Delete rows when the source is deleted (cascade or a cleanup step).

### Flow

```
User sends a message (+ last 2 turns)
  -> POST /api/chat/recall { message, personaId, chatId }
  -> embed the message text (Gemini embedding model, 768 dims)
  -> vector search, top 6, boosted slightly for the current persona/chat
  -> return [{ sourceType, content, score }]
  -> prompt gets one block: "WHAT YOU REMEMBER THAT FITS THIS MOMENT"
  -> touch lastUsedAt / lastRecalledAt so repeats rank lower next time
```

### Prompt block (sketch)

```text
======================== WHAT YOU REMEMBER THAT FITS THIS MOMENT ========================
Relevant notes from past sessions. Use them naturally only when they fit the reply:
- [correction] 3 weeks ago the user mixed up は and が: explanation...
- [flashcard] Saved word: 約束 (やくそく) — promise. Status: learning, 2 lapses.
- [memory] The user is planning a trip to Kyoto in spring.
```

The existing "WHAT YOU KNOW ABOUT THE USER" block stays as the baseline. Recall adds focused items, not a replacement.

## Fallback when embeddings are not available

BYOK keys live in the browser, and the server key is optional. Not every user will have an embedding path. In that case:

1. Try embeddings with the browser key (same path as chat) or the stored server key.
2. If no key or the call fails, use a keyword search over the same tables (`ILIKE` / Postgres full-text over content and meanings).
3. If that also finds nothing, keep today's behaviour: the current 12-memory query.

The feature must never block a chat reply. Recall is best-effort and times out quietly (for example 1.5 s).

## Phases

**Phase 1 — keyword recall (no embeddings, no new keys)**
- Postgres full-text search over corrections, flashcards, memories and summaries.
- `POST /api/chat/recall` returns top 5 keyword matches.
- Add the prompt block in `src/lib/gemini/chat.ts` and the fetch in the chat send path.
- Tests: user scoping, ranking, empty result, fallback to the current memory list.

**Phase 2 — embeddings**
- `pgvector` migration + `UserEmbedding` table.
- Embedding client for browser BYOK key and server key.
- Backfill script for existing corrections, flashcards and memories.
- Tests: ranking with persona/chat boost, stale-item cleanup on delete.

**Phase 3 — polish**
- Show a small "Used N memories" chip in the message or debug view.
- Settings toggle to disable recall.
- Ranking tweaks from real usage.

## Risks and guardrails

- **Privacy:** all rows and queries are scoped by `userId`; no shared index across users.
- **Context size:** cap at 6 short items (about 300 tokens). Longer text is truncated.
- **Wrong memory:** items are labelled with their source so the model treats them as notes, not orders.
- **Latency:** run recall in parallel with context loading; a slow recall never delays the reply.
- **Cost:** one embedding call per user message (Phase 2). Keyword-only Phase 1 has no extra API cost.

## Out of scope

- Sharing recall across users or groups.
- Indexing whole JMdict (the dictionary is already searched by lookup).
- Replacing the chat summary generation.

## Open questions

- Should group chat use recall too (per participant), or only 1:1 persona chats?
- Should `recall` honour the "Auto-save memories" setting, or have its own switch?
- Which embedding model to default to, given Gemini model names change often?
