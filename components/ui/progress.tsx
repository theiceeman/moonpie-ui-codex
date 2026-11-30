"use client";

import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import { createContext, type ReactElement, useContext } from "react";
import { cn } from "@/lib/utils";
import { progressMotionStyles, useProgressMotion } from "./progress-motion";

const ProgressPercentageContext = createContext<number | undefined>(undefined);

export function Progress({
  className,
  children,
  value,
  min = 0,
  max = 100,
  ...props
}: ProgressPrimitive.Root.Props): ReactElement {
  const percentage =
    value != null && Number.isFinite(value)
      ? Math.max(0, Math.min(100, ((value - min) / (max - min) || 0) * 100))
      : undefined;
  return (
    <ProgressPercentageContext.Provider value={percentage}>
      <ProgressPrimitive.Root
        className={cn("flex w-full flex-col gap-2", className)}
        data-slot="progress"
        max={max}
        min={min}
        value={value}
        {...props}
      >
        {children ? (
          children
        ) : (
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        )}
      </ProgressPrimitive.Root>
    </ProgressPercentageContext.Provider>
  );
}

export function ProgressLabel({
  className,
  ...props
}: ProgressPrimitive.Label.Props): ReactElement {
  return (
    <ProgressPrimitive.Label
      className={cn("font-medium text-sm", className)}
      data-slot="progress-label"
      {...props}
    />
  );
}

export function ProgressTrack({
  className,
  ...props
}: ProgressPrimitive.Track.Props): ReactElement {
  return (
    <ProgressPrimitive.Track
      className={cn(
        "block h-1.5 w-full overflow-hidden rounded-full bg-input",
        className,
      )}
      data-slot="progress-track"
      {...props}
    />
  );
}

export function ProgressIndicator({
  className,
  style,
  ...props
}: ProgressPrimitive.Indicator.Props): ReactElement {
  const percentage = useContext(ProgressPercentageContext);
  const motion = useProgressMotion(percentage);
  return (
    <ProgressPrimitive.Indicator
      {...props}
      {...motion}
      className={cn("bg-primary", progressMotionStyles.fill, className)}
      data-slot="progress-indicator"
      style={(state) => ({
        ...(typeof style === "function" ? style(state) : style),
        ...motion.style,
        width: "100%",
      })}
    />
  );
}

export function ProgressValue({
  className,
  ...props
}: ProgressPrimitive.Value.Props): ReactElement {
  return (
    <ProgressPrimitive.Value
      className={cn("text-sm tabular-nums", className)}
      data-slot="progress-value"
      {...props}
    />
  );
}

export { ProgressPrimitive };
