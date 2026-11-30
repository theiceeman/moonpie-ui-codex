"use client";

import {
  ArrowRightUp,
  Copy,
  Share,
  TransferHorizontal,
  VerifiedCheck,
} from "@solar-icons/react-perf/BoldDuotone";
import { useState } from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { FadedDivider } from "@/components/ui/faded-divider";
import { useToast } from "@/components/ui/toast";
import { TokenPrice } from "@/components/ui/token-price";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { TokenChainBadge } from "@/features/explore/token-chain-badge";
import TokenChangeBadge from "@/features/explore/token-change-badge";
import TokenFavoriteButton from "@/features/explore/token-favorite-button";
import { tokenDemoMetrics } from "@/features/explore/token-metrics-demo";
import { tokenChainKey } from "@/lib/token-chains";
import { demoTokenDetails } from "@/lib/token-detail-data";
import { demoTokenHoldersCount } from "@/lib/token-discussion-demo";
import { formatNumber, formatPrice } from "@/lib/utils";
import styles from "./token-detail.module.css";
import type { TokenChartMetric } from "./token-market-chart";
import { TokenShareDialog } from "./token-share-dialog";

export default function TokenOverview({
  token,
  metric,
  onMetricChange,
}: {
  token: Token;
  metric: TokenChartMetric;
  onMetricChange: (metric: TokenChartMetric) => void;
}) {
  const { t: tr } = useLocale();

  const [shareOpen, setShareOpen] = useState(false);
  const { toast } = useToast();
  const market = useMarketDemo();
  const details = demoTokenDetails(token, market.pools[tokenChainKey(token)]);
  const metrics = tokenDemoMetrics(token);
  const holders = demoTokenHoldersCount(
    token,
    market.pools[tokenChainKey(token)],
    market.holderLedgers[tokenChainKey(token)],
  );
  const metricLabel = tr(metric === "price" ? "Token price" : "Market cap");
  const metricValue =
    metric === "price" ? (
      <TokenPrice value={details?.priceUsdExact} />
    ) : Number.isFinite(token.marketCap) && token.marketCap >= 0 ? (
      <AnimatedNumber
        value={formatPrice(token.marketCap, { maximumFractionDigits: 2 })}
      />
    ) : (
      "—"
    );

  const stats = [
    {
      label: "All-time high",
      value:
        metrics.athMarketCap === undefined
          ? "—"
          : formatPrice(metrics.athMarketCap, { maximumFractionDigits: 2 }),
    },
    {
      label: "24h volume",
      value:
        metrics.volume24h === undefined
          ? "—"
          : formatPrice(metrics.volume24h, { maximumFractionDigits: 2 }),
    },
    {
      label: "Holders",
      value:
        holders === undefined
          ? "—"
          : formatNumber(holders, { maximumFractionDigits: 0 }),
    },
    {
      label: "Transactions",
      value:
        metrics.transactions === undefined
          ? "—"
          : formatNumber(metrics.transactions, { maximumFractionDigits: 0 }),
    },
  ];

  return (
    <section aria-label={tr("Token overview")} className={styles.overviewCard}>
      <div className={styles.identityTop}>
        <div className={styles.identityGroup}>
          <div className={styles.tokenThumbnail}>
            <ImageComponent
              alt={token.name}
              className={styles.tokenArt}
              critical
              height={64}
              src={token.image}
              width={64}
            />

            <TokenChainBadge
              className={styles.thumbnailChain}
              size={22}
              token={token}
            />
          </div>
          <div className={styles.identityText}>
            <div className={styles.tokenHeading}>
              <h1>{token.name}</h1>
              <span>{token.symbol}</span>
            </div>
          </div>
          <div className={styles.trustGroup}>
            {token.verified && (
              <span className={styles.verification} data-verified>
                <VerifiedCheck aria-hidden="true" size={17} />
                {tr(" Verified")}
              </span>
            )}
            {details ? (
              <div className={styles.contract}>
                <span>CA</span>
                <Tooltip>
                  <TooltipTrigger
                    aria-label={tr("Copy token contract address")}
                    className={styles.contractCopy}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          details.contractAddress,
                        );
                        toast({
                          title: "Contract address copied",
                          variant: "success",
                        });
                      } catch {
                        toast({
                          title: "Could not copy contract address",
                          variant: "error",
                        });
                      }
                    }}
                    render={<button type="button" />}
                  >
                    <span>
                      {details.contractAddress.slice(2, 6)}…
                      {details.contractAddress.slice(-4)}
                    </span>
                    <Copy aria-hidden="true" size={15} />
                  </TooltipTrigger>
                  <TooltipContent>{tr("Copy contract address")}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger
                    aria-label={tr("View token contract in explorer")}
                    className={styles.contractExplorer}
                    render={
                      <a
                        href={details.explorerHref}
                        rel="noopener noreferrer"
                        target="_blank"
                      />
                    }
                  >
                    <ArrowRightUp aria-hidden="true" size={17} />
                  </TooltipTrigger>
                  <TooltipContent>{tr("View contract")}</TooltipContent>
                </Tooltip>
              </div>
            ) : (
              <span className={styles.contract}>{tr("Contract —")}</span>
            )}
          </div>
        </div>
        <div className={styles.priceSummary}>
          <FadedDivider className={styles.overviewDivider} />
          <div className={styles.priceBand}>
            <button
              aria-label={
                metric === "price"
                  ? tr("Show market cap")
                  : tr("Show token price")
              }
              className={styles.priceUnit}
              onClick={() =>
                onMetricChange(metric === "price" ? "market-cap" : "price")
              }
              type="button"
            >
              {metricLabel}
              <TransferHorizontal aria-hidden="true" size={15} />
            </button>
            <p className={styles.tokenPrice}>{metricValue}</p>
          </div>
          <div className={styles.priceChange}>
            <TokenChangeBadge token={token} />
            <span>{tr("24h change")}</span>
          </div>
        </div>
        <div className={styles.actions}>
          <Button
            aria-label={tr("Share {value0}", { value0: token.name })}
            onClick={() => setShareOpen(true)}
            size="sm"
            variant="secondary"
          >
            <Share aria-hidden="true" size={16} />
            <span className={styles.shareLabel}>{tr("Share")}</span>
          </Button>
          <TokenFavoriteButton token={token} />
        </div>
      </div>
      <dl className={styles.metrics}>
        {stats.map((stat, index) => (
          <div className={styles.metric} key={stat.label}>
            {index > 0 && <FadedDivider className={styles.metricDivider} />}
            <dt>{tr(stat.label)}</dt>
            <dd>
              <AnimatedNumber value={stat.value} />
            </dd>
          </div>
        ))}
      </dl>
      <TokenShareDialog
        onOpenChange={setShareOpen}
        open={shareOpen}
        token={token}
      />
    </section>
  );
}
