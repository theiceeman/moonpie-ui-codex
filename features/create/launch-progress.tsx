"use client";

import { Gallery } from "@solar-icons/react-perf/BoldDuotone";
import { useReducedMotion } from "framer-motion";
import { type ReactNode, useId } from "react";
import ImageComponent from "@/components/image-component";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import styles from "./launch-progress.module.css";

export function LaunchProgress({
  imageUrl,
  symbol,
  stageLabel,
  progress,
  maxProgress = 8,
  footer,
}: {
  imageUrl?: string;
  symbol: string;
  stageLabel: string;
  progress?: number;
  maxProgress?: number;
  footer?: ReactNode;
}) {
  const { t: tr } = useLocale();

  const gradientId = useId();
  const preferences = useOptionalAnimationPreferences();
  const reducedMotion = useReducedMotion();
  const animated =
    !reducedMotion && (preferences ? preferences.allowed("updates") : true);
  const maximum = Math.max(1, maxProgress);
  const current =
    progress === undefined
      ? undefined
      : Math.max(0, Math.min(maximum, progress));
  const percentage =
    current === undefined ? undefined : Math.round((current / maximum) * 100);

  return (
    <div className={styles.panel} data-motion-disabled={!animated || undefined}>
      <div aria-hidden="true" className={styles.visual}>
        <svg className={styles.orbits} viewBox="0 0 160 160">
          <defs>
            <linearGradient
              gradientUnits="userSpaceOnUse"
              id={gradientId}
              x1="62"
              x2="96"
              y1="24"
              y2="136"
            >
              <stop stopColor="#ffd55f" />
              <stop offset="0.45" stopColor="#f8b495" />
              <stop offset="1" stopColor="#eb4fc9" />
            </linearGradient>
          </defs>
          <circle className={styles.track} cx="80" cy="80" r="56" />
          <g className={styles.orbit}>
            <circle
              className={styles.glow}
              cx="80"
              cy="80"
              r="56"
              stroke={`url(#${gradientId})`}
              transform="rotate(90 80 80)"
            />

            <circle
              className={styles.arc}
              cx="80"
              cy="80"
              r="56"
              stroke={`url(#${gradientId})`}
              transform="rotate(90 80 80)"
            />
          </g>
        </svg>
        <div className={styles.artwork}>
          {imageUrl ? (
            <ImageComponent alt="" fill src={imageUrl} />
          ) : (
            <Gallery size={30} />
          )}
        </div>
      </div>
      <span className={styles.symbol}>${symbol}</span>
      <output aria-live="polite" className={styles.status}>
        {stageLabel}
      </output>
      {current !== undefined && percentage !== undefined && (
        <div className={styles.progressRow}>
          <div
            aria-label={tr("Launch progress")}
            aria-valuemax={maximum}
            aria-valuemin={0}
            aria-valuenow={current}
            aria-valuetext={stageLabel}
            className={styles.trackBar}
            role="progressbar"
          >
            <span className={styles.fill} style={{ width: `${percentage}%` }} />
          </div>
          <span aria-hidden="true" className={styles.percentage}>
            {percentage}%
          </span>
        </div>
      )}
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </div>
  );
}
