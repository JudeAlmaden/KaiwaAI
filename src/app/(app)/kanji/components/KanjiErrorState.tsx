/**
 * Shown when Kanji Studio could not load folders or kanji. Gives a Retry action
 * instead of letting a failed fetch look like an empty collection.
 */
export function KanjiErrorState({
  onRetry,
  retrying,
}: {
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-dashed border-border p-12 text-center space-y-3"
    >
      <p className="text-sm font-semibold text-fg">Couldn&apos;t load your kanji</p>
      <p className="mx-auto max-w-sm text-xs text-muted">
        Check your connection and try again. Your saved kanji are not affected.
      </p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="rounded-xl bg-indigo-ai px-4 py-2 text-xs font-semibold text-white transition-all hover:bg-indigo-ai/90 disabled:opacity-60"
      >
        {retrying ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}
