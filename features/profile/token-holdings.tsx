"use client";

import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TokenChainBadge,
  TokenChainIcon,
} from "@/features/explore/token-chain-badge";
import { accountPortfolioDisplay } from "@/lib/account-portfolio";
import {
  type ProfileHolding,
  profileHoldingDisplay,
} from "@/lib/profile-portfolio";
import { tokenHref } from "@/lib/record-identity";
import type { TestnetPortfolioHolding } from "@/lib/testnet/portfolio";
import type { TestnetPortfolioHistory } from "@/lib/testnet/portfolio-history";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { formatPrice } from "@/lib/utils";
import { ProfileSparkline } from "./profile-sparkline";
import styles from "./profile-workspace.module.css";
import type { TestnetProfileHolding } from "./testnet-profile-data";

type HoldingRow = {
  key: string;
  holding?: ProfileHolding;
  asset?: TestnetProfileHolding;
  listed?: TestnetPortfolioHolding;
};

export default function TokenHoldings({
  holdings,
  source,
  observed,
  listed,
  performance,
  historyPending = false,
}: {
  holdings?: readonly ProfileHolding[];
  source: "demo" | "live";
  observed?: readonly TestnetProfileHolding[];
  listed?: readonly TestnetPortfolioHolding[];
  performance?: TestnetPortfolioHistory["holdings"];
  historyPending?: boolean;
}) {
  const { t: tr } = useLocale();
  const rows: HoldingRow[] =
    listed?.map((holding) => ({ key: holding.key, listed: holding })) ??
    observed?.map((asset) => ({
      key: asset.key,
      asset,
    })) ??
    (holdings ?? []).map((holding) => ({
      key: `${holding.chain}:${holding.token.id}`,
      holding,
    }));

  return (
    <table className={`${styles.holdings} ${styles.positionsTable}`}>
      <caption className="sr-only">
        {tr("Wallet holdings, values and 24h P&L on the selected chain")}
      </caption>
      <thead>
        <tr>
          <th scope="col">{tr("Token")}</th>
          <th scope="col">{tr("Holdings")}</th>
          <th scope="col">{tr("Value")}</th>
          <th scope="col">{tr("24h P&L")}</th>
          <th scope="col">{tr("24h value")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, holding, asset, listed }) => {
          const token = holding?.token ?? listed?.token;
          const actual = listed ? performance?.[listed.key] : undefined;
          const pnl =
            listed?.valueUsd !== undefined
              ? accountPortfolioDisplay({
                  source: "live",
                  totalUsd: listed.valueUsd,
                  performance24h: actual,
                })
              : profileHoldingDisplay(holding, source);
          const identity = (
            <>
              <span className={styles.tokenArt}>
                <ImageComponent
                  alt=""
                  className={styles.tokenImage}
                  height={44}
                  src={token?.image ?? asset?.image}
                  width={44}
                />
                {token ? (
                  <TokenChainBadge
                    className={styles.tokenChain}
                    size={18}
                    token={token}
                  />
                ) : asset ? (
                  <TokenChainIcon
                    chain={asset.chain}
                    className={styles.tokenChain}
                    size={18}
                  />
                ) : null}
              </span>
              <span className={styles.tokenIdentity}>
                <span className={styles.tokenName}>
                  {token?.name ?? asset?.name}
                </span>
                <span className={styles.tokenSymbol}>
                  {token ? `$${token.symbol}` : (asset?.symbol ?? "—")}
                </span>
              </span>
            </>
          );
          return (
            <tr key={key}>
              <td className={styles.positionToken}>
                {token ? (
                  <Link className={styles.token} href={tokenHref(token)}>
                    {identity}
                  </Link>
                ) : (
                  <a
                    className={styles.token}
                    href={asset?.explorerHref}
                    rel="noopener noreferrer"
                    target="_blank"
                    title={asset?.explorerTitle}
                  >
                    {identity}
                  </a>
                )}
              </td>
              <td className={styles.positionQuantity}>
                <span className={styles.mobileLabel}>{tr("Holdings")}</span>
                <span
                  className={styles.quantity}
                  data-exact={asset ? true : undefined}
                >
                  {asset?.loading ? (
                    <Skeleton className="h-4 w-24 rounded-full" />
                  ) : (
                    <AnimatedNumber
                      value={
                        asset
                          ? (asset.quantity ?? "—")
                          : (formatTokenQuantity(
                              holding?.quantity ?? listed?.quantity ?? "",
                            ) ?? "—")
                      }
                    />
                  )}
                </span>
                <span className={styles.quantitySymbol}>
                  {token?.symbol ?? asset?.symbol}
                </span>
              </td>
              <td className={styles.positionValue}>
                <span className={styles.mobileLabel}>{tr("Value")}</span>
                <AnimatedNumber
                  value={
                    listed
                      ? (accountPortfolioDisplay(
                          listed.valueUsd === undefined
                            ? undefined
                            : { source: "live", totalUsd: listed.valueUsd },
                        )?.total ?? "—")
                      : holding
                        ? formatPrice(holding.valueUsd, {
                            notation: "standard",
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : "—"
                  }
                />
              </td>
              <td
                aria-busy={historyPending || undefined}
                className={styles.positionPnl}
              >
                {historyPending ? (
                  <Skeleton className="h-4 w-20 rounded-full" />
                ) : (
                  <span className={styles.pnl} data-direction={pnl?.direction}>
                    <AnimatedNumber
                      className={styles.pnlAmount}
                      value={pnl?.pnl ?? "—"}
                    />

                    <span
                      data-flat={
                        (pnl?.direction === "neutral" &&
                          pnl.percentage !== undefined) ||
                        undefined
                      }
                    >
                      <AnimatedNumber
                        value={
                          pnl?.direction === "neutral" &&
                          pnl.percentage !== undefined
                            ? "0%"
                            : (pnl?.percentage ?? "")
                        }
                      />
                    </span>
                  </span>
                )}
                <span className={styles.mobileLabel}>{tr("24h P&L")}</span>
              </td>
              <td
                aria-busy={historyPending || undefined}
                className={styles.positionChart}
              >
                {historyPending ? (
                  <Skeleton className="h-11 rounded-2xl" />
                ) : (
                  <ProfileSparkline
                    direction={pnl?.direction}
                    history={
                      actual && listed?.valueUsd !== undefined
                        ? [
                            { step: 0, valueUsd: actual.previousUsd },
                            { step: 1, valueUsd: actual.currentUsd },
                          ]
                        : undefined
                    }
                    holding={holding}
                    name={token?.name ?? asset?.name}
                  />
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
