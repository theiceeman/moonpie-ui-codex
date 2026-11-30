import {
  CheckCircle,
  DangerTriangle,
  InfoCircle,
} from "@solar-icons/react-perf/category/ui/BoldDuotone";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import styles from "./info-notice.module.css";

const noticeVariants = {
  info: { Icon: InfoCircle, className: "bg-primary/8 text-primary/75" },
  warning: {
    Icon: DangerTriangle,
    className:
      "bg-destructive/8 text-[color:color-mix(in_srgb,var(--destructive)_75%,var(--foreground))]",
  },
  success: {
    Icon: CheckCircle,
    className:
      "bg-(--success-text)/8 text-[color:color-mix(in_srgb,var(--success-text)_75%,var(--foreground))]",
  },
} as const;

export type InfoNoticeVariant = keyof typeof noticeVariants;

export function InfoNotice({
  children,
  className,
  variant = "info",
  ...props
}: ComponentProps<"div"> & { variant?: InfoNoticeVariant }) {
  const { Icon, className: variantClassName } = noticeVariants[variant];
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-xl p-3 text-xs leading-relaxed",
        styles.notice,
        variantClassName,
        className,
      )}
      data-variant={variant}
      role="note"
      {...props}
    >
      <Icon aria-hidden="true" className="mt-0.5 shrink-0" size={18} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
