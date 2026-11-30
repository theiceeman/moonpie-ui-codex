"use client";
import { useLocale } from "@/components/layout/locale-provider";

import { AnimatedNumber } from "@/components/ui/animated-number";
import { LoadingRegion } from "@/components/ui/page-loading";
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { TokenPrice } from "@/components/ui/token-price";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { createMarketPool } from "@/features/demo/market-economics-demo";
import { TokenChainIcon } from "@/features/explore/token-chain-badge";
import { tokenDemoMetrics } from "@/features/explore/token-metrics-demo";
import { bridgeAmountFromUnits } from "@/lib/bridge-amount";
import { LAUNCHPAD_BONDING_DEMO_TOKEN_KEY } from "@/lib/launchpad-dex-demo";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { getTokenChain, TOKEN_CHAINS, tokenChainKey } from "@/lib/token-chains";
import { tokenDetailPresentation } from "@/lib/token-detail-presentation";
import { demoTokenTop10Allocation } from "@/lib/token-discussion-demo";
import { testnetIndexedTokenStatistics } from "@/lib/token-testnet-data";
import { formatPrice } from "@/lib/utils";
import { useTokenData } from "./token-data-provider";
import styles from "./token-detail.module.css";
import { TokenLaunchBadge } from "./token-launch-badge";

export default function TokenProgress({ token }: { token: Token }) {
  const { t: tr, locale } = useLocale();

  const market = useMarketDemo();
  const real = useTokenData();
  const actualStats = testnetIndexedTokenStatistics(token, real.data);
  const chain = getTokenChain(token);
  const pool = token.testnet ? undefined : market.pools[tokenChainKey(token)];
  const details = tokenDetailPresentation(token, pool);
  const curve =
    pool ??
    (!token.testnet && details?.priceUsdExact
      ? createMarketPool(token.marketCap, token.bonded)
      : undefined);
  const liveCurve = actualStats?.curve;
  const target = token.testnet
    ? liveCurve?.targetUsd
    : curve && Number(curve.goalCents) / 100;
  const raised = token.testnet
    ? liveCurve?.fundingUsd
    : curve && Number(curve.raisedCents) / 100;
  const usd = (amount: number | undefined) =>
    amount === undefined
      ? tr("Unavailable")
      : formatPrice(amount, { maximumFractionDigits: 2 });
  const quantity = (amount: string | undefined) => {
    const formatted =
      amount === undefined
        ? undefined
        : formatTokenQuantity(
            amount,
            real.data?.decimals ?? token.testnet?.decimals,
          );
    return formatted === undefined
      ? tr("Unavailable")
      : `${formatted} ${token.symbol}`;
  };
  const top10 = token.testnet
    ? actualStats?.knownTop10WalletsPercent
    : demoTokenTop10Allocation(
        token,
        pool,
        market.holderLedgers[tokenChainKey(token)],
      );
  const ath = token.testnet
    ? actualStats?.allTimePriceHigh?.priceUsd
    : tokenDemoMetrics(token).athMarketCap;
  const comparison = token.testnet ? actualStats?.priceUsd : token.marketCap;
  const athProgress =
    ath &&
    Number.isFinite(ath) &&
    ath > 0 &&
    comparison !== undefined &&
    Number.isFinite(comparison) &&
    comparison >= 0
      ? Math.min(100, (comparison / ath) * 100)
      : undefined;
  const currentBonded = token.testnet
    ? liveCurve?.graduated
      ? 100
      : liveCurve?.fundingProgress
    : token.bonded;
  const bonded =
    currentBonded !== undefined && Number.isFinite(currentBonded)
      ? Math.min(
          token.testnet &&
            !liveCurve?.graduated &&
            !liveCurve?.fundingTargetReached
            ? 99.99
            : 100,
          Math.max(0, currentBonded),
        )
      : undefined;
  const completed = token.testnet
    ? liveCurve?.graduated || liveCurve?.fundingTargetReached === true
    : bonded === 100;
  let curveStatus: string | undefined;
  if (liveCurve?.graduated) {
    curveStatus = tr("The completed curve enters liquidity migration.");
  } else if (liveCurve?.fundingProgress === undefined) {
    curveStatus = tr("Bonding curve status unavailable.");
  }
  if (token.testnet && real.pending.detail && !real.data) {
    return (
      <LoadingRegion
        className={styles.progressCard}
        label="Loading bonding curve"
      >
        <Skeleton className="mb-4 h-5 w-24" />
        <div className={styles.panelHead}>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-5 w-12" />
        </div>
        <Skeleton className={styles.track} />
        <Skeleton className="mt-4 h-4 w-full" />
        <dl className={styles.panelRows}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
            <div key={row}>
              <dt>
                <Skeleton className="h-4 w-28" />
              </dt>
              <dd>
                <Skeleton className="h-4 w-16" />
              </dd>
            </div>
          ))}
        </dl>
      </LoadingRegion>
    );
  }
  return (
    <section aria-label={tr("Bonding curve")} className={styles.progressCard}>
      {chain && (
        <div className={styles.progressMeta}>
          <span>
            <TokenChainIcon chain={chain} size={20} />
            {TOKEN_CHAINS[chain].name}
          </span>
          {details?.launch && (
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
              {tr(
                token.testnet && !liveCurve?.graduated
                  ? "Curve funding progress"
                  : "Bonding curve",
              )}
            </ProgressLabel>
          </h2>
          {bonded === undefined ? (
            <span>{token.testnet ? tr("Unavailable") : "—"}</span>
          ) : (
            <ProgressValue>
              {() => (
                <AnimatedNumber
                  value={
                    token.testnet && bonded > 0 && bonded < 0.01
                      ? `<${new Intl.NumberFormat(locale).format(0.01)}%`
                      : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(bonded)}%`
                  }
                />
              )}
            </ProgressValue>
          )}
        </div>
        <ProgressTrack className={styles.track}>
          <ProgressIndicator
            className={styles.fill}
            data-complete={completed || undefined}
          />
        </ProgressTrack>
      </Progress>
      <p className={styles.panelCopy}>
        {token.testnet ? (
          <>
            {curveStatus}
            {!liveCurve?.graduated && !liveCurve?.fundingTargetReached && (
              <>
                {curveStatus ? " " : null}
                {target === undefined
                  ? tr(
                      "The curve completes when funding reaches its target or the sellable supply runs out.",
                    )
                  : tr(
                      "The curve completes at {value0} in funding or when the available bonding supply sells out.",
                      { value0: usd(target) },
                    )}
              </>
            )}
          </>
        ) : target === undefined ? (
          tr("The funding target is set when this token’s market opens.")
        ) : (
          <>
            {bonded === 100
              ? tr("Curve target reached. ")
              : tr(
                  "At {value0} in curve funding, this token completes its bonding curve. ",
                  { value0: usd(target) },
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
            {details?.launch
              ? `${details.launch.creatorAllocationPercent}% · ${formatTokenQuantity(details.launch.creatorAllocationQuantity)} ${token.symbol}`
              : "—"}
          </dd>
        </div>
        <div>
          <dt>
            {token.testnet ? (
              <Tooltip>
                <TooltipTrigger render={<span />}>
                  {tr("Known top 10 wallets")}
                </TooltipTrigger>
                <TooltipContent>
                  {tr(
                    "Share held by the ten largest wallets in the available holder records.",
                  )}
                </TooltipContent>
              </Tooltip>
            ) : (
              tr("Top 10 wallets")
            )}
          </dt>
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
        {token.testnet && (
          <>
            <div>
              <dt>{tr("Total-supply valuation")}</dt>
              <dd>
                <AnimatedNumber value={usd(actualStats?.valuationUsd)} />
              </dd>
            </div>
            <div>
              <dt>{tr("Circulating market cap")}</dt>
              <dd>
                <AnimatedNumber value={usd(actualStats?.marketCapUsd)} />
              </dd>
            </div>
            <div>
              <dt>{tr("Circulating supply")}</dt>
              <dd>{quantity(actualStats?.circulatingSupply)}</dd>
            </div>
            {actualStats?.curveTokenBalance !== undefined && (
              <div>
                <dt>{tr("Tokens on curve")}</dt>
                <dd>{quantity(actualStats.curveTokenBalance)}</dd>
              </div>
            )}
            <div>
              <dt>
                <Tooltip>
                  <TooltipTrigger render={<span />}>
                    {tr("Curve funding")}
                  </TooltipTrigger>
                  <TooltipContent>
                    {tr(
                      "USD value of the payment balance recorded by the curve.",
                    )}
                  </TooltipContent>
                </Tooltip>
              </dt>
              <dd>
                {raised === undefined && target === undefined ? (
                  tr("Unavailable")
                ) : (
                  <>
                    <AnimatedNumber value={usd(raised)} /> / {usd(target)}
                  </>
                )}
              </dd>
            </div>
          </>
        )}
        {!token.testnet && target !== undefined && raised !== undefined && (
          <div>
            <dt>{tr("Curve funding")}</dt>
            <dd>
              <AnimatedNumber value={usd(raised)} /> / {usd(target)}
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
              <ProgressLabel>
                {tr(token.testnet ? "Token price" : "Market cap")}
              </ProgressLabel>
              <span>{token.testnet ? tr("All-time high") : "ATH"}</span>
            </div>
            <div className={styles.athValues}>
              <span>
                {token.testnet ? (
                  <TokenPrice
                    value={
                      comparison === undefined ? undefined : String(comparison)
                    }
                  />
                ) : (
                  <AnimatedNumber
                    value={formatPrice(token.marketCap, {
                      maximumFractionDigits: 2,
                    })}
                  />
                )}
              </span>
              <span>
                {token.testnet ? (
                  <TokenPrice value={String(ath)} />
                ) : (
                  <AnimatedNumber
                    value={formatPrice(ath, { maximumFractionDigits: 2 })}
                  />
                )}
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
