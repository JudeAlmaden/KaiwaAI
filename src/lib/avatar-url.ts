const MAX_AVATAR_URL_LENGTH = 500;

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^\[::1\]$/i,
  /^\[fe80:/i,
  /^\[fc/i,
  /^\[fd/i,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /\.local$/i,
  /\.internal$/i,
];

export type AvatarUrlResult =
  | { ok: true; value: string | null }
  | { ok: false; error: string };

/**
 * Validate a user-supplied avatar image URL.
 * Allows empty/null (clears avatar) or public HTTPS URLs without credentials
 * or private/loopback hosts.
 */
export function validateAvatarUrl(raw: unknown): AvatarUrlResult {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "Avatar URL must be a string." };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (trimmed.length > MAX_AVATAR_URL_LENGTH) {
    return { ok: false, error: `Avatar URL must be ${MAX_AVATAR_URL_LENGTH} characters or less.` };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Enter a valid image URL (starting with https://)." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Only HTTPS image links are allowed." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Image URL cannot contain credentials." };
  }
  if (!parsed.hostname || PRIVATE_HOST_PATTERNS.some((re) => re.test(parsed.hostname))) {
    return { ok: false, error: "Private or local network image URLs are not allowed." };
  }

  return { ok: true, value: parsed.toString() };
}
