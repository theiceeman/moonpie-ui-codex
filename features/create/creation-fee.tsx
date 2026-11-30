"use client";

import { useLocale } from "@/components/layout/locale-provider";
import { formatBridgeBalance } from "@/lib/bridge-amount";
import styles from "./launch-review.module.css";

export function CreationFee({
  amount,
  symbol,
  loading,
}: {
  amount?: string | number;
  symbol?: string;
  loading?: boolean;
}) {
  const { t } = useLocale();
  if (amount === undefined) return loading ? t("Loading…") : "—";
  if (amount === 0 || /^0+(?:\.0+)?$/.test(String(amount)))
    return <span className={styles.free}>{t("Free").toUpperCase()}</span>;
  return `${formatBridgeBalance(String(amount))}${symbol ? ` ${symbol}` : ""}`;
}
