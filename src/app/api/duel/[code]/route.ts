import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth-helpers";
import { loadDuelState } from "@/lib/duel/queries";

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { code } = await context.params;
  const result = await loadDuelState(code, user.id);

  if (result.status === "not_found") {
    return NextResponse.json({ error: "Match not found" }, { status: 404 });
  }
  if (result.status === "full") {
    return NextResponse.json(
      { error: "This match already has two players." },
      { status: 403 }
    );
  }

  return NextResponse.json({ match: result.match });
}
