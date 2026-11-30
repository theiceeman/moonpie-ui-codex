"use client";

import {
  ArrowLeftDown,
  ArrowRightUp,
} from "@solar-icons/react-perf/BoldDuotone";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import AnimatedTokenValue from "./animated-token-value";
import styles from "./explore.module.css";
import {
  type SampleTokenPeriod,
  sampleTokenChange,
  type TokenHistoryIdentity,
  tokenChangeDirection,
} from "./token-history-demo";

export default function TokenChangeBadge({
  token,
  period = "24h",
  overlay = false,
  observation,
}: {
  token: TokenHistoryIdentity;
  period?: SampleTokenPeriod;
  overlay?: boolean;
  observation?: { change?: number; label: string };
}) {
  const { locale, t } = useLocale();
  const { allowed } = useAnimationPreferences();
  const change = observation
    ? observation.change
    : period === "24h" && token.testnet?.priceChange24hPercent !== undefined
      ? token.testnet.priceChange24hPercent
      : sampleTokenChange(token, period);
  if (change === undefined || !Number.isFinite(change))
    return (
      <span
        aria-label={t("Not enough history")}
        className={`${styles.changeEmpty}${overlay ? ` ${styles.cardChange}` : ""}`}
        role="img"
      >
        —
      </span>
    );

  const direction = tokenChangeDirection(change);
  const DirectionIcon = change < 0 ? ArrowLeftDown : ArrowRightUp;
  const value = new Intl.NumberFormat(locale, {
    style: "percent",
    signDisplay: "exceptZero",
    ...(Math.abs(change) > 0 && Math.abs(change) < 0.01
      ? { maximumSignificantDigits: 2 }
      : { maximumFractionDigits: 2 }),
  }).format(change / 100);
  return (
    <span
      aria-label={`${t(token.testnet ? "Price" : "Sample token movement")}, ${observation?.label ?? period}: ${value}`}
      className={styles.change}
      data-direction={direction}
      data-overlay={overlay || undefined}
      data-updates={allowed("updates")}
      role="img"
    >
      {direction === "flat" ? null : (
        <DirectionIcon aria-hidden="true" size={12} />
      )}
      <AnimatedTokenValue value={value} />
    </span>
  );
}
