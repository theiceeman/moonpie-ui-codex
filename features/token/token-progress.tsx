"use client";
import { useLocale } from "@/components/layout/locale-provider";

import { AnimatedNumber } from "@/components/ui/animated-number";

import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@/components/ui/progress";
import type { Token } from "@/constants/types";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { createMarketPool } from "@/features/demo/market-economics-demo";
import { TokenChainIcon } from "@/features/explore/token-chain-badge";
import { tokenDemoMetrics } from "@/features/explore/token-metrics-demo";
import { bridgeAmountFromUnits } from "@/lib/bridge-amount";
import { LAUNCHPAD_BONDING_DEMO_TOKEN_KEY } from "@/lib/launchpad-dex-demo";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { getTokenChain, TOKEN_CHAINS, tokenChainKey } from "@/lib/token-chains";
import { demoTokenDetails } from "@/lib/token-detail-data";
import { demoTokenTop10Allocation } from "@/lib/token-discussion-demo";
import { formatPrice } from "@/lib/utils";
import styles from "./token-detail.module.css";
import { TokenLaunchBadge } from "./token-launch-badge";

export default function TokenProgress({ token }: { token: Token }) {
  const { t: tr, locale } = useLocale();

  const market = useMarketDemo();
  const chain = getTokenChain(token);
  const pool = market.pools[tokenChainKey(token)];
  const details = demoTokenDetails(token, pool);
  const curve =
    pool ??
    (details?.priceUsdExact
      ? createMarketPool(token.marketCap, token.bonded)
      : undefined);
  const target = curve ? Number(curve.goalCents) / 100 : undefined;
  const raised = curve ? Number(curve.raisedCents) / 100 : undefined;
  const top10 = demoTokenTop10Allocation(
    token,
    pool,
    market.holderLedgers[tokenChainKey(token)],
  );
  const ath = tokenDemoMetrics(token).athMarketCap;
  const athProgress =
    ath && Number.isFinite(ath) && ath > 0 && token.marketCap >= 0
      ? Math.min(100, (token.marketCap / ath) * 100)
      : undefined;
  const bonded = Number.isFinite(token.bonded)
    ? Math.min(100, Math.max(0, token.bonded))
    : undefined;
  return (
    <section aria-label={tr("Bonding curve")} className={styles.progressCard}>
      {chain && (
        <div className={styles.progressMeta}>
          <span>
            <TokenChainIcon chain={chain} size={20} />
            {TOKEN_CHAINS[chain].name}
          </span>
          {details && (
            <TokenLaunchBadge
              key={tokenChainKey(token)}
              launch={details.launch}
              token={token}
            />
          )}
        </div>
      )}
      <Progress value={bonded ?? null}>
        <div className={styles.panelHead}>
          <h2>
            <ProgressLabel render={<span />}>
              {tr("Bonding curve")}
            </ProgressLabel>
          </h2>
          {bonded === undefined ? (
            <span>—</span>
          ) : (
            <ProgressValue>
              {() => (
                <AnimatedNumber
                  value={`${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(bonded)}%`}
                />
              )}
            </ProgressValue>
          )}
        </div>
        <ProgressTrack className={styles.track}>
          <ProgressIndicator
            className={styles.fill}
            data-complete={bonded === 100 || undefined}
          />
        </ProgressTrack>
      </Progress>
      <p className={styles.panelCopy}>
        {target === undefined ? (
          tr("The funding target is set when this token’s market opens.")
        ) : (
          <>
            {bonded === 100
              ? tr("Curve target reached. ")
              : tr(
                  "At {value0} in curve funding, this token completes its bonding curve. ",
                  { value0: formatPrice(target, { maximumFractionDigits: 2 }) },
                )}
            {market.bondingDemo &&
            tokenChainKey(token) === LAUNCHPAD_BONDING_DEMO_TOKEN_KEY
              ? tr(
                  "Core launchpad liquidity stays protected. Additional user positions remain separate.",
                )
              : details?.chain === "assetchain"
                ? tr(
                    "Liquidity then migrates to Asset Chain DEX, where the liquidity tokens are burned.",
                  )
                : tr("The completed curve enters liquidity migration.")}
          </>
        )}
      </p>
      <dl className={styles.panelRows}>
        <div>
          <dt>{tr("Creator allocation")}</dt>
          <dd>
            {details
              ? `${details.launch.creatorAllocationPercent}% · ${formatTokenQuantity(details.launch.creatorAllocationQuantity)} ${token.symbol}`
              : "—"}
          </dd>
        </div>
        <div>
          <dt>{tr("Top 10 wallets")}</dt>
          <dd>
            <AnimatedNumber
              value={
                top10 === undefined
                  ? "—"
                  : `${top10.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`
              }
            />
          </dd>
        </div>
        {target !== undefined && raised !== undefined && (
          <div>
            <dt>{tr("Curve funding")}</dt>
            <dd>
              <AnimatedNumber
                value={formatPrice(raised, { maximumFractionDigits: 2 })}
              />{" "}
              / {formatPrice(target, { maximumFractionDigits: 2 })}
            </dd>
          </div>
        )}
        {curve && (
          <div>
            <dt>
              {bonded === 100
                ? tr("Pool token reserve")
                : tr("Tokens on curve")}
            </dt>
            <dd>
              <AnimatedNumber
                value={
                  formatTokenQuantity(
                    bridgeAmountFromUnits(BigInt(curve.tokenReserveUnits), 18),
                  ) ?? "—"
                }
              />{" "}
              {token.symbol}
            </dd>
          </div>
        )}
      </dl>
      {athProgress !== undefined && ath !== undefined && (
        <div className={styles.athProgress}>
          <Progress value={athProgress}>
            <div className={styles.athHead}>
              <ProgressLabel>{tr("Market cap")}</ProgressLabel>
              <span>ATH</span>
            </div>
            <div className={styles.athValues}>
              <span>
                <AnimatedNumber
                  value={formatPrice(token.marketCap, {
                    maximumFractionDigits: 2,
                  })}
                />
              </span>
              <span>
                <AnimatedNumber
                  value={formatPrice(ath, { maximumFractionDigits: 2 })}
                />
              </span>
            </div>
            <ProgressTrack className={styles.track}>
              <ProgressIndicator className={styles.fill} />
            </ProgressTrack>
          </Progress>
        </div>
      )}
    </section>
  );
}
