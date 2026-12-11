"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Fire,
  GearSix,
  LinkSimple,
  PencilSimple,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import UserAvatar from "@/components/UserAvatar";
import ProfileStatsView from "@/components/profile/ProfileStatsView";
import { validateAvatarUrl } from "@/lib/avatar-url";
import type { UserProfileStats } from "@/lib/profile-stats";

type InitialProfile = {
  email: string;
  name: string;
  avatarUrl: string;
  level: string;
  streakCount: number;
  streakBestCount: number;
  createdAt: string;
  stats: UserProfileStats;
};

export default function ProfileClient({ initial }: { initial: InitialProfile }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [avatarUrl, setAvatarUrl] = useState(initial.avatarUrl);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [previewBroken, setPreviewBroken] = useState(false);

  const trimmedUrl = avatarUrl.trim();
  const urlCheck = validateAvatarUrl(trimmedUrl);
  const previewUrl = urlCheck.ok ? urlCheck.value : null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    if (!name.trim()) {
      setError("Display name is required.");
      return;
    }
    if (!urlCheck.ok) {
      setError(urlCheck.error);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          avatarUrl: urlCheck.value,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to update profile.");
        return;
      }
      setSaved(true);
      setEditing(false);
      router.refresh();
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 mt-2">
      {/* Hero Banner Card */}
      <div className="overflow-hidden rounded-3xl border-2 border-border bg-card shadow-sm">
        {/* Gradient Cover */}
        <div className="relative h-24 sm:h-28 bg-gradient-to-r from-indigo-ai/25 via-sakura/20 to-amber/25 px-5 pt-4">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-card/85 backdrop-blur-sm px-3 py-1 text-[11px] font-extrabold text-indigo-ai shadow-sm">
              JLPT {initial.level}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing((v) => !v);
                  setSaved(false);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-card/90 backdrop-blur-sm px-3.5 py-1.5 text-xs font-bold text-foreground shadow-sm transition hover:bg-card cursor-pointer"
              >
                <PencilSimple size={13} weight="bold" />
                {editing ? "Close Editor" : "Edit Profile"}
              </button>
              <Link
                href="/settings"
                aria-label="Settings"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-card/90 backdrop-blur-sm text-foreground shadow-sm transition hover:bg-card"
              >
                <GearSix size={15} weight="bold" />
              </Link>
            </div>
          </div>
        </div>

        {/* Overlapping Avatar & Identity */}
        <div className="relative z-10 px-5 sm:px-6 pb-5">
          <div className="-mt-11 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4 min-w-0">
              <div className="relative z-10 rounded-full ring-4 ring-card shadow-lg bg-card">
                <UserAvatar
                  name={name}
                  email={initial.email}
                  avatarUrl={previewUrl}
                  size={84}
                  shape="circle"
                />
              </div>
              <div className="pt-12 sm:pt-13 pb-0.5 min-w-0">
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-foreground truncate">
                  {name.trim() || initial.email}
                </h2>
                <p className="text-xs text-muted truncate">{initial.email}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 pb-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber/15 px-3 py-1 text-xs font-extrabold text-amber">
                <Fire size={14} weight="fill" /> {initial.streakCount}d streak
              </span>
              <span className="text-[11px] font-semibold text-muted">
                Joined{" "}
                {new Date(initial.createdAt).toLocaleDateString(undefined, {
                  month: "short",
                  year: "numeric",
                })}
              </span>
            </div>
          </div>

          {saved && (
            <p className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-600">
              <Check size={14} weight="bold" /> Profile updated!
            </p>
          )}

          {/* Collapsible Edit Form */}
          {editing && (
            <form onSubmit={handleSave} className="mt-5 space-y-4 border-t border-border pt-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-name"
                    className="block text-xs font-bold uppercase tracking-wider text-muted mb-1.5"
                  >
                    Display Name
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    maxLength={50}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setSaved(false);
                    }}
                    placeholder="Your display name"
                    className="w-full rounded-2xl border-2 border-border bg-background px-3.5 py-2.5 text-sm font-medium text-foreground outline-none focus:border-indigo-ai"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="profile-avatar"
                      className="block text-xs font-bold uppercase tracking-wider text-muted"
                    >
                      Avatar Image Link
                    </label>
                    {trimmedUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setAvatarUrl("");
                          setPreviewBroken(false);
                          setSaved(false);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-muted hover:text-rose-500 cursor-pointer"
                      >
                        <Trash size={12} /> Clear
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <LinkSimple
                      size={15}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
                    />
                    <input
                      id="profile-avatar"
                      type="url"
                      maxLength={500}
                      value={avatarUrl}
                      onChange={(e) => {
                        setAvatarUrl(e.target.value);
                        setPreviewBroken(false);
                        setSaved(false);
                      }}
                      placeholder="https://example.com/avatar.png"
                      className="w-full rounded-2xl border-2 border-border bg-background pl-9 pr-3.5 py-2.5 text-sm font-medium text-foreground outline-none focus:border-indigo-ai"
                    />
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-muted">
                Only public <code className="font-mono">https://</code> image links are accepted. Broken links fall back to your initial.
              </p>

              {previewUrl && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="hidden"
                    onLoad={() => setPreviewBroken(false)}
                    onError={() => setPreviewBroken(true)}
                  />
                  {previewBroken && (
                    <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600">
                      <WarningCircle size={13} weight="fill" />
                      This link could not be loaded as an image right now — your initial will show instead.
                    </p>
                  )}
                </>
              )}

              {error && (
                <p className="rounded-2xl bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-600">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-2xl border border-border bg-background px-4 py-2 text-xs font-bold text-muted hover:text-foreground cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-2xl bg-indigo-ai px-6 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Visual Learning Stats */}
      <ProfileStatsView stats={initial.stats} streakBestCount={initial.streakBestCount} />
    </div>
  );
}
