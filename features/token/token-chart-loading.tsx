"use client";

import { useId } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { Skeleton } from "@/components/ui/skeleton";
import styles from "./token-chart-loading.module.css";

/** A neutral loading silhouette, with no market values or direction implied. */
export function TokenChartLoading() {
  const gradient = useId();
  const preferences = useOptionalAnimationPreferences();
  return (
    <div aria-hidden="true" className={styles.plot}>
      <div className={styles.grid}>
        {[0, 1, 2, 3].map((row) => (
          <div className={styles.row} key={row}>
            <span />
            <Skeleton />
          </div>
        ))}
      </div>
      <svg
        aria-hidden="true"
        className={styles.wave}
        data-animated={preferences?.allowed("updates") !== false || undefined}
        fill="none"
        preserveAspectRatio="none"
        viewBox="0 0 640 240"
      >
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.2" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.025" />
          </linearGradient>
        </defs>
        <path
          d="M0 136C30 136 42 74 76 94S118 176 156 146S208 61 244 83S286 155 324 128S372 64 410 97S458 159 498 128S548 76 582 103S614 143 640 126V240H0Z"
          fill={`url(#${gradient})`}
        />

        <path
          d="M0 136C30 136 42 74 76 94S118 176 156 146S208 61 244 83S286 155 324 128S372 64 410 97S458 159 498 128S548 76 582 103S614 143 640 126"
          stroke="currentColor"
          strokeLinecap="round"
          strokeOpacity="0.35"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className={styles.ticks}>
        {[0, 1, 2, 3, 4].map((tick) => (
          <Skeleton key={tick} />
        ))}
      </div>
    </div>
  );
}
