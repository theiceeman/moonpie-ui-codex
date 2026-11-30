import type { Metadata } from "next";
import { Suspense } from "react";
import { CreatorRewardLoading } from "@/features/creator-reward/creator-reward-loading";
import { CreatorRewardWorkspace } from "@/features/creator-reward/creator-reward-workspace";

export const metadata: Metadata = {
  title: "Creator Reward | MoonPie",
  description:
    "Your trading rewards, referrals and MoonPie community leaderboard in one place.",
};

export default function RewardPage() {
  return (
    <Suspense fallback={<CreatorRewardLoading />}>
      <CreatorRewardWorkspace />
    </Suspense>
  );
}
