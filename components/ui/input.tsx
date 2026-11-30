"use client";

import { Input as InputPrimitive } from "@base-ui/react/input";
import type * as React from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { cn } from "@/lib/utils";
import styles from "./input.module.css";

export type InputProps = React.ComponentProps<"input"> & {
  nativeInput?: boolean;
  variant?: "default" | "modal";
};

/** Groups a borderless native input with icons/actions; the caller owns its layout. */
export function InputSurface({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const animation = useOptionalAnimationPreferences();
  return (
    <div
      className={cn(
        animation && styles.surface,
        animation && styles.group,
        className,
      )}
      data-motion-disabled={
        animation && !animation.allowed("updates") ? true : undefined
      }
      data-slot="input-surface"
      {...props}
    />
  );
}

const textInputTypes = new Set([
  "text",
  "search",
  "email",
  "password",
  "tel",
  "url",
  "number",
]);

function Input({
  className,
  type,
  nativeInput = false,
  variant = "default",
  ...props
}: InputProps) {
  const animation = useOptionalAnimationPreferences();
  const launchpad = Boolean(animation) && (!type || textInputTypes.has(type));
  const classes = cn(
    "w-full min-w-0 rounded-lg border border-border bg-transparent px-6 py-4 font-normal text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground md:text-sm",
    launchpad
      ? styles.surface
      : "focus-visible:border-ring/50 focus-visible:ring-0 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
    "disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50",
    type === "search" &&
      "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none",
    type === "file" &&
      "file:inline-flex file:h-6 file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm",
    variant === "modal" && styles.modal,
    className,
  );
  const motionDisabled =
    launchpad && animation && !animation.allowed("updates") ? true : undefined;
  if (nativeInput) {
    return (
      <input
        className={classes}
        data-motion-disabled={motionDisabled}
        data-slot="input"
        type={type}
        {...props}
      />
    );
  }
  return (
    <InputPrimitive
      className={classes}
      data-motion-disabled={motionDisabled}
      data-slot="input"
      type={type}
      {...props}
    />
  );
}

export { Input };
