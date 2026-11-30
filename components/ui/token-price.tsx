"use client";

import { useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { formatTokenPrice } from "@/lib/token-price-format";
import { cn } from "@/lib/utils";
import { AnimatedNumber } from "./animated-number";
import styles from "./token-price.module.css";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

type TokenPriceProps = {
  value: number | string | undefined;
  currency?: string | null;
  suffix?: string;
  locale?: string;
  className?: string;
  animate?: boolean;
};

/** Compact zero counts are presentation only; the full source value stays readable. */
export function TokenPrice({
  value,
  currency,
  suffix,
  locale,
  className,
  animate = true,
}: TokenPriceProps) {
  const { t } = useLocale();
  const price = formatTokenPrice(value, { currency, locale });
  const unit = suffix ? ` ${suffix}` : "";
  if (price.display === "—")
    return (
      <span className={className}>
        <span aria-hidden="true">—{unit}</span>
        <span className="sr-only">{t("Price unavailable")}</span>
      </span>
    );

  return price.compact ? (
    <CompactPrice
      accessible={`${price.accessible}${unit}`}
      animate={animate}
      className={className}
      display={`${price.display}${unit}`}
      full={`${price.full}${unit}`}
      locale={locale}
    />
  ) : (
    <span className={className}>
      <AnimatedNumber
        disabled={!animate}
        locale={locale}
        value={`${price.display}${unit}`}
      />
    </span>
  );
}

function CompactPrice({
  accessible,
  className,
  display,
  full,
  locale,
  animate,
}: {
  accessible: string;
  className?: string;
  display: string;
  full: string;
  locale?: string;
  animate: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip onOpenChange={setOpen} open={open}>
      <TooltipTrigger
        aria-label={accessible}
        className={cn(styles.trigger, className)}
        closeOnClick={false}
        onClick={() => setOpen(true)}
        render={<button type="button" />}
      >
        <AnimatedNumber disabled={!animate} locale={locale} value={display} />
      </TooltipTrigger>
      <TooltipContent className={styles.full}>
        <AnimatedNumber disabled={!animate} locale={locale} value={full} />
      </TooltipContent>
    </Tooltip>
  );
}
