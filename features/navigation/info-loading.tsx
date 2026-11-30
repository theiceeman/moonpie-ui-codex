import Shell from "@/components/shell";
import { PageLoading } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";

export function InfoLoading() {
  return (
    <Shell className="mx-auto mb-24 max-w-3xl gap-6 px-5 py-10">
      <PageLoading className="space-y-6" label="Loading page">
        <Skeleton className="h-9 w-52 max-w-full rounded-full" />
        <div className="grid gap-3">
          <Skeleton className="h-4 w-full rounded-full" />
          <Skeleton className="h-4 w-4/5 rounded-full" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="h-11 w-36 rounded-full" />
          <Skeleton className="h-11 w-36 rounded-full" />
        </div>
      </PageLoading>
    </Shell>
  );
}
