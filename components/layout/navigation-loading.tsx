"use client";
import { useLocale } from "@/components/layout/locale-provider";

import { Sidebar, useSidebar } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import styles from "./navigation-loading.module.css";

/** Match the shell's real icon, label, launch and footer geometry before hydration. */
export function NavigationLoading() {
  const { t: tr } = useLocale();

  const { state } = useSidebar();
  return (
    <Sidebar
      aria-busy="true"
      aria-label={tr("Loading navigation")}
      collapsible="icon"
    >
      <div
        aria-hidden="true"
        className={styles.frame}
        data-collapsed={state === "collapsed" || undefined}
      >
        <div className={styles.header}>
          <Skeleton className={styles.logo} />
          <Skeleton className={styles.collapse} />
        </div>
        <div className={styles.main}>
          {[66, 62, 84, 57, 55, 80].map((width) => (
            <div className={styles.row} key={width}>
              <Skeleton className={styles.icon} />
              <Skeleton className={styles.label} style={{ width }} />
            </div>
          ))}
          <div className={styles.separator} />
          <Skeleton className={styles.launch} />
        </div>
        <div className={styles.footer}>
          <div className={styles.promotion}>
            <Skeleton className={styles.promotionIcon} media />
            <Skeleton className={styles.promotionTitle} />
            <Skeleton className={styles.promotionLine} />
            <Skeleton className={styles.promotionLine} />
            <Skeleton className={styles.promotionAction} />
          </div>
          {[44, 60, 72, 50].map((width) => (
            <div className={styles.footerRow} key={width}>
              <Skeleton style={{ width }} />
            </div>
          ))}
        </div>
      </div>
    </Sidebar>
  );
}
