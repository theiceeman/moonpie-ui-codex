import { PageLoading } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";
import styles from "./profile-workspace.module.css";

export function ProfileLoading() {
  return (
    <PageLoading className={styles.workspace} label="Loading profile">
      <div className="mb-7 grid gap-3">
        <Skeleton className="h-7 w-64 max-w-full rounded-full" />
        <Skeleton className="h-4 w-full max-w-lg rounded-full" />
      </div>
      <div className="space-y-(--layout-card-gap)">
        <div className="grid gap-(--layout-card-gap) md:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-5 rounded-3xl border border-border bg-card p-6">
            <div className="flex items-center gap-4">
              <Skeleton className="size-20 shrink-0 rounded-full" media />
              <div className="min-w-0 space-y-3">
                <Skeleton className="h-5 w-36 max-w-full rounded-full" />
                <Skeleton className="h-3 w-40 max-w-full rounded-full" />
              </div>
            </div>
            <Skeleton className="h-12 rounded-xl" />
          </div>
          <div className="space-y-5 rounded-3xl border border-border bg-card p-6">
            <Skeleton className="h-4 w-24 rounded-full" />
            <Skeleton className="h-8 w-44 max-w-full rounded-full" />
            <Skeleton className="h-3 w-32 rounded-full" />
            <Skeleton className="mt-10 h-20 rounded-2xl" />
          </div>
        </div>
        <div className="space-y-6 rounded-3xl border border-border bg-card p-6">
          <Skeleton className="h-5 w-40 rounded-full" />
          <div className="flex gap-2">
            {[0, 1, 2].map((id) => (
              <Skeleton
                className="h-9 min-w-0 flex-1 rounded-full md:max-w-28"
                key={id}
              />
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {[0, 1].map((id) => (
              <Skeleton className="h-36 rounded-2xl" key={id} />
            ))}
          </div>
        </div>
      </div>
    </PageLoading>
  );
}
