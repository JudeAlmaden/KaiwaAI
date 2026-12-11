import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import { validateAvatarUrl } from "@/lib/avatar-url";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  return NextResponse.json({
    profile: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      level: user.level,
      streakCount: user.streakCount,
      streakBestCount: user.streakBestCount,
      createdAt: user.createdAt.toISOString(),
    },
  });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { name?: unknown; avatarUrl?: unknown };
  try {
    body = (await req.json()) as { name?: unknown; avatarUrl?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const data: { name?: string; avatarUrl?: string | null } = {};

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json({ error: "Display name is required." }, { status: 400 });
    }
    if (name.length > 50) {
      return NextResponse.json(
        { error: "Display name must be 50 characters or less." },
        { status: 400 }
      );
    }
    data.name = name;
  }

  if (body.avatarUrl !== undefined) {
    const check = validateAvatarUrl(body.avatarUrl);
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }
    data.avatarUrl = check.value;
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data,
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      level: true,
      streakCount: true,
      streakBestCount: true,
      createdAt: true,
    },
  });

  return NextResponse.json({
    ok: true,
    profile: {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
    },
  });
}
