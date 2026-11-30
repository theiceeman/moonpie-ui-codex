"use client";

import { Tabs } from "@base-ui/react/tabs";
import {
  Bolt,
  Layers,
  List,
  Star,
  Stars,
  VerifiedCheck,
  Widget,
} from "@solar-icons/react-perf/BoldDuotone";
import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import { LoadingRegion } from "@/components/ui/page-loading";
import { tabTouchTargetClassName } from "@/components/ui/tab";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useTestnetMarkets } from "@/features/execution/testnet-market-provider";
import {
  filterTokensByChain,
  tokenChainKey,
  tokenChainSelectionFromQuery,
} from "@/lib/token-chains";
import {
  discoverTokens,
  type TokenFilter,
  tokenFilters,
  tokenSorts,
} from "@/lib/token-discovery";
import { useChainSelection } from "./chain-selection-provider";
import styles from "./explore.module.css";
import {
  ExploreChain,
  type ExploreDisplay,
  ExploreDisplaySettings,
  ExploreFilter,
} from "./explore-controls";
import { type ExploreRefinements, refineExploreTokens } from "./explore-data";
import ExploreEmptyState, {
  type ExploreEmptyKind,
} from "./explore-empty-state";
import { ExploreResultsSkeleton } from "./explore-loading";
import HotTokens from "./hot-tokens";
import MarketCapSort from "./market-cap-sort";
import { sampleTokenPeriods } from "./token-history-demo";
import TokenList from "./token-list";
import TokenTable from "./token-table";

type ExploreCategory = TokenFilter | "favorites";

const tabs = [
  { value: "all", label: "All", icon: Layers },
  { value: "new", label: "New", icon: Bolt },
  { value: "featured", label: "Featured", icon: Stars },
  { value: "bonded", label: "Bonded", icon: Widget },
  { value: "verified", label: "Verified", icon: VerifiedCheck },
  { value: "favorites", label: "Wishlist", icon: Star },
] as const;

export default function ExploreTokens() {
  const { t } = useLocale();
  const executionMode = useExecutionMode();
  const demo = useLaunchpadDemo();
  const market = useMarketDemo();
  const real = useTestnetMarkets();
  const sectionRef = useRef<HTMLElement>(null);
  const params = useSearchParams();
  const selection = useChainSelection();
  const query = params.get("q") ?? "";
  const filter: ExploreCategory =
    params.get("filter") === "favorites"
      ? "favorites"
      : (tokenFilters.find((value) => value === params.get("filter")) ?? "all");
  const chain =
    tokenChainSelectionFromQuery(params.get("chain")) ?? selection.chain;
  const sort =
    tokenSorts.find((value) => value === params.get("sort")) ??
    (params.get("query") === "H-L"
      ? "market-cap-desc"
      : params.get("query") === "L-H"
        ? "market-cap-asc"
        : "default");
  const view = params.get("view") === "table" ? "table" : "grid";
  const changePeriod =
    sampleTokenPeriods.find(
      (period) => period === params.get("changePeriod"),
    ) ?? "24h";
  const refinements: ExploreRefinements = {
    verifiedOnly: params.get("verified") === "1",
    bondedOnly: params.get("bonded") === "1",
    minimum: params.get("mcapMin") ?? "",
    maximum: params.get("mcapMax") ?? "",
  };
  const display: ExploreDisplay = {
    descriptions: params.get("descriptions") !== "0",
    creators: params.get("creators") !== "0",
    compact: params.get("compact") === "1",
    change: params.get("showChange") !== "0",
    ath: params.get("showAth") !== "0",
    age: params.get("showAge") !== "0",
    transactions: params.get("showTransactions") !== "0",
    volume: params.get("showVolume") !== "0",
  };
  const records =
    executionMode === "testnet"
      ? real.tokens
      : executionMode === "demo"
        ? [...demo.createdTokens, ...market.tokens]
        : [];
  const selectedFeeds =
    chain === "all"
      ? [real.feeds.assetchain, real.feeds.bnb]
      : [real.feeds[chain]];
  const pending =
    executionMode === "testnet" &&
    selectedFeeds.some(
      (feed) => feed.status === "loading" || feed.status === "idle",
    );
  const failed =
    executionMode === "testnet" &&
    selectedFeeds.some(
      (feed) =>
        feed.status === "error" ||
        (feed.status === "ready" && feed.omitted > 0),
    );
  const indexing =
    executionMode === "testnet" &&
    selectedFeeds.some(
      (feed) => feed.status === "ready" && feed.indexStatus !== "ready",
    );
  const chainRecords = filterTokensByChain(records, chain);
  const results = refineExploreTokens(
    discoverTokens(
      chainRecords,
      query,
      filter === "favorites" ? "all" : filter,
      sort,
    ),
    refinements,
  );
  const favoriteKeys = new Set(demo.favoriteKeys);
  const tokens =
    filter === "favorites"
      ? results.filter((token) => favoriteKeys.has(tokenChainKey(token)))
      : results;
  const hasFavorites = records.some((token) =>
    favoriteKeys.has(tokenChainKey(token)),
  );
  const emptyKind: ExploreEmptyKind =
    filter === "favorites" && !hasFavorites
      ? "favorites"
      : chain !== "all" && !chainRecords.length
        ? "chain"
        : filter === "favorites"
          ? "filtered-favorites"
          : "filtered";

  function update(values: Record<string, string | undefined>) {
    if (Object.hasOwn(values, "chain")) {
      selection.setChain(
        tokenChainSelectionFromQuery(values.chain ?? null) ?? "all",
      );
    }
    const next = new URLSearchParams(window.location.search);
    if (
      !Object.hasOwn(values, "sort") &&
      next.has("query") &&
      sort !== "default"
    )
      next.set("sort", sort);
    next.delete("query");
    for (const [key, value] of Object.entries(values)) {
      if (
        !value ||
        (key === "filter" && value === "all") ||
        (key === "chain" && value === "all") ||
        (key === "sort" && value === "default") ||
        (key === "view" && value === "grid") ||
        (key === "changePeriod" && value === "24h")
      )
        next.delete(key);
      else next.set(key, value);
    }
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${next.size ? `?${next}` : ""}${window.location.hash}`,
    );
  }
  function applyFilters(next: ExploreRefinements) {
    update({
      verified: next.verifiedOnly ? "1" : undefined,
      bonded: next.bondedOnly ? "1" : undefined,
      mcapMin: next.minimum.trim(),
      mcapMax: next.maximum.trim(),
    });
  }
  function setDisplay(next: ExploreDisplay) {
    update({
      descriptions: next.descriptions ? undefined : "0",
      creators: next.creators ? undefined : "0",
      compact: next.compact ? "1" : undefined,
      showChange: next.change ? undefined : "0",
      showAth: next.ath ? undefined : "0",
      showAge: next.age ? undefined : "0",
      showTransactions: next.transactions ? undefined : "0",
      showVolume: next.volume ? undefined : "0",
      change1h: undefined,
      change4h: undefined,
      change6h: undefined,
      change24h: undefined,
    });
  }
  function reset() {
    update({
      q: undefined,
      filter: "all",
      chain: "all",
      sort: "default",
      verified: undefined,
      bonded: undefined,
      mcapMin: undefined,
      mcapMax: undefined,
    });
  }

  function resetEmpty() {
    if (emptyKind === "filtered-favorites") {
      update({
        q: undefined,
        chain: "all",
        sort: "default",
        verified: undefined,
        bonded: undefined,
        mcapMin: undefined,
        mcapMax: undefined,
      });
    } else reset();
    requestAnimationFrame(() => {
      sectionRef.current
        ?.querySelector<HTMLButtonElement>(
          `[data-explore-category="${emptyKind === "filtered-favorites" ? "favorites" : "all"}"]`,
        )
        ?.focus({ preventScroll: true });
    });
  }

  const resultsSection = (
    <section
      aria-busy={(pending && !chainRecords.length) || undefined}
      aria-labelledby="explore-title"
      className={styles.explore}
      data-page-pending={(pending && !chainRecords.length) || undefined}
      ref={sectionRef}
    >
      <h2 className="sr-only" id="explore-title">
        {t("Explore tokens")}
      </h2>
      <Tabs.Root
        onValueChange={(value) => {
          if (
            value === "favorites" ||
            tokenFilters.includes(value as TokenFilter)
          )
            update({ filter: value as ExploreCategory });
        }}
        value={filter}
      >
        <div className={styles.toolbar}>
          <Tabs.List
            aria-label={t("Token categories")}
            className={styles.categories}
          >
            {tabs.map(({ value, label, icon: CategoryIcon }) => (
              <Tabs.Tab
                aria-label={t(label)}
                className={`${styles.category} ${tabTouchTargetClassName}`}
                data-explore-category={value}
                key={value}
                value={value}
              >
                <CategoryIcon aria-hidden="true" size={18} />
                <span
                  className={
                    value === "favorites" ? "max-sm:sr-only" : undefined
                  }
                >
                  {t(label)}
                </span>
              </Tabs.Tab>
            ))}
            <Tabs.Indicator className={styles.categoryIndicator} />
          </Tabs.List>
          <div className={styles.controls}>
            <MarketCapSort
              onValueChange={(value) => update({ sort: value })}
              value={sort}
            />

            <ExploreChain
              onValueChange={(value) => update({ chain: value })}
              value={chain}
            />

            <ExploreFilter filters={refinements} onApply={applyFilters} />
            <fieldset
              aria-label={t("Token display")}
              className={styles.viewToggle}
            >
              <Tooltip>
                <TooltipTrigger
                  aria-label={t("Grid view")}
                  aria-pressed={view === "grid"}
                  className={styles.viewButton}
                  onClick={() => update({ view: "grid" })}
                  type="button"
                >
                  <Widget aria-hidden="true" size={18} />
                  <span>{t("Grid")}</span>
                </TooltipTrigger>
                <TooltipContent sideOffset={7}>{t("Grid view")}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger
                  aria-label={t("Table view")}
                  aria-pressed={view === "table"}
                  className={styles.viewButton}
                  onClick={() => update({ view: "table" })}
                  type="button"
                >
                  <List aria-hidden="true" size={18} />
                  <span>{t("Table")}</span>
                </TooltipTrigger>
                <TooltipContent sideOffset={7}>
                  {t("Table view")}
                </TooltipContent>
              </Tooltip>
            </fieldset>
            <ExploreDisplaySettings display={display} onChange={setDisplay} />
          </div>
        </div>
        <output aria-live="polite" className="sr-only">
          {pending
            ? t("Loading token markets")
            : indexing && !tokens.length && !failed
              ? t("Token data is syncing")
              : executionMode === "demo" ||
                  (executionMode === "testnet" && (!failed || tokens.length))
                ? `${tokens.length} ${t("tokens")}`
                : t("Token data is unavailable")}
        </output>
        <Tabs.Panel className={styles.results} value={filter}>
          {failed && !pending && (
            <div
              aria-live="polite"
              className="flex items-center justify-between gap-3 py-3 text-muted-foreground text-sm"
            >
              <span>{t("Token data is unavailable")}</span>
              <Button onClick={real.refresh} size="sm" variant="secondary">
                {t("Retry")}
              </Button>
            </div>
          )}
          {tokens.length ? (
            view === "grid" ? (
              <TokenList
                showCreators={display.creators}
                showDescriptions={display.descriptions}
                tokens={tokens}
              />
            ) : (
              <TokenTable
                changePeriod={changePeriod}
                display={display}
                onPeriodChange={(value) => update({ changePeriod: value })}
                onSort={(value) => update({ sort: value })}
                sort={sort}
                tokens={tokens}
              />
            )
          ) : pending ? (
            <LoadingRegion label="Loading token markets">
              <ExploreResultsSkeleton table={view === "table"} />
            </LoadingRegion>
          ) : (
            <ExploreEmptyState
              disconnected={!demo.account}
              kind={
                executionMode === "demo" ||
                (executionMode === "testnet" && !failed)
                  ? indexing
                    ? "indexing"
                    : emptyKind
                  : "unavailable"
              }
              onReset={resetEmpty}
            />
          )}
          {executionMode === "testnet" &&
            (chain === "all"
              ? Object.values(real.feeds)
              : [real.feeds[chain]]
            ).some((feed) => feed.hasMore) && (
              <div className="flex justify-center pt-5">
                <Button
                  disabled={pending}
                  onClick={real.loadMore}
                  variant="secondary"
                >
                  {t("Load more")}
                </Button>
              </div>
            )}
        </Tabs.Panel>
      </Tabs.Root>
    </section>
  );
  return (
    <>
      <HotTokens />
      {resultsSection}
    </>
  );
}
