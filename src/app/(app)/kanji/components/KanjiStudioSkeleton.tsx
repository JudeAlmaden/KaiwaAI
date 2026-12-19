/**
 * Placeholder shown while Kanji Studio loads its folders and kanji.
 *
 * Shaped like the real cards (folder cards or kanji tiles) so the content lands
 * without a jump, with one polite status line for screen readers.
 */
export function KanjiStudioSkeleton({
  variant,
  cards,
}: {
  variant: "folders" | "kanji";
  cards?: number;
}) {
  const count = cards ?? (variant === "folders" ? 6 : 12);
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Loading your kanji</span>
      <div
        aria-hidden="true"
        className={`animate-pulse motion-reduce:animate-none ${
          variant === "folders"
            ? "grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4"
            : "grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3.5"
        }`}
      >
        {Array.from({ length: count }, (_, i) =>
          variant === "folders" ? (
            <div
              key={i}
              className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5"
            >
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <div className="h-2.5 w-16 rounded-full bg-border" />
                  <div className="h-2.5 w-10 rounded-full bg-border/60" />
                </div>
                <div className="h-4 w-2/3 rounded-full bg-border" />
                <div className="mt-2 h-2.5 w-full rounded-full bg-border/50" />
                <div className="mt-4 flex items-center gap-1.5">
                  {[0, 1, 2, 3, 4].map((g) => (
                    <div key={g} className="h-7 w-8 rounded-lg bg-border/50" />
                  ))}
                </div>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-border/50 pt-3">
                <div className="h-2.5 w-24 rounded-full bg-border/60" />
                <div className="h-2.5 w-10 rounded-full bg-border/60" />
              </div>
            </div>
          ) : (
            <div
              key={i}
              className="flex aspect-[4/5] flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card p-4"
            >
              <div className="flex items-center justify-between">
                <div className="h-2.5 w-8 rounded-full bg-border/70" />
                <div className="h-2.5 w-4 rounded-full bg-border/50" />
              </div>
              <div className="mx-auto h-14 w-14 rounded-xl bg-border/60" />
              <div className="border-t border-border/40 pt-2 text-center">
                <div className="mx-auto h-3 w-3/4 rounded-full bg-border" />
                <div className="mx-auto mt-1.5 h-2.5 w-1/2 rounded-full bg-border/60" />
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
