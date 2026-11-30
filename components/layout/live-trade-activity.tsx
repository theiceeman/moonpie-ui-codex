"use client";

import { CupStar, Star } from "@solar-icons/react-perf/BoldDuotone";
import { useSearchParams } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import ImageComponent from "@/components/image-component";
import Link from "@/components/layout/navigation-link";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Tokens } from "@/constants";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { CreatorName } from "@/features/profile/creator-identity";
import { activityTradePresentation } from "@/lib/activity-presentation";
import { generateWalletAvatar } from "@/lib/generate-avatar";
import { tokenHref } from "@/lib/record-identity";
import {
  filterTokensByChain,
  getTokenChain,
  TOKEN_CHAINS,
  type TokenPaymentSymbol,
  tokenChainKey,
  tokenChainSelectionFromQuery,
} from "@/lib/token-chains";
import {
  CarouselEdgeControls,
  carouselEdgeStyles,
} from "./carousel-edge-controls";
import { reconcileActivityBuffer } from "./live-activity-buffer";
import { useLocale } from "./locale-provider";
import styles from "./site-shell.module.css";
import { useGentleCarousel } from "./use-gentle-carousel";
import { useStableCarouselSlots } from "./use-stable-carousel-slots";

type TickerRecord = {
  key: string;
  token: Token;
  kind?: "trade" | "launch";
  side?: "buy" | "sell";
  payment?: string;
  paymentSymbol?: TokenPaymentSymbol;
  amount?: string;
  actorAddress?: string;
};

const tickerRecordKey = (record: TickerRecord) => record.key;

function ActivityTicker({
  mode,
  records,
  reset,
  hasSavedFavorites,
}: {
  mode: "activity" | "favorites";
  records: TickerRecord[];
  reset: boolean;
  hasSavedFavorites: boolean;
}) {
  const { t } = useLocale();
  const slots = useStableCarouselSlots(records, tickerRecordKey);
  const [buffer, setBuffer] = useState<readonly TickerRecord[]>(records);
  const displayed = mode === "favorites" ? slots : buffer;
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
    readVisibleKeys,
  } = useGentleCarousel(32);
  useLayoutEffect(() => {
    if (mode !== "activity") return;
    // Read the current native phase when admitting data, never from a delayed
    // timer: the visible window may have crossed the loop seam since delivery.
    const visibleKeys = readVisibleKeys();
    setBuffer((current) =>
      reconcileActivityBuffer({
        current,
        incoming: records,
        keyOf: tickerRecordKey,
        visibleKeys,
        reset,
      }),
    );
  }, [records, mode, reset, readVisibleKeys]);
  function slides(copy = false) {
    return (
      <ul
        className="flex w-max shrink-0 items-center gap-6 pr-6"
        ref={copy ? undefined : firstListRef}
      >
        {displayed.map(
          ({
            key,
            token,
            kind,
            side,
            payment,
            paymentSymbol,
            amount,
            actorAddress,
          }) => {
            const trade =
              mode === "activity" && kind !== "launch"
                ? activityTradePresentation({
                    token,
                    side,
                    amount,
                    paymentAmount: payment,
                    paymentSymbol,
                  })
                : undefined;
            if (mode === "activity" && kind !== "launch" && !trade) return null;
            return (
              <li data-carousel-key={key} key={key}>
                <Link
                  className="flex items-center gap-2 whitespace-nowrap rounded-full px-1 py-1 text-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary"
                  href={tokenHref(token)}
                >
                  <ImageComponent
                    alt=""
                    className="size-5 rounded-full object-cover"
                    src={
                      actorAddress
                        ? generateWalletAvatar(actorAddress)
                        : token.image
                    }
                  />

                  {mode === "activity" ? (
                    <>
                      {actorAddress && (
                        <CreatorName
                          address={actorAddress}
                          className="font-medium text-card-foreground"
                        />
                      )}
                      {kind === "launch" ? (
                        <>
                          <span className="font-medium text-primary">
                            {t("Created")}
                          </span>
                          <span className="font-semibold text-card-foreground">
                            {token.name}
                          </span>
                          <span className="text-muted-foreground">
                            {token.symbol}
                          </span>
                        </>
                      ) : trade ? (
                        <>
                          <span
                            className={
                              trade.side === "sell"
                                ? "text-(--loss-text)"
                                : "text-(--success-text)"
                            }
                          >
                            {t(trade.action)} {trade.tokenLabel}
                          </span>
                          <span className="font-semibold text-card-foreground">
                            {t("for")} {trade.paymentLabel}
                          </span>
                        </>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-card-foreground">
                        {token.name}
                      </span>
                      <span className="text-muted-foreground">
                        {token.symbol}
                      </span>
                    </>
                  )}
                </Link>
              </li>
            );
          },
        )}
      </ul>
    );
  }
  return (
    <div
      className={`${styles.tickerFrame} ${carouselEdgeStyles.frame}`}
      {...hoverProps}
    >
      <section
        aria-label={mode === "activity" ? t("Trade activity") : t("Favorites")}
        className={styles.ticker}
        data-manual={manual || undefined}
        ref={viewportRef}
        {...focusProps}
        {...dragProps}
      >
        {mode === "favorites" && !records.length ? (
          <p className="px-4 text-muted-foreground text-xs leading-4">
            {hasSavedFavorites
              ? t("No favorites in this view.")
              : t("No favorites yet. Star a token.")}
          </p>
        ) : (
          <div className={styles.tickerTrack} ref={trackRef}>
            {slides()}
            <div aria-hidden="true" className="flex" inert>
              {slides(true)}
            </div>
          </div>
        )}
      </section>
      <CarouselEdgeControls
        {...edges}
        {...controlFocusProps}
        move={move}
        nextLabel={t("Next {value0} page", {
          value0: mode === "activity" ? t("Trade activity") : t("Favorites"),
        })}
        previousLabel={t("Previous {value0} page", {
          value0: mode === "activity" ? t("Trade activity") : t("Favorites"),
        })}
      />
    </div>
  );
}

export default function LiveTradeActivity() {
  const { t } = useLocale();
  const { favoriteKeys } = useLaunchpadDemo();
  const market = useMarketDemo();
  const selection = useChainSelection();
  const params = useSearchParams();
  const chain =
    tokenChainSelectionFromQuery(params.get("chain")) ?? selection.chain;
  const [mode, setMode] = useState<"activity" | "favorites">("activity");
  const chainTokens = filterTokensByChain(market.tokens, chain);
  const byId = new Map(
    chainTokens.map((token) => [tokenChainKey(token), token]),
  );
  const favoriteSet = new Set(favoriteKeys);
  const favorites: TickerRecord[] = chainTokens
    .filter((token) => favoriteSet.has(tokenChainKey(token)))
    .map((token) => ({ key: tokenChainKey(token), token }));
  const events: TickerRecord[] = market.activity.flatMap((event) => {
    const token = byId.get(
      tokenChainKey({ id: event.tokenId, chain: event.chain }),
    );
    return token
      ? [
          {
            key: event.id,
            token,
            kind: event.kind,
            ...(event.kind === "trade"
              ? {
                  side: event.side,
                  payment: event.paymentAmount,
                  paymentSymbol: event.paymentSymbol,
                  amount: event.amount,
                  actorAddress: event.actorAddress,
                }
              : { actorAddress: token.owner }),
          },
        ]
      : [];
  });
  const activity: TickerRecord[] = [
    ...events,
    ...filterTokensByChain(Tokens, chain).flatMap((token, index) => {
      const sourceChain = getTokenChain(token);
      return sourceChain
        ? [
            {
              key: `baseline:${tokenChainKey(token)}`,
              token,
              side: index % 3 === 0 ? "sell" : "buy",
              // Independent public examples, never a cross-chain conversion rate.
              payment: index % 3 === 0 ? "25" : "100",
              paymentSymbol: TOKEN_CHAINS[sourceChain].paymentSymbol,
              actorAddress: token.owner,
            } as TickerRecord,
          ]
        : [];
    }),
  ];

  return (
    <div className="flex h-10 min-w-0 items-center border-border border-t bg-background">
      <fieldset
        aria-label={t("Header carousel")}
        className="flex shrink-0 items-center gap-1 border-border border-r px-3"
      >
        <Tooltip>
          <TooltipTrigger
            aria-label={t("Trade activity")}
            aria-pressed={mode === "activity"}
            className="flex size-8 shrink-0 items-center justify-center rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-accent aria-pressed:text-primary"
            onClick={() => setMode("activity")}
            type="button"
          >
            <CupStar aria-hidden="true" className="size-[18px]" />
          </TooltipTrigger>
          <TooltipContent>{t("Recent buys and sells")}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            aria-label={t("Favorites")}
            aria-pressed={mode === "favorites"}
            className="flex size-8 shrink-0 items-center justify-center rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-accent aria-pressed:text-primary"
            onClick={() => setMode("favorites")}
            type="button"
          >
            <Star aria-hidden="true" className="size-[18px]" />
          </TooltipTrigger>
          <TooltipContent>{t("Favorites")}</TooltipContent>
        </Tooltip>
      </fieldset>
      <ActivityTicker
        hasSavedFavorites={favoriteKeys.length > 0}
        key={`${chain}:${mode}`}
        mode={mode}
        records={mode === "favorites" ? favorites : activity}
        reset={market.activity.length === 0}
      />
    </div>
  );
}
