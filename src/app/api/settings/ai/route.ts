import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";

export type SyncedAiSettings = {
  defaultModel?: string;
  overrides?: Record<string, string>;
  maxOutputTokens?: number;
  autoFallback?: boolean;
  autoMemory?: boolean;
  autoSaveWords?: boolean;
};

function parseStoredSettings(raw: string | null | undefined): SyncedAiSettings | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as SyncedAiSettings) : null;
  } catch {
    return null;
  }
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { aiSettings: true },
  });

  return NextResponse.json({ settings: parseStoredSettings(row?.aiSettings) });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: SyncedAiSettings;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid settings payload" }, { status: 400 });
  }

  const sanitized: SyncedAiSettings = {};
  if (typeof body.defaultModel === "string" && body.defaultModel.trim()) {
    sanitized.defaultModel = body.defaultModel.trim().slice(0, 120);
  }
  if (body.overrides && typeof body.overrides === "object" && !Array.isArray(body.overrides)) {
    const cleanOverrides: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.overrides)) {
      if (typeof v === "string" && v.trim()) {
        cleanOverrides[k.slice(0, 40)] = v.trim().slice(0, 120);
      }
    }
    sanitized.overrides = cleanOverrides;
  }
  if (typeof body.maxOutputTokens === "number" && Number.isFinite(body.maxOutputTokens)) {
    sanitized.maxOutputTokens = body.maxOutputTokens;
  }
  if (typeof body.autoFallback === "boolean") {
    sanitized.autoFallback = body.autoFallback;
  }
  if (typeof body.autoMemory === "boolean") {
    sanitized.autoMemory = body.autoMemory;
  }
  if (typeof body.autoSaveWords === "boolean") {
    sanitized.autoSaveWords = body.autoSaveWords;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { aiSettings: JSON.stringify(sanitized) },
  });

  return NextResponse.json({ ok: true, settings: sanitized });
}
