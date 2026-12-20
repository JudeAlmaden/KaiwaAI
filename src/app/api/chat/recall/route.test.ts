import { describe, it, expect, beforeEach, vi } from "vitest";

const mockGetCurrentUser = vi.fn();
const mockMemoryFindMany = vi.fn();
const mockFlashcardFindMany = vi.fn();
const mockMessageFindMany = vi.fn();
const mockChatFindMany = vi.fn();
const mockSearchUserEmbeddings = vi.fn();

vi.mock("@/lib/auth-helpers", () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    memory: { findMany: (...args: unknown[]) => mockMemoryFindMany(...args) },
    userFlashcard: {
      findMany: (...args: unknown[]) => mockFlashcardFindMany(...args),
    },
    message: { findMany: (...args: unknown[]) => mockMessageFindMany(...args) },
    chat: { findMany: (...args: unknown[]) => mockChatFindMany(...args) },
  },
}));

vi.mock("@/lib/embeddings.server", () => ({
  searchUserEmbeddings: (...args: unknown[]) => mockSearchUserEmbeddings(...args),
}));

vi.mock("@/lib/gemini-server", () => ({
  decodeKeys: vi.fn(() => []),
}));

import { POST } from "./route";

describe("POST /api/chat/recall", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMemoryFindMany.mockResolvedValue([]);
    mockFlashcardFindMany.mockResolvedValue([]);
    mockMessageFindMany.mockResolvedValue([]);
    mockChatFindMany.mockResolvedValue([]);
    mockSearchUserEmbeddings.mockResolvedValue([]);
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetCurrentUser.mockResolvedValue(null);
    const res = await POST(
      new Request("http://localhost/api/chat/recall", {
        method: "POST",
        body: JSON.stringify({ message: "hello" }),
      })
    );
    expect(res.status).toBe(401);
  });

  it("falls back to keyword search and isolates per-chat self_story", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u1", geminiKeyEnc: null });
    mockMemoryFindMany.mockResolvedValue([
      {
        content: "Kai burned matcha tiramisu in chat A",
        category: "self_story",
        chatId: "chat-a",
        personaId: null,
      },
      {
        content: "Kai adopted a stray cat in chat B",
        category: "self_story",
        chatId: "chat-b",
        personaId: null,
      },
      {
        content: "User loves matcha",
        category: "preference",
        chatId: null,
        personaId: "kai",
      },
    ]);

    const res = await POST(
      new Request("http://localhost/api/chat/recall", {
        method: "POST",
        body: JSON.stringify({ message: "matcha", chatId: "chat-a" }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    const contents = json.items.map((i: { content: string }) => i.content);
    expect(contents).toContain("Kai burned matcha tiramisu in chat A");
    expect(contents).toContain("User loves matcha");
    expect(contents).not.toContain("Kai adopted a stray cat in chat B");
  });

  it("uses pgvector search when queryEmbedding is provided", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u1", geminiKeyEnc: null });
    mockSearchUserEmbeddings.mockResolvedValue([
      { sourceType: "memory", content: "User likes ramen", score: 0.91 },
    ]);

    const vec = Array(768).fill(0.1);
    const res = await POST(
      new Request("http://localhost/api/chat/recall", {
        method: "POST",
        body: JSON.stringify({ message: "noodles", queryEmbedding: vec }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.mode).toBe("vector");
    expect(json.items[0].content).toBe("User likes ramen");
  });
});
