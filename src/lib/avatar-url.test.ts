import { describe, expect, it } from "vitest";
import { validateAvatarUrl } from "./avatar-url";

describe("validateAvatarUrl", () => {
  it("allows null, undefined, and empty string to clear avatar", () => {
    expect(validateAvatarUrl(null)).toEqual({ ok: true, value: null });
    expect(validateAvatarUrl(undefined)).toEqual({ ok: true, value: null });
    expect(validateAvatarUrl("   ")).toEqual({ ok: true, value: null });
  });

  it("accepts valid public https image URLs", () => {
    const res = validateAvatarUrl("https://images.example.com/u/kai.png?size=200");
    expect(res).toEqual({ ok: true, value: "https://images.example.com/u/kai.png?size=200" });
  });

  it("rejects non-https schemes including javascript, data, and http", () => {
    expect(validateAvatarUrl("javascript:alert(1)").ok).toBe(false);
    expect(validateAvatarUrl("data:image/svg+xml,<svg/>").ok).toBe(false);
    expect(validateAvatarUrl("http://example.com/a.png").ok).toBe(false);
  });

  it("rejects private, loopback, metadata, and credentialed URLs", () => {
    expect(validateAvatarUrl("https://localhost/a.png").ok).toBe(false);
    expect(validateAvatarUrl("https://127.0.0.1/a.png").ok).toBe(false);
    expect(validateAvatarUrl("https://169.254.169.254/latest").ok).toBe(false);
    expect(validateAvatarUrl("https://192.168.1.5/a.png").ok).toBe(false);
    expect(validateAvatarUrl("https://user:pass@example.com/a.png").ok).toBe(false);
  });

  it("rejects URLs longer than 500 characters", () => {
    const longUrl = `https://example.com/${"a".repeat(500)}.png`;
    expect(validateAvatarUrl(longUrl).ok).toBe(false);
  });
});
