"use client";

import { useLocale } from "@/components/layout/locale-provider";
import {
  ProgressFill,
  ProgressLabelReveal,
} from "@/components/ui/progress-motion";
import AnimatedTokenValue from "./animated-token-value";
import styles from "./explore.module.css";

export default function TokenBondingProgress({ value }: { value: number }) {
  const { t } = useLocale();
  const progress = Number.isFinite(value)
    ? Math.floor(Math.max(0, Math.min(100, value)) * 100) / 100
    : undefined;
  const label = progress === undefined ? t("Unavailable") : `${progress}%`;
  return (
    <div
      aria-label={t("Bonding curve")}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={progress}
      aria-valuetext={label}
      className={styles.progressPill}
      data-complete={progress === 100}
      role="progressbar"
    >
      <span className={styles.progressText}>
        <AnimatedTokenValue value={label} />
      </span>
      <ProgressFill
        aria-hidden="true"
        className={styles.progressFill}
        value={progress}
      />

      <ProgressLabelReveal
        aria-hidden="true"
        className={styles.progressFilledLabel}
        value={progress}
      >
        <AnimatedTokenValue value={label} />
      </ProgressLabelReveal>
    </div>
  );
}
