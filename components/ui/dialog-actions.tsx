import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import styles from "./dialog-actions.module.css";

/** Keeps one action centered, or gives a pair equal space, outside the scroll body. */
export function DialogActions({
  className,
  layout = "pair",
  ...props
}: ComponentProps<"footer"> & { layout?: "single" | "pair" }) {
  return (
    <footer
      className={cn(styles.actions, className)}
      data-layout={layout}
      data-slot="dialog-actions"
      {...props}
    />
  );
}
