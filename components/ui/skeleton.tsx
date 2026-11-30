"use client";

import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { cn } from "@/lib/utils";
import { MoonPieInactiveIcon } from "@/public/icons/moonpie-inactive";
import styles from "./skeleton.module.css";

function Skeleton({
  className,
  media = false,
  children,
  ...props
}: React.ComponentProps<"div"> & { media?: boolean }) {
  const preferences = useOptionalAnimationPreferences();
  return (
    <div
      aria-hidden="true"
      className={cn(styles.skeleton, "rounded-md", className)}
      data-animated={preferences?.allowed("updates") !== false || undefined}
      data-media={media || undefined}
      data-slot="skeleton"
      {...props}
    >
      {media ? <MoonPieInactiveIcon className={styles.emblem} /> : children}
    </div>
  );
}

export { Skeleton };
