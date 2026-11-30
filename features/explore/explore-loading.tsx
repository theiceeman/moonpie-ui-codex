"use client";

import { useLayoutEffect, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { PageLoading } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";
import styles from "./explore-loading.module.css";

const cards = [0, 1, 2, 3, 4, 5];

export function ExploreHotSkeleton() {
  return (
    <div className={styles.hotTrack}>
      {cards.slice(0, 4).map((id) => (
        <div className={styles.hotCard} key={id}>
          <Skeleton className={`${styles.block} ${styles.hotArt}`} media />
          <div className={styles.lines}>
            <Skeleton className={styles.block} />
            <Skeleton className={styles.block} />
            <Skeleton className={styles.block} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ExploreResultsSkeleton({ table }: { table: boolean }) {
  return (
    <div className={table ? styles.table : styles.grid}>
      {table && (
        <Skeleton className={`${styles.block} ${styles.tableHeading}`} />
      )}
      {cards.map((id) => (
        <div className={table ? styles.tableRow : styles.card} key={id}>
          <Skeleton className={`${styles.block} ${styles.art}`} media />
          <div className={styles.lines}>
            <Skeleton className={styles.block} />
            <Skeleton className={styles.block} />
            <Skeleton className={styles.block} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The same Hot, toolbar and results geometry as the pending Explore view. */
export function ExploreLoading() {
  const { t: tr } = useLocale();

  const [table, setTable] = useState(false);
  useLayoutEffect(() => {
    setTable(
      new URLSearchParams(window.location.search).get("view") === "table",
    );
  }, []);
  return (
    <PageLoading className={styles.page} label={tr("Loading token markets")}>
      <div className={styles.hot}>
        <Skeleton className={`${styles.block} ${styles.heading}`} />
        <ExploreHotSkeleton />
      </div>
      <div className={styles.toolbar}>
        <Skeleton className={`${styles.block} ${styles.categories}`} />
        <div className={styles.controls}>
          {[0, 1, 2, 3].map((id) => (
            <Skeleton className={styles.block} key={id} />
          ))}
        </div>
      </div>
      <ExploreResultsSkeleton table={table} />
    </PageLoading>
  );
}
