"use client";

import { InfoCircle } from "@solar-icons/react-perf/category/ui/BoldDuotone";
import { useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import type { Token } from "@/constants/types";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { tokenChainKey } from "@/lib/token-chains";
import type { DemoTokenDetails } from "@/lib/token-detail-data";
import { demoTokenHolders } from "@/lib/token-discussion-demo";
import styles from "./token-launch-badge.module.css";

/** Launch allocation and the creator's current public holding have separate sources. */
export function TokenLaunchBadge({
  token,
  launch,
}: {
  token: Token;
  launch: DemoTokenDetails["launch"];
}) {
  const { t: tr } = useLocale();

  const [open, setOpen] = useState(false);
  const market = useMarketDemo();
  const key = tokenChainKey(token);
  const holders = open
    ? demoTokenHolders(token, market.pools[key], market.holderLedgers[key])
    : undefined;
  const creator = holders?.rows.find(
    (row) =>
      row.creator === true &&
      row.kind === "dev" &&
      row.address.toLowerCase() === token.owner.toLowerCase(),
  );
  const quick = launch.mode === "quick";
  const label = quick ? "Quick launch" : "Structured launch";
  const share = creator
    ? creator.percentage > 0 && creator.percentage < 0.01
      ? "<0.01%"
      : `${creator.percentage.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`
    : undefined;
  return (
    <div className={styles.group}>
      <span
        className={`${styles.badge} ${quick ? styles.quick : styles.structured}`}
      >
        {tr(label)}
      </span>
      <ResponsivePanel
        className={styles.panel}
        headerClassName={styles.header}
        onOpenChange={setOpen}
        open={open}
        title={tr("Launch details")}
        trigger={
          <button
            aria-label={
              quick
                ? tr("About quick launch and Dev holdings")
                : tr("About structured launch and Dev holdings")
            }
            className={styles.info}
            type="button"
          >
            <InfoCircle aria-hidden="true" size={18} />
          </button>
        }
      >
        <div className={styles.content}>
          <p className={styles.description}>
            {quick
              ? tr("Quick launch starts without a reserved creator allocation.")
              : tr("Structured launch sets a creator allocation at launch.")}
          </p>
          <dl className={styles.details}>
            <div>
              <dt>{tr("Launch type")}</dt>
              <dd>{tr(label)}</dd>
            </div>
            <div>
              <dt>{tr("Dev holding now")}</dt>
              <dd>
                {creator ? (
                  <AnimatedNumber
                    value={`${formatTokenQuantity(creator.quantity)} ${token.symbol}`}
                  />
                ) : (
                  tr("Unavailable")
                )}
              </dd>
            </div>
            <div>
              <dt>{tr("Share of total supply")}</dt>
              <dd>
                {share ? <AnimatedNumber value={share} /> : tr("Unavailable")}
              </dd>
            </div>
            <div>
              <dt>{tr("Creator allocation at launch")}</dt>
              <dd>
                {launch.creatorAllocationPercent}% ·{" "}
                {formatTokenQuantity(launch.creatorAllocationQuantity)}{" "}
                {token.symbol}
              </dd>
            </div>
          </dl>
          <p className={styles.note}>
            {tr(
              "Current Dev holdings are separate from the allocation set at launch.",
            )}
            {creator
              ? tr(" Holding data comes from the public demo ledger.")
              : tr(
                  " Current Dev holding data is not available for this token.",
                )}
          </p>
        </div>
      </ResponsivePanel>
    </div>
  );
}
