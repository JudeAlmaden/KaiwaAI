"use client";

import { useState } from "react";
import Link from "next/link";
import { PopButton } from "../../PopButton";
import LogoutButton from "../../LogoutButton";

export default function UserSettingsTab({ email }: { email: string }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  async function updatePassword() {
    setPasswordError(null);
    setPasswordSuccess(false);

    if (!currentPassword || !newPassword) {
      setPasswordError("All fields are required");
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords don't match");
      return;
    }

    setPasswordBusy(true);

    const res = await fetch("/api/settings/password", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    setPasswordBusy(false);

    if (res.ok) {
      setPasswordSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setTimeout(() => setPasswordSuccess(false), 3000);
    } else {
      const data = await res.json().catch(() => ({ error: "Failed to update password" }));
      setPasswordError(data.error || "Failed to update password");
    }
  }

  return (
    <>
      {/* Account Info */}
      <section className="rounded-3xl border-2 border-border bg-card p-4 sm:p-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold">Account</h2>
            <p className="mt-1 text-sm text-muted truncate max-w-full">{email}</p>
          </div>
          <Link
            href="/profile"
            className="rounded-2xl border-2 border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground transition hover:border-indigo-ai"
          >
            Edit Profile &amp; Avatar →
          </Link>
        </div>
        <div className="mt-4 w-full">
          <LogoutButton variant="button" />
        </div>
      </section>

      {/* Change Password */}
      <section className="rounded-3xl border-2 border-border bg-card p-5">
        <h2 className="font-display text-lg font-bold">Change Password</h2>
        <p className="mt-1 text-sm text-muted">
          Update your password. Must be at least 8 characters.
        </p>

        <div className="mt-4 flex flex-col gap-3">
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="h-13 rounded-2xl border-2 border-border bg-card px-4 text-base sm:text-sm font-medium outline-none focus:border-indigo-ai transition-colors"
            disabled={passwordBusy}
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password"
            className="h-13 rounded-2xl border-2 border-border bg-card px-4 text-base sm:text-sm font-medium outline-none focus:border-indigo-ai transition-colors"
            disabled={passwordBusy}
          />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && updatePassword()}
            placeholder="Confirm new password"
            className="h-13 rounded-2xl border-2 border-border bg-card px-4 text-base sm:text-sm font-medium outline-none focus:border-indigo-ai transition-colors"
            disabled={passwordBusy}
          />

          <PopButton
            onClick={updatePassword}
            disabled={!currentPassword || !newPassword || !confirmPassword || passwordBusy}
            className="h-13 text-sm font-bold"
          >
            {passwordBusy ? "Updating..." : "Update Password"}
          </PopButton>
        </div>

        {passwordSuccess && (
          <p className="mt-2 text-sm font-bold text-mint">✓ Password updated successfully!</p>
        )}
        {passwordError && (
          <p className="mt-2 text-sm font-bold text-sakura">{passwordError}</p>
        )}
      </section>
    </>
  );
}
