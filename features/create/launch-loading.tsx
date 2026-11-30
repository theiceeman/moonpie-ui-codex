import { PageLoading } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";

/** Retain setup, identity form and preview geometry without invented field values. */
export function LaunchLoading() {
  return (
    <PageLoading
      className="space-y-(--layout-card-gap)"
      label="Loading launch form"
    >
      <div className="mb-7 grid gap-3">
        <Skeleton className="h-7 w-64 max-w-full rounded-full" />
        <Skeleton className="h-4 w-full max-w-xl rounded-full" />
      </div>
      <div className="mb-(--layout-card-gap) grid gap-5 rounded-3xl border border-border bg-card p-5 md:grid-cols-2">
        {[0, 1].map((key) => (
          <div className="space-y-3" key={key}>
            <Skeleton className="h-4 w-32 rounded-full" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-17 rounded-2xl" />
              <Skeleton className="h-17 rounded-2xl" />
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-(--layout-card-gap) lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-(--layout-card-gap)">
          <div className="space-y-5 rounded-3xl border border-border bg-card p-5">
            <Skeleton className="h-5 w-40 rounded-full" />
            <Skeleton className="size-28 rounded-2xl" media />
            {[0, 1, 2].map((key) => (
              <div className="grid gap-3" key={key}>
                <Skeleton className="h-4 w-28 rounded-full" />
                <Skeleton className="h-12 rounded-xl" />
              </div>
            ))}
          </div>
          <div className="space-y-5 rounded-3xl border border-border bg-card p-5">
            <Skeleton className="h-5 w-40 rounded-full" />
            <Skeleton className="h-12 rounded-xl" />
          </div>
        </div>
        <div className="h-fit space-y-5 rounded-3xl border border-border bg-card p-5">
          <Skeleton className="aspect-square rounded-2xl" media />
          <Skeleton className="h-5 w-36 rounded-full" />
          <Skeleton className="h-3 w-24 rounded-full" />
          <Skeleton className="h-11 rounded-full" />
        </div>
      </div>
    </PageLoading>
  );
}
