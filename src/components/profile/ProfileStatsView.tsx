import { BookBookmark, BookOpen, Fire, Sword, Trophy } from "@phosphor-icons/react/dist/ssr";
import type { UserProfileStats } from "@/lib/profile-stats";

export default function ProfileStatsView({
  stats,
  streakBestCount,
}: {
  stats: UserProfileStats;
  streakBestCount: number;
}) {
  const vocabPct =
    stats.vocabTotal > 0 ? Math.min(100, Math.round((stats.vocabKnown / stats.vocabTotal) * 100)) : 0;

  return (
    <div className="space-y-4">
      {/* Vocabulary Mastery Progress Bar */}
      <div className="rounded-3xl border-2 border-border bg-card p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600">
              <BookOpen size={18} weight="duotone" />
            </span>
            <div>
              <h3 className="font-display text-sm font-bold text-foreground">Vocabulary Mastery</h3>
              <p className="text-[11px] text-muted">
                {stats.vocabKnown} of {stats.vocabTotal} words mastered
              </p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-600">
            {vocabPct}%
          </span>
        </div>

        <div className="h-3 w-full overflow-hidden rounded-full bg-border/50">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-ai to-emerald-500 transition-all"
            style={{ width: `${vocabPct}%` }}
          />
        </div>
      </div>

      {/* Color-coded Metric Highlights */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-3xl border-2 border-border bg-card p-4 shadow-sm space-y-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-indigo-ai/10 text-indigo-ai">
            <Trophy size={18} weight="duotone" />
          </span>
          <div>
            <p className="text-xl font-extrabold text-foreground">{stats.duelPoints}</p>
            <p className="text-[11px] font-semibold text-muted">Duel Points</p>
          </div>
        </div>

        <div className="rounded-3xl border-2 border-border bg-card p-4 shadow-sm space-y-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sakura/15 text-sakura">
            <Sword size={18} weight="duotone" />
          </span>
          <div>
            <p className="text-xl font-extrabold text-foreground">{stats.duelCount}</p>
            <p className="text-[11px] font-semibold text-muted">Vocab Duels</p>
          </div>
        </div>

        <div className="rounded-3xl border-2 border-border bg-card p-4 shadow-sm space-y-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-600">
            <BookBookmark size={18} weight="duotone" />
          </span>
          <div>
            <p className="text-xl font-extrabold text-foreground">{stats.kanjiCount}</p>
            <p className="text-[11px] font-semibold text-muted">Kanji Studied</p>
          </div>
        </div>

        <div className="rounded-3xl border-2 border-border bg-card p-4 shadow-sm space-y-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber/15 text-amber">
            <Fire size={18} weight="fill" />
          </span>
          <div>
            <p className="text-xl font-extrabold text-foreground">{streakBestCount}d</p>
            <p className="text-[11px] font-semibold text-muted">Best Streak</p>
          </div>
        </div>
      </div>
    </div>
  );
}
