"use client";

import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { CloseCircle } from "@solar-icons/react-perf/BoldDuotone";
import { cn } from "@/lib/utils";
import styles from "./overlay-close-button.module.css";

/** Render through an overlay's Close primitive to preserve its focus behavior. */
export function OverlayCloseButton({
  className,
  "aria-label": label = "Close",
  ...props
}: Omit<ButtonPrimitive.Props, "children">) {
  return (
    <ButtonPrimitive
      aria-label={label}
      className={cn(styles.close, className)}
      data-slot="overlay-close-button"
      type="button"
      {...props}
    >
      <CloseCircle aria-hidden="true" size={20} />
    </ButtonPrimitive>
  );
}
