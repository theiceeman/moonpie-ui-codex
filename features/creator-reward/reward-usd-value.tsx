"use client";

import { InfoCircle } from "@solar-icons/react-perf/BoldDuotone";
import { useLocale } from "@/components/layout/locale-provider";
import { LoadingRegion } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { estimateRewardUsd } from "@/lib/reward-usd";
import { cn } from "@/lib/utils";
import styles from "./reward-usd-value.module.css";
import { useRewardUsd } from "./use-reward-usd";

/** Display-only reference value; claim amounts and settlement always remain xRWA. */
export function RewardUsdValue({
  amount,
  sample,
  align = "start",
}: {
  amount: string;
  sample: boolean;
  align?: "start" | "center";
}) {
  const { locale, t: tr } = useLocale();
  const demo = useExecutionMode() === "demo";
  const { status, rate } = useRewardUsd(demo);
  const className = cn(styles.value, align === "center" && styles.centered);
  const estimate = rate && estimateRewardUsd(amount, rate.usdPerXrwa);
  if (demo && status === "loading")
    return (
      <LoadingRegion className={className} label={tr("Loading USD estimate")}>
        <Skeleton className="h-4 w-28" />
      </LoadingRegion>
    );

  if (!demo || !estimate || !rate)
    return <p className={className}>{tr("USD estimate unavailable")}</p>;
  const value = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(estimate.belowCent ? 0.01 : estimate.amount);
  const label = sample
    ? estimate.belowCent
      ? "< {value} USD · sample balance"
      : "≈ {value} USD · sample balance"
    : estimate.belowCent
      ? "< {value} USD"
      : "≈ {value} USD";
  return (
    <div className={className}>
      <span>{tr(label, { value })}</span>
      <Tooltip>
        <TooltipTrigger
          aria-label={tr("About USD estimate")}
          className={styles.info}
          type="button"
        >
          <InfoCircle aria-hidden="true" size={15} />
        </TooltipTrigger>
        <TooltipContent className={styles.tooltip}>
          <p>{tr("Approximate USD value at MoonPie’s reference rate.")}</p>
          <p>
            {tr("Retrieved at {time}. Market timestamp unavailable.", {
              time: new Intl.DateTimeFormat(locale, {
                hour: "numeric",
                minute: "2-digit",
              }).format(rate.fetchedAt),
            })}
          </p>
          <p>{tr("This is an estimate, not a USDT or swap quote.")}</p>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
