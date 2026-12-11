import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Fire } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import { loadUserProfileStats } from "@/lib/profile-stats";
import UserAvatar from "@/components/UserAvatar";
import ProfileStatsView from "@/components/profile/ProfileStatsView";
import PageHeader from "../../PageHeader";

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await getCurrentUser();
  if (!viewer) redirect("/login");

  const { id } = await params;
  if (id === viewer.id) {
    redirect("/profile");
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      avatarUrl: true,
      level: true,
      streakCount: true,
      streakBestCount: true,
      createdAt: true,
    },
  });

  if (!target) {
    notFound();
  }

  const [stats, friendship] = await Promise.all([
    loadUserProfileStats(target.id),
    prisma.friendship.findFirst({
      where: {
        OR: [
          { requesterId: viewer.id, addresseeId: target.id },
          { requesterId: target.id, addresseeId: viewer.id },
        ],
      },
      select: { status: true },
    }),
  ]);

  const displayName = target.name?.trim() || "KaiwaAI Learner";

  return (
    <div className="flex flex-1 flex-col pb-24 px-4 sm:px-8">
      <PageHeader
        title={displayName}
        jp="プロフィール"
        subtitle="Learner profile & study progress"
        action={
          <Link
            href="/duel"
            className="inline-flex items-center gap-1.5 rounded-2xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:border-indigo-ai"
          >
            <ArrowLeft size={14} weight="bold" />
            Back
          </Link>
        }
      />

      <div className="mx-auto w-full max-w-3xl space-y-5 mt-2">
        {/* Hero Banner Card */}
        <div className="overflow-hidden rounded-3xl border-2 border-border bg-card shadow-sm">
          <div className="relative h-24 sm:h-28 bg-gradient-to-r from-indigo-ai/25 via-sakura/20 to-amber/25 px-5 pt-4">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-card/85 backdrop-blur-sm px-3 py-1 text-[11px] font-extrabold text-indigo-ai shadow-sm">
                JLPT {target.level}
              </span>
              {friendship?.status === "accepted" ? (
                <span className="rounded-full bg-emerald-500/20 backdrop-blur-sm px-3 py-1 text-[11px] font-extrabold text-emerald-700">
                  Friends ✓
                </span>
              ) : friendship?.status === "pending" ? (
                <span className="rounded-full bg-card/85 backdrop-blur-sm px-3 py-1 text-[11px] font-bold text-muted">
                  Request pending
                </span>
              ) : null}
            </div>
          </div>

          <div className="relative z-10 px-5 sm:px-6 pb-5">
            <div className="-mt-11 flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-end gap-4 min-w-0">
                <div className="relative z-10 rounded-full ring-4 ring-card shadow-lg bg-card">
                  <UserAvatar
                    name={displayName}
                    avatarUrl={target.avatarUrl}
                    size={84}
                    shape="circle"
                  />
                </div>
                <div className="pt-12 sm:pt-13 pb-0.5 min-w-0">
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-foreground truncate">
                    {displayName}
                  </h2>
                  <p className="text-xs text-muted">KaiwaAI Learner</p>
                </div>
              </div>

              <div className="flex items-center gap-2 pb-1">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber/15 px-3 py-1 text-xs font-extrabold text-amber">
                  <Fire size={14} weight="fill" /> {target.streakCount}d streak
                </span>
                <span className="text-[11px] font-semibold text-muted">
                  Joined{" "}
                  {target.createdAt.toLocaleDateString(undefined, {
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Visual Learning Stats */}
        <ProfileStatsView stats={stats} streakBestCount={target.streakBestCount} />
      </div>
    </div>
  );
}
