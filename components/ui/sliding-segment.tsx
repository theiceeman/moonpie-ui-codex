"use client";

import type { CSSProperties, ReactNode } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import styles from "./sliding-segment.module.css";
import { tabTouchTargetClassName } from "./tab";

/** Equal-width choices share one moving selection surface at every breakpoint. */
export function SlidingSegment<Value extends string>({
  label,
  options,
  value,
  onValueChange,
  tone = "brand",
  className,
  optionClassName,
  disabled,
}: {
  label: string;
  options: readonly Readonly<{
    value: Value;
    label: ReactNode;
    disabled?: boolean;
  }>[];
  value: Value;
  onValueChange: (value: Value) => void;
  tone?: "brand" | "buy" | "sell";
  className?: string;
  optionClassName?: string;
  disabled?: boolean;
}) {
  const { t: tr } = useLocale();

  const animation = useOptionalAnimationPreferences();
  const index = options.findIndex((option) => option.value === value);
  return (
    <fieldset
      className={cn(styles.group, className)}
      data-motion-disabled={
        (animation && !animation.allowed("updates")) || undefined
      }
      data-tone={tone}
      disabled={disabled}
      style={
        {
          "--segment-count": Math.max(1, options.length),
          "--segment-index": Math.max(0, index),
        } as CSSProperties
      }
    >
      <legend className="sr-only">{tr(label)}</legend>
      <span
        aria-hidden="true"
        className={styles.indicator}
        hidden={index < 0}
      />

      {options.map((option) => (
        <Button
          aria-pressed={option.value === value}
          className={cn(
            tabTouchTargetClassName,
            styles.option,
            optionClassName,
          )}
          disabled={disabled || option.disabled}
          key={option.value}
          onClick={() => onValueChange(option.value)}
          size="sm"
          type="button"
          variant="ghost"
        >
          {typeof option.label === "string" ? tr(option.label) : option.label}
        </Button>
      ))}
    </fieldset>
  );
}
