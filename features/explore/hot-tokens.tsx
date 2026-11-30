"use client";

import { Fire } from "@solar-icons/react-perf/BoldDuotone";
import { useSearchParams } from "next/navigation";
import ImageComponent from "@/components/image-component";
import {
  CarouselEdgeControls,
  carouselEdgeStyles,
} from "@/components/layout/carousel-edge-controls";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { useGentleCarousel } from "@/components/layout/use-gentle-carousel";
import { LoadingRegion } from "@/components/ui/page-loading";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useTestnetMarkets } from "@/features/execution/testnet-market-provider";
import { tokenHref } from "@/lib/record-identity";
import {
  filterTokensByChain,
  tokenChainKey,
  tokenChainSelectionFromQuery,
} from "@/lib/token-chains";
import AnimatedTokenValue from "./animated-token-value";
import { useChainSelection } from "./chain-selection-provider";
import { ExploreHotSkeleton } from "./explore-loading";
import { rankHotTokens } from "./hot-token-ranking";
import styles from "./hot-tokens.module.css";
import { TokenChainBadge } from "./token-chain-badge";
import TokenChangeBadge from "./token-change-badge";
import { tokenDemoMetrics } from "./token-metrics-demo";
import TokenSparkline from "./token-sparkline";

function HotCarousel({ records }: { records: Token[] }) {
  const { locale, t } = useLocale();
  const {
    manual,
    edges,
    move,
    controlFocusProps,
    trackRef,
    firstListRef,
    viewportRef,
    hoverProps,
    focusProps,
    dragProps,
  } = useGentleCarousel(24, { animateReorder: true });
  const usd = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  });
  function slides(copy = false) {
    return (
      <ul
        aria-label={copy ? undefined : t("Top 10 hot tokens")}
        className={styles.list}
        ref={copy ? undefined : firstListRef}
      >
        {records.map((token, index) => {
          const rank = index + 1;
          const cap = token.testnet
            ? token.testnet.valuationUsd
            : token.marketCap;
          const marketCap =
            cap !== undefined && Number.isFinite(cap) ? usd.format(cap) : "—";
          const volume = token.testnet
            ? token.testnet.volume24hUsd
            : tokenDemoMetrics(token).volume24h;
          const volumeLabel = volume === undefined ? "—" : usd.format(volume);
          return (
            <li
              data-carousel-key={tokenChainKey(token)}
              key={tokenChainKey(token)}
            >
              <Link
                aria-label={`${rank}. ${token.name} (${token.symbol}), ${t("Market cap")}: ${marketCap}, ${t("24h volume")}: ${volumeLabel}`}
                className={styles.card}
                data-carousel-item
                data-token-card
                data-token-link
                href={tokenHref(token)}
                prefetch={false}
              >
                <span className={styles.artwork} data-token-card>
                  <span className={styles.imageSurface}>
                    <ImageComponent
                      alt=""
                      className={styles.image}
                      src={token.image}
                    />

                    <span className={styles.rank}>#{rank}</span>
                    <TokenSparkline overlay token={token} wide />
                  </span>
                  <TokenChainBadge
                    className={styles.chain}
                    size={16}
                    token={token}
                  />
                </span>
                <span className={styles.details}>
                  <span className={styles.name}>{token.name}</span>
                  <span className={styles.symbol}>{token.symbol}</span>
                  <span className={styles.metrics}>
                    <span className={styles.marketCap}>
                      <span className={styles.metricLabel}>{t("MC")}</span>
                      <span className={styles.marketValue}>
                        <strong>
                          <AnimatedTokenValue value={marketCap} />
                        </strong>
                        <TokenChangeBadge token={token} />
                      </span>
                    </span>
                    <span className={styles.volume}>
                      <span className={styles.metricLabel}>{t("VOL")}</span>
                      <strong>
                        <AnimatedTokenValue value={volumeLabel} />
                      </strong>
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <section
      aria-label={t("Hot tokens")}
      className="w-full min-w-0"
      {...hoverProps}
    >
      <div className={styles.heading}>
        <Fire aria-hidden="true" className="size-5 text-primary" />
        <h2>{t("Hot tokens")}</h2>
        <span>{t("Top 10 · 24h volume")}</span>
      </div>
      <div className={carouselEdgeStyles.frame}>
        <div
          className={styles.slider}
          data-manual={manual || undefined}
          ref={viewportRef}
          {...focusProps}
          {...dragProps}
        >
          <div className={styles.track} ref={trackRef}>
            {slides()}
            <div aria-hidden="true" className={styles.copy} inert>
              {slides(true)}
            </div>
          </div>
        </div>
        <CarouselEdgeControls
          {...edges}
          {...controlFocusProps}
          move={move}
          nextLabel={t("Next hot tokens")}
          previousLabel={t("Previous hot tokens")}
        />
      </div>
    </section>
  );
}

export default function HotTokens() {
  const executionMode = useExecutionMode();
  const params = useSearchParams();
  const { createdTokens } = useLaunchpadDemo();
  const market = useMarketDemo();
  const real = useTestnetMarkets();
  const selection = useChainSelection();
  const chain =
    tokenChainSelectionFromQuery(params.get("chain")) ?? selection.chain;
  const tokens = filterTokensByChain(
    executionMode === "testnet"
      ? real.tokens
      : executionMode === "demo"
        ? [...createdTokens, ...market.tokens]
        : [],
    chain,
  );
  const records = rankHotTokens(tokens, 10, (token) =>
    token.testnet
      ? token.testnet.volume24hUsd
      : tokenDemoMetrics(token).volume24h,
  );
  const feeds =
    chain === "all" ? Object.values(real.feeds) : [real.feeds[chain]];
  const pending =
    executionMode === "testnet" &&
    feeds.some((feed) => feed.status === "loading" || feed.status === "idle");
  if (records.length)
    return <HotCarousel key={`${executionMode}:${chain}`} records={records} />;
  if (pending)
    return (
      <LoadingRegion label="Loading token markets">
        <ExploreHotSkeleton />
      </LoadingRegion>
    );
  return null;
}
