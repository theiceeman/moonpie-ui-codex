import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import styles from "./faded-divider.module.css";

/** Decorative vertical separation, fading into the surrounding surface at both ends. */
export function FadedDivider({
  className,
  ...props
}: Omit<ComponentProps<"span">, "children">) {
  return (
    <span
      {...props}
      aria-hidden="true"
      className={cn(styles.divider, className)}
    />
  );
}
