import { PageLoading } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";
import styles from "./creator-reward.module.css";

export function CreatorRewardLoading() {
  return (
    <PageLoading className={styles.workspace} label="Loading Creator Reward">
      <div className="mb-7 space-y-3">
        <Skeleton className="h-8 w-64 max-w-full rounded-full" />
        <Skeleton className="h-4 w-80 max-w-full rounded-full" />
      </div>
      <div className={styles.mobileRewards}>
        <Skeleton className="h-13 rounded-full" />
      </div>
      <div className={styles.pageGrid}>
        <div className={styles.mainColumn}>
          <div className={`${styles.panel} space-y-6 p-6`}>
            <Skeleton className="h-5 w-44 rounded-full" />
            <div className="grid h-72 grid-cols-3 items-end gap-2">
              <Skeleton className="h-48 rounded-t-2xl rounded-b-none" />
              <Skeleton className="h-60 rounded-t-2xl rounded-b-none" />
              <Skeleton className="h-40 rounded-t-2xl rounded-b-none" />
            </div>
            <Skeleton className="h-10 rounded-full" />
          </div>
          <div className={`${styles.panel} space-y-4 p-6`}>
            <Skeleton className="h-11 w-80 max-w-full rounded-full" />
            {[0, 1, 2].map((key) => (
              <Skeleton className="h-16 rounded-2xl" key={key} />
            ))}
          </div>
        </div>
        <div className={styles.sidebar}>
          <div className={styles.accountPanels}>
            <div className={`${styles.panel} space-y-6 p-6`}>
              <Skeleton className="h-5 w-32 rounded-full" />
              <Skeleton className="h-11 w-40 rounded-full" />
              <Skeleton className="h-20 rounded-xl" />
              {[0, 1].map((key) => (
                <div className="space-y-3" key={key}>
                  <Skeleton className="h-4 w-32 rounded-full" />
                  <Skeleton className="h-2 rounded-full" />
                </div>
              ))}
              <Skeleton className="h-10 w-40 rounded-full" />
            </div>
            <Skeleton className="h-72 rounded-3xl" />
            <Skeleton className="h-52 rounded-3xl" />
          </div>
        </div>
      </div>
    </PageLoading>
  );
}
