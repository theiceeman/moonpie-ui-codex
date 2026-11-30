"use client";

import type { ComponentProps, CSSProperties } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { cn } from "@/lib/utils";
import styles from "./progress-motion.module.css";

/** Geometry changes are finite native transitions; the observed value stays exact. */
export function useProgressMotion(value: number | null | undefined) {
  const preferences = useOptionalAnimationPreferences();
  const known = value != null && Number.isFinite(value);
  const percentage = known ? Math.max(0, Math.min(100, value)) : 0;
  return {
    "data-updates": known && (preferences?.allowed("updates") ?? true),
    style: {
      "--progress-scale": percentage / 100,
      "--progress-offset": 100 - percentage,
      "--progress-inset": `${100 - percentage}%`,
    } as CSSProperties,
  };
}

export function ProgressFill({
  value,
  className,
  style,
  ...props
}: ComponentProps<"span"> & { value: number | null | undefined }) {
  const motion = useProgressMotion(value);
  return (
    <span
      {...props}
      {...motion}
      className={cn(styles.fill, className)}
      style={{ ...style, ...motion.style }}
    />
  );
}

/** Clip the full-size contrasting label instead of scaling or stretching its text. */
export function ProgressLabelReveal({
  value,
  className,
  style,
  ...props
}: ComponentProps<"span"> & { value: number | null | undefined }) {
  const motion = useProgressMotion(value);
  return (
    <span
      {...props}
      {...motion}
      className={cn(styles.reveal, className)}
      style={{ ...style, ...motion.style }}
    />
  );
}

export function ProgressRing({
  value,
  className,
  style,
  ...props
}: ComponentProps<"circle"> & { value: number | null | undefined }) {
  const motion = useProgressMotion(value);
  return (
    <circle
      {...props}
      {...motion}
      className={cn(styles.ring, className)}
      pathLength={100}
      style={{ ...style, ...motion.style }}
    />
  );
}

export { styles as progressMotionStyles };
