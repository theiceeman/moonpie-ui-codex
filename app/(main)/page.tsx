import { Suspense } from "react";
import Shell from "@/components/shell";
import { ExploreLoading } from "@/features/explore/explore-loading";
import ExploreTokens from "@/features/explore/explore-tokens";
import HotTokens from "@/features/explore/hot-tokens";

export default function Home() {
  return (
    <Shell className="relative flex w-full min-w-0 gap-7 px-4 pt-6 pb-8 md:px-6">
      <Suspense fallback={<ExploreLoading />}>
        <HotTokens />
        <ExploreTokens />
      </Suspense>
    </Shell>
  );
}
