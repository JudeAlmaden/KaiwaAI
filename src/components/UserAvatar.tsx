"use client";

import { useState } from "react";

export default function UserAvatar({
  name,
  email,
  avatarUrl,
  size = 36,
  shape = "circle",
  className = "",
}: {
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  size?: number;
  shape?: "circle" | "rounded";
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const label = (name?.trim() || email?.trim() || "?").slice(0, 1).toUpperCase();
  const radiusCls = shape === "rounded" ? "rounded-xl" : "rounded-full";
  const showImage = Boolean(avatarUrl && avatarUrl.startsWith("https://") && failedUrl !== avatarUrl);

  if (showImage && avatarUrl) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={avatarUrl}
        alt={name?.trim() || email?.trim() || "User avatar"}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(avatarUrl)}
        style={{ width: size, height: size }}
        className={`shrink-0 object-cover bg-indigo-ai/10 ring-1 ring-border ${radiusCls} ${className}`}
      />
    );
  }

  return (
    <span
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.38)) }}
      className={`flex shrink-0 items-center justify-center bg-gradient-to-br from-indigo-ai/25 to-indigo-ai/10 font-display font-extrabold uppercase text-indigo-ai ring-1 ring-indigo-ai/20 ${radiusCls} ${className}`}
      aria-label={name?.trim() || email?.trim() || "User"}
    >
      {label}
    </span>
  );
}
