import { ImageResponse } from "next/og";
import { loadMatchSummaryForMetadata } from "@/lib/duel/queries";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OgImage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const summary = await loadMatchSummaryForMetadata(code);

  const playerA = summary?.playerA.name ?? "Player A";
  const playerB = summary?.playerB?.name ?? "You?";
  const words = summary?._count.entries ?? 2;
  const turn = summary?.turnNumber ?? 1;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(135deg, #EEF2FF 0%, #FFFFFF 55%, #FFF1F2 100%)",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "14px",
            fontSize: 28,
            fontWeight: 800,
            color: "#4F46E5",
          }}
        >
          <span>KaiwaAI · Shared Vocabulary Duel</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ fontSize: 60, fontWeight: 900, color: "#111827", lineHeight: 1.15 }}>
            {playerA} vs {playerB}
          </div>
          <div style={{ fontSize: 32, color: "#4B5563" }}>
            Turn {turn} · {words} shared Japanese words
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "20px 28px",
            borderRadius: "24px",
            background: "#4F46E5",
            color: "#FFFFFF",
            fontSize: 28,
            fontWeight: 800,
          }}
        >
          <span>Tap to review &amp; add +1 word →</span>
          <span>日本語</span>
        </div>
      </div>
    ),
    size
  );
}
