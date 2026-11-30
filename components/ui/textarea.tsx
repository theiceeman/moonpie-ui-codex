"use client";

import type * as React from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { cn } from "@/lib/utils";
import styles from "./input.module.css";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  const animation = useOptionalAnimationPreferences();
  return (
    <textarea
      className={cn(
        "field-sizing-content flex min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground md:text-sm",
        animation
          ? styles.surface
          : "focus-visible:border-ring/50 focus-visible:ring-0 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
        "disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50",

        className,
      )}
      data-motion-disabled={
        animation && !animation.allowed("updates") ? true : undefined
      }
      data-slot="textarea"
      {...props}
    />
  );
}

export { Textarea };
