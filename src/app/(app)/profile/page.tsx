import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth-helpers";
import { loadUserProfileStats } from "@/lib/profile-stats";
import PageHeader from "../PageHeader";
import ProfileClient from "./ProfileClient";

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const stats = await loadUserProfileStats(user.id);

  return (
    <div className="flex flex-1 flex-col pb-24 px-4 sm:px-8">
      <PageHeader
        title="Your Profile"
        jp="プロフィール"
        subtitle="Manage your display name and profile picture."
      />
      <ProfileClient
        initial={{
          email: user.email,
          name: user.name ?? "",
          avatarUrl: user.avatarUrl ?? "",
          level: user.level,
          streakCount: user.streakCount,
          streakBestCount: user.streakBestCount,
          createdAt: user.createdAt.toISOString(),
          stats,
        }}
      />
    </div>
  );
}
