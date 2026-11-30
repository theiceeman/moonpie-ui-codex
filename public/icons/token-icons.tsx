import { cn } from "@/lib/utils";

export const xRWAIcon = ({
  className,
  width,
  height,
}: {
  className?: string;
  width?: number;
  height?: number;
}) => (
  <img
    alt="xRWA Icon"
    className={cn("size-6", className)}
    height={height}
    src="/assets/icons/xRwa.png"
    width={width}
  />
);
