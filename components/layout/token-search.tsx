"use client";

import {
  CloseCircle,
  Fire,
  History,
  Magnifer,
} from "@solar-icons/react-perf/BoldDuotone";
import { useEffect, useRef, useState } from "react";
import ImageComponent from "@/components/image-component";
import Link from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { InputSurface } from "@/components/ui/input";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { LoadingRegion } from "@/components/ui/page-loading";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useTestnetMarkets } from "@/features/execution/testnet-market-provider";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { rankHotTokens } from "@/features/explore/hot-token-ranking";
import { TokenChainBadge } from "@/features/explore/token-chain-badge";
import TokenChangeBadge from "@/features/explore/token-change-badge";
import { CreatorName } from "@/features/profile/creator-identity";
import { tokenHref } from "@/lib/record-identity";
import { filterTokensByChain, tokenChainKey } from "@/lib/token-chains";
import { discoverTokens } from "@/lib/token-discovery";
import { useLocale } from "./locale-provider";
import styles from "./token-search.module.css";
import {
  parseRecentTokenSearches,
  RECENT_TOKEN_SEARCHES_KEY,
  type RecentTokenSearch,
  recentTokenSearchKey,
  rememberTokenSearch,
  resolveRecentTokenSearches,
  serializeRecentTokenSearches,
} from "./token-search-data";
import { useGentleCarousel } from "./use-gentle-carousel";
import { useStableCarouselSlots } from "./use-stable-carousel-slots";

function TokenThumbnail({
  token,
  result = false,
}: {
  token: Token;
  result?: boolean;
}) {
  return (
    <span className={styles.thumbnail}>
      <ImageComponent
        alt=""
        height={result ? 46 : 30}
        src={token.image}
        width={result ? 46 : 30}
      />

      <TokenChainBadge
        className={styles.chainBadge}
        size={result ? 18 : 14}
        token={token}
      />
    </span>
  );
}

function SearchHotTokens({
  tokens,
  onSelect,
  emptyLabel = "No hot tokens on this chain yet.",
}: {
  tokens: Token[];
  onSelect: (token: Token) => void;
  emptyLabel?: string;
}) {
  const { t } = useLocale();
  const slots = useStableCarouselSlots(tokens, tokenChainKey);
  const ranks = new Map(
    tokens.map((token, index) => [tokenChainKey(token), index + 1]),
  );
  const {
    manual,
    trackRef,
    firstListRef,
    viewportRef,
    hoverProps,
    focusProps,
    dragProps,
  } = useGentleCarousel(24, { animateReorder: true });
  function slides(copy = false) {
    return (
      <ul
        aria-label={copy ? undefined : t("Top 10 hot tokens")}
        className={styles.hotList}
        ref={copy ? undefined : firstListRef}
      >
        {slots.map((token) => {
          const rank = ranks.get(tokenChainKey(token));
          if (rank === undefined) return null;
          return (
            <li
              data-carousel-key={tokenChainKey(token)}
              key={tokenChainKey(token)}
            >
              <Link
                className={styles.hotLink}
                data-carousel-item
                href={tokenHref(token)}
                onClick={() => onSelect(token)}
                prefetch={false}
              >
                <span className={styles.rank}>#{rank}</span>
                <TokenThumbnail token={token} />
                <span className={styles.symbol}>{token.symbol}</span>
                <span className={styles.hotChange}>
                  <TokenChangeBadge token={token} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <section aria-label={t("Hot tokens")} {...hoverProps}>
      <div className={styles.heading}>
        <Fire aria-hidden="true" size={16} />
        <h2 data-launchpad-heading>{t("Hot tokens")}</h2>
        <span className={styles.period}>{t("24h volume")}</span>
      </div>
      {tokens.length ? (
        <div
          className={styles.hotViewport}
          data-manual={manual || undefined}
          data-scrollbar-reveal
          ref={viewportRef}
          {...focusProps}
          {...dragProps}
        >
          <div className={styles.hotTrack} ref={trackRef}>
            {slides()}
            <div aria-hidden="true" className={styles.hotCopy} inert>
              {slides(true)}
            </div>
          </div>
        </div>
      ) : (
        <p className={styles.empty}>{t(emptyLabel)}</p>
      )}
    </section>
  );
}

export default function TokenSearch({
  compactOnMobile = true,
}: {
  compactOnMobile?: boolean;
}) {
  const { locale, t } = useLocale();
  const executionMode = useExecutionMode();
  const recentStorageKey =
    executionMode === "demo"
      ? RECENT_TOKEN_SEARCHES_KEY
      : `${RECENT_TOKEN_SEARCHES_KEY}:${executionMode}`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [recentSearches, setRecentSearches] = useState<RecentTokenSearch[]>([]);
  const currentRecents = useRef<RecentTokenSearch[]>([]);
  const recentListRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const demo = useLaunchpadDemo();
  const market = useMarketDemo();
  const real = useTestnetMarkets();
  const selection = useChainSelection();
  const chain = selection.chain;
  const scopedTokens = filterTokensByChain(
    executionMode === "testnet"
      ? real.tokens
      : executionMode === "demo"
        ? [...demo.createdTokens, ...market.tokens]
        : [],
    chain,
  );
  const feeds =
    chain === "all" ? Object.values(real.feeds) : [real.feeds[chain]];
  const realPending =
    executionMode === "testnet" &&
    feeds.some((feed) => feed.status === "idle" || feed.status === "loading");
  const realError =
    executionMode === "testnet" &&
    feeds.some((feed) => feed.status === "error");
  const hasQuery = query.trim().length > 0;
  const results = hasQuery
    ? discoverTokens(scopedTokens, query, "all", "default")
    : [];
  if (executionMode === "testnet" && hasQuery) {
    const address = query.trim().toLowerCase();
    for (const token of scopedTokens) {
      if (
        !results.includes(token) &&
        [token.contractAddress, token.testnet?.exchangeAddress].some((value) =>
          value?.toLowerCase().includes(address),
        )
      )
        results.push(token);
    }
  }
  const hotTokens = rankHotTokens(scopedTokens);
  const recentTokens = resolveRecentTokenSearches(recentSearches, scopedTokens);
  const marketCap = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  });

  useEffect(() => {
    const apply = (stored: string | null) => {
      const next = parseRecentTokenSearches(stored);
      currentRecents.current = next;
      setRecentSearches(next);
    };
    try {
      apply(localStorage.getItem(recentStorageKey));
    } catch {
      /* Storage is optional. */
    }
    const sync = (event: StorageEvent) => {
      if (event.key === recentStorageKey || event.key === null)
        apply(event.key === null ? null : event.newValue);
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [recentStorageKey]);

  function saveRecents(next: RecentTokenSearch[]) {
    currentRecents.current = next;
    setRecentSearches(next);
    try {
      if (next.length)
        localStorage.setItem(
          recentStorageKey,
          serializeRecentTokenSearches(next),
        );
      else localStorage.removeItem(recentStorageKey);
    } catch {
      /* Keep recent selections usable in this tab when storage is blocked. */
    }
  }

  function selectToken(token: Token) {
    saveRecents(rememberTokenSearch(currentRecents.current, token));
    setOpen(false);
  }

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !event.isComposing
      ) {
        if (
          document.querySelector('[role="dialog"][aria-modal="true"]') &&
          !open
        )
          return;
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [open]);

  return (
    <>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t("Search tokens")}
        className={`flex h-9 w-full min-w-0 max-w-[420px] items-center gap-2 rounded-full border border-border bg-card px-3 text-left text-[13px] text-muted-foreground transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-primary${compactOnMobile ? "max-sm:size-9 max-sm:shrink-0 max-sm:justify-center max-sm:px-0" : ""}`}
        onClick={() => setOpen(true)}
        ref={triggerRef}
        type="button"
      >
        <Magnifer aria-hidden="true" className="size-[18px] shrink-0" />
        <span
          className={compactOnMobile ? "truncate max-sm:hidden" : "truncate"}
        >
          {t("Search tokens...")}
        </span>
        <kbd className="ml-auto hidden shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] sm:block">
          Ctrl / ⌘ K
        </kbd>
      </button>
      <Dialog
        onOpenChange={setOpen}
        onOpenChangeComplete={(next) => {
          if (!next) setQuery("");
        }}
        open={open}
      >
        <DialogContent
          className={`flex min-h-0 w-[min(640px,calc(100vw-2rem))] flex-col rounded-3xl border border-border bg-card text-card-foreground shadow-2xl ${styles.dialog}`}
          data-token-search-dialog
          finalFocus={triggerRef}
          initialFocus={inputRef}
          mobileSheet
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-3 h-1 w-9 shrink-0 rounded-full bg-foreground/25 md:hidden"
          />

          <div className="flex shrink-0 items-center justify-between px-6 pt-6">
            <DialogTitle className="font-heading text-xl">
              {t("Search Token")}
            </DialogTitle>
            <DialogClose
              render={<OverlayCloseButton aria-label={t("Close search")} />}
            />
          </div>
          <DialogDescription className="sr-only">
            {t("Find a token by name, ticker, description or creator address.")}
          </DialogDescription>
          <InputSurface className="mx-6 mt-5 flex shrink-0 items-center gap-3 rounded-full border border-border bg-background px-4">
            <Magnifer
              aria-hidden="true"
              className="size-5 text-muted-foreground"
            />

            <input
              aria-label={t("Search by name, ticker or creator")}
              className={`h-12 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm ${styles.searchInput}`}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Name, ticker, description or creator")}
              ref={inputRef}
              type="search"
              value={query}
            />

            {query.length > 0 ? (
              <button
                aria-label={t("Clear search")}
                className={styles.clearQuery}
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus({ preventScroll: true });
                }}
                onPointerDown={(event) => event.preventDefault()}
                type="button"
              >
                <CloseCircle aria-hidden="true" size={20} />
              </button>
            ) : null}
          </InputSurface>
          <div className={styles.body}>
            {realPending && (
              <LoadingRegion
                className={
                  scopedTokens.length ? styles.resultCount : styles.empty
                }
                label="Loading token markets"
              >
                {t("Loading token markets")}
              </LoadingRegion>
            )}
            {realError && (
              <div className={styles.empty}>
                <p>{t("Token data is unavailable")}</p>
                <Button
                  className="mt-3"
                  onClick={real.refresh}
                  size="sm"
                  variant="secondary"
                >
                  {t("Retry")}
                </Button>
              </div>
            )}
            {executionMode !== "demo" && executionMode !== "testnet" ? (
              <p className={styles.empty}>{t("Token data is unavailable")}</p>
            ) : executionMode === "testnet" &&
              !scopedTokens.length &&
              (realPending || realError) ? null : hasQuery ? (
              <>
                <p aria-live="polite" className={styles.resultCount}>
                  {results.length}{" "}
                  {t(results.length === 1 ? "result" : "results")}
                </p>
                {results.length ? (
                  <ul className={styles.results}>
                    {results.map((token) => (
                      <li key={tokenChainKey(token)}>
                        <Link
                          className={styles.result}
                          href={tokenHref(token)}
                          onClick={() => selectToken(token)}
                          prefetch={false}
                        >
                          <TokenThumbnail result token={token} />
                          <span className={styles.resultIdentity}>
                            <span className={styles.resultName}>
                              {token.name}{" "}
                              <span className={styles.resultSymbol}>
                                {token.symbol}
                              </span>
                            </span>
                            {token.owner && (
                              <span className={styles.creator}>
                                {t("Created by")}{" "}
                                <CreatorName address={token.owner} />
                              </span>
                            )}
                          </span>
                          <span className={styles.resultValue}>
                            {t("Market cap")}
                            <strong>
                              <AnimatedNumber
                                locale={locale}
                                value={
                                  Number.isFinite(token.marketCap)
                                    ? marketCap.format(token.marketCap)
                                    : "—"
                                }
                              />
                            </strong>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.empty}>
                    {t(
                      hasQuery
                        ? realPending
                          ? "Loading token markets"
                          : realError
                            ? "Token data is unavailable"
                            : "No tokens found."
                        : "No tokens on this chain yet",
                    )}
                  </p>
                )}
              </>
            ) : (
              <div className={styles.browse}>
                <SearchHotTokens
                  emptyLabel={
                    realPending
                      ? "Loading token markets"
                      : realError
                        ? "Token data is unavailable"
                        : executionMode === "testnet" && scopedTokens.length
                          ? "Not enough history"
                          : "No hot tokens on this chain yet."
                  }
                  key={chain}
                  onSelect={selectToken}
                  tokens={hotTokens}
                />

                <section aria-label={t("Recent searches")}>
                  <div className={styles.heading}>
                    <History aria-hidden="true" size={16} />
                    <h2 data-launchpad-heading>{t("Recent searches")}</h2>
                    {recentSearches.length ? (
                      <button
                        className={styles.clear}
                        onClick={() => {
                          saveRecents([]);
                          inputRef.current?.focus({ preventScroll: true });
                        }}
                        type="button"
                      >
                        {t("Clear all")}
                      </button>
                    ) : null}
                  </div>
                  {recentTokens.length ? (
                    <ul
                      aria-label={t("Recently opened tokens")}
                      className={styles.recentList}
                      data-scrollbar-reveal
                      ref={recentListRef}
                    >
                      {recentTokens.map((token, index) => (
                        <li
                          className={styles.recentItem}
                          key={tokenChainKey(token)}
                        >
                          <Link
                            className={styles.recentLink}
                            href={tokenHref(token)}
                            onClick={() => selectToken(token)}
                            prefetch={false}
                          >
                            <TokenThumbnail token={token} />
                            <span className={styles.symbol}>
                              {token.symbol}
                            </span>
                          </Link>
                          <button
                            aria-label={`${t("Remove recent search")}: ${token.name} (${token.symbol})`}
                            className={styles.remove}
                            data-remove-recent
                            onClick={() => {
                              saveRecents(
                                currentRecents.current.filter(
                                  (item) =>
                                    recentTokenSearchKey(item) !==
                                    tokenChainKey(token),
                                ),
                              );
                              window.requestAnimationFrame(() => {
                                const buttons =
                                  recentListRef.current?.querySelectorAll<HTMLButtonElement>(
                                    "[data-remove-recent]",
                                  );
                                (
                                  buttons?.[
                                    Math.min(index, buttons.length - 1)
                                  ] ?? inputRef.current
                                )?.focus({ preventScroll: true });
                              });
                            }}
                            type="button"
                          >
                            <CloseCircle aria-hidden="true" size={16} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.empty}>
                      {t(
                        recentSearches.length
                          ? "No recent tokens available on this chain in this session."
                          : "Tokens you open will appear here.",
                      )}
                    </p>
                  )}
                </section>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
