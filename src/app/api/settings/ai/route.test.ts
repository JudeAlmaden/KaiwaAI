import { describe, it, expect, beforeEach, vi } from "vitest";

const mockGetCurrentUser = vi.fn();
const mockFindUnique = vi.fn();
const mockUpdate = vi.fn();

vi.mock("@/lib/auth-helpers", () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
    },
  },
}));

import { GET, PATCH } from "./route";

describe("/api/settings/ai", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetCurrentUser.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("GET returns parsed aiSettings", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u1" });
    mockFindUnique.mockResolvedValue({
      aiSettings: JSON.stringify({ defaultModel: "gemini-3-flash", autoFallback: false }),
    });
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.settings).toEqual({
      defaultModel: "gemini-3-flash",
      autoFallback: false,
    });
  });

  it("PATCH sanitizes and persists aiSettings", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u1" });
    mockUpdate.mockResolvedValue({});

    const req = new Request("http://localhost/api/settings/ai", {
      method: "PATCH",
      body: JSON.stringify({
        defaultModel: "gemini-3.1-flash-lite",
        overrides: { chat: "gemini-4-hydrogen", empty: "" },
        maxOutputTokens: 2048,
        autoFallback: true,
        autoMemory: false,
        autoSaveWords: true,
      }),
    });

    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.settings).toEqual({
      defaultModel: "gemini-3.1-flash-lite",
      overrides: { chat: "gemini-4-hydrogen" },
      maxOutputTokens: 2048,
      autoFallback: true,
      autoMemory: false,
      autoSaveWords: true,
    });
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { aiSettings: JSON.stringify(json.settings) },
    });
  });
});
