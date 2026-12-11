"use client";

import { useState } from "react";
import { Check, Copy, MessengerLogo, ShareNetwork } from "@phosphor-icons/react";

export default function ShareDuelCard({
  code,
  title,
  message,
  footer,
}: {
  code: string;
  title: string;
  message: string;
  footer?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/duel/${code}`
      : `/duel/${code}`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(`${message}\n${shareUrl}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleNativeShare() {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "KaiwaAI Shared Vocab Duel",
          text: message,
          url: shareUrl,
        });
        return;
      } catch {
        // fallback to copy
      }
    }
    handleCopy();
  }

  const messengerHref = `fb-messenger://share/?link=${encodeURIComponent(shareUrl)}`;

  return (
    <div className="rounded-3xl border-2 border-indigo-ai/30 bg-card p-5 shadow-2xl space-y-4">
      <div>
        <h3 className="font-display text-lg font-bold text-foreground">{title}</h3>
        <p className="mt-1 text-xs text-muted">{message}</p>
      </div>

      <div className="rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono text-foreground truncate">
        {shareUrl}
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <a
          href={messengerHref}
          onClick={(e) => {
            // Desktop browsers don't handle fb-messenger://; copy link as helpful fallback
            if (typeof navigator !== "undefined" && !/Android|iPhone|iPad/i.test(navigator.userAgent)) {
              e.preventDefault();
              handleCopy();
            }
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#0084FF] px-3 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:brightness-105"
        >
          <MessengerLogo size={16} weight="fill" />
          {copied ? "Copied!" : "Messenger"}
        </a>

        <button
          type="button"
          onClick={handleNativeShare}
          className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-indigo-ai px-3 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:brightness-105 cursor-pointer"
        >
          <ShareNetwork size={16} weight="bold" />
          Share
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center justify-center gap-1.5 rounded-2xl border-2 border-border bg-card px-3 py-2.5 text-xs font-extrabold text-foreground transition hover:border-indigo-ai cursor-pointer"
        >
          {copied ? <Check size={16} weight="bold" className="text-emerald-500" /> : <Copy size={16} weight="bold" />}
          {copied ? "Copied!" : "Copy Link"}
        </button>
      </div>
      {footer && <div className="pt-1 border-t border-border">{footer}</div>}
    </div>
  );
}
