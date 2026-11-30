"use client";

import { ArrowRightUp } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { useEffect, useMemo, useState } from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useCreatorPresentation } from "@/features/profile/creator-identity";
import { bridgeAmountFromUnits } from "@/lib/bridge-amount";
import {
  formatPaymentAmount,
  formatTokenQuantity,
} from "@/lib/token-amount-format";
import { getTokenChain, TOKEN_CHAINS } from "@/lib/token-chains";
import { testnetTokenExplorer } from "@/lib/token-detail-presentation";
import {
  demoTokenTrades,
  demoTradeTransaction,
  type SampleTokenTrade,
} from "@/lib/token-trade-demo";
import {
  type ObservedTokenTrade,
  tokenTradeHistory,
} from "@/lib/token-trade-history";
import { observedTradeAge, tradeAgeLabel } from "@/lib/trade-time";
import { cn } from "@/lib/utils";
import styles from "./token-community.module.css";
import { useTokenData } from "./token-data-provider";
import { TokenListPagination } from "./token-list-pagination";
import {
  TOKEN_LIST_DEFAULT_PAGE_SIZE,
  type TokenListPageSize,
  tokenListPagination,
} from "./token-list-pagination-state";
import { TokenTableLoadingRows } from "./token-loading";
import typography from "./token-typography.module.css";
import { TokenWalletSearch, useTokenWalletLabel } from "./token-wallet-search";
import { tokenWalletMatches } from "./token-wallet-search-state";

type DisplayTrade = Omit<ObservedTokenTrade, "paymentSymbol"> & {
  paymentSymbol: string;
  transaction?: { hash: string; label: string; href: string };
};

const labels = [
  {
    key: "acc",
    label: "Account",
  },

  {
    key: "type",
    label: "Type",
  },
  {
    key: "payment",
    label: "Amount",
  },
  {
    key: "amount",
    label: "moonCAT",
  },
  {
    key: "time",
    label: "Time",
  },
  {
    key: "tx",
    label: "Txn",
  },
];

function Unavailable({ label }: { label: string }) {
  const { t: tr } = useLocale();

  return (
    <span>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{tr(label)}</span>
    </span>
  );
}

function TradeActor({
  address,
  onSelect,
}: {
  address: string;
  onSelect: () => void;
}) {
  const { t: tr } = useLocale();

  const identity = useCreatorPresentation(address);
  return (
    <div className={styles.identity}>
      <ImageComponent
        alt=""
        className={styles.avatar}
        height={30}
        src={identity.avatar}
        width={30}
      />

      <Tooltip>
        <TooltipTrigger
          aria-label={tr("Filter trades by {value0}", {
            value0: identity.label,
          })}
          className={styles.author}
          onClick={onSelect}
          render={<button type="button" />}
        >
          {identity.label}
        </TooltipTrigger>
        <TooltipContent>{identity.shortAddress}</TooltipContent>
      </Tooltip>
    </div>
  );
}

export default function TokenTrades({ token }: { token: Token }) {
  const { t, locale } = useLocale();
  const [clock, setClock] = useState({ now: 0, startedAt: 0 });
  useEffect(() => {
    const update = () => {
      if (document.hidden) return;
      const now = Date.now();
      setClock((current) => ({ now, startedAt: current.startedAt || now }));
    };
    update();
    const timer = window.setInterval(update, 30_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const { activity } = useMarketDemo();
  const real = useTokenData();
  const [selectedPage, setSelectedPage] = useState(0);
  const [pageSize, setPageSize] = useState<TokenListPageSize>(
    TOKEN_LIST_DEFAULT_PAGE_SIZE,
  );
  const [query, setQuery] = useState("");
  const walletLabel = useTokenWalletLabel();
  const [readingSnapshot, setReadingSnapshot] =
    useState<readonly DisplayTrade[]>();
  const trades = useMemo<readonly DisplayTrade[]>(
    () =>
      token.testnet
        ? real.data?.trades.status === "ready"
          ? real.data.trades.data.map((row) => ({
              id: row.id,
              side: row.side,
              actorAddress: row.actorAddress,
              createdAt: row.createdAt,
              paymentSymbol: real.data?.paymentSymbol ?? "—",
              quantityLabel: formatTokenQuantity(row.tokenAmount) ?? "—",
              paymentLabel: real.data
                ? (formatPaymentAmount(
                    bridgeAmountFromUnits(
                      BigInt(row.paymentRaw),
                      real.data.paymentDecimals,
                    ),
                  ) ?? "—")
                : "—",
              transaction: {
                hash: row.hash,
                label: `${row.hash.slice(0, 6)}…${row.hash.slice(-4)}`,
                href: `${testnetTokenExplorer(token)}/tx/${row.hash}`,
              },
            }))
          : []
        : [...tokenTradeHistory(token, activity), ...demoTokenTrades(token)],
    [token, activity, real.data],
  );
  const chain = getTokenChain(token);
  const loading = Boolean(
    token.testnet && !trades.length && real.pending.detail,
  );
  const activityAvailable =
    !token.testnet ||
    trades.length > 0 ||
    real.data?.indexed?.transactionCount === 0;
  const matchingTrades = trades.filter((trade) =>
    tokenWalletMatches(
      query,
      trade.actorAddress,
      walletLabel(trade.actorAddress),
    ),
  );
  const paymentSymbol = token.testnet
    ? real.data?.paymentSymbol
    : chain
      ? TOKEN_CHAINS[chain].paymentSymbol
      : undefined;
  // Keep an inspected history page still while new trades arrive. Removed
  // records are pruned; returning to the first page resumes the latest feed.
  const activeIds = new Set(trades.map((trade) => trade.id));
  const retained = readingSnapshot?.filter(
    (trade) =>
      activeIds.has(trade.id) &&
      tokenWalletMatches(
        query,
        trade.actorAddress,
        walletLabel(trade.actorAddress),
      ),
  );
  const retainedPage = tokenListPagination(
    retained?.length ?? 0,
    selectedPage,
    pageSize,
  ).page;
  const source =
    readingSnapshot && retainedPage > 0 ? (retained ?? []) : matchingTrades;
  const page = tokenListPagination(
    source.length,
    readingSnapshot ? retainedPage : selectedPage,
    pageSize,
  );
  const visibleTrades = source.slice(page.start, page.end);
  const snapshotIds = new Set(readingSnapshot?.map((trade) => trade.id));
  const newTrades =
    page.page > 0
      ? matchingTrades.filter((trade) => !snapshotIds.has(trade.id)).length
      : 0;
  const showLatest = () => {
    setSelectedPage(0);
    setReadingSnapshot(undefined);
  };
  const search = (value: string) => {
    setQuery(value);
    showLatest();
  };
  return (
    <div>
      <div className={styles.tableToolbar}>
        <span aria-live="polite" className={styles.resultCount}>
          {loading ? (
            t("Loading trades…")
          ) : (
            <>
              {token.testnet && !activityAvailable
                ? "—"
                : matchingTrades.length.toLocaleString("en-US")}{" "}
              {query.trim() ? t("matching ") : ""}
              {t("trades")}
            </>
          )}
        </span>
        <TokenWalletSearch
          label={t("Search trades by wallet or trader")}
          onChange={search}
          value={query}
        />
      </div>
      <div aria-busy={loading || undefined} className={styles.tableViewport}>
        <Table className={styles.table}>
          <caption className="sr-only">
            {token.testnet ? (
              t("Trades for {token}", { token: token.symbol })
            ) : (
              <>
                {t("Sample and observed trades for ")}
                {token.symbol}
              </>
            )}
          </caption>
          <TableHeader>
            {/* className="sticky top-0 z-10 bg-background/90 backdrop-blur-xs" */}
            <TableRow>
              {labels.map((label) => (
                <TableHead
                  className={label.key === "tx" ? styles.right : undefined}
                  key={label.key}
                >
                  {label.key === "amount"
                    ? token.symbol
                    : label.key === "payment" && paymentSymbol
                      ? `${t("Amount")} (${paymentSymbol})`
                      : t(label.label)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TokenTableLoadingRows columns={labels.map(({ key }) => key)} />
            ) : source.length ? (
              visibleTrades.map((trade) => {
                const transaction = token.testnet
                  ? trade.transaction
                  : demoTradeTransaction({
                      token,
                      eventId: trade.id,
                      source: "demo",
                    });
                return (
                  <TableRow key={trade.id}>
                    <TableCell className={typography.body}>
                      {trade.actorAddress ? (
                        <TradeActor
                          address={trade.actorAddress}
                          onSelect={() => search(trade.actorAddress ?? "")}
                        />
                      ) : (
                        <Unavailable label={t("Account unavailable")} />
                      )}
                    </TableCell>
                    <TableCell
                      className={cn(
                        typography.body,
                        "font-medium",
                        trade.side === "buy" ? styles.buy : styles.sell,
                      )}
                    >
                      {t(trade.side === "buy" ? "Buy" : "Sell")}
                    </TableCell>
                    <TableCell className={cn(typography.body, "tabular-nums")}>
                      {trade.paymentLabel}
                    </TableCell>
                    <TableCell className={cn(typography.body, "tabular-nums")}>
                      {trade.quantityLabel}
                    </TableCell>
                    <TableCell
                      className={cn(
                        typography.secondary,
                        "text-muted-foreground tabular-nums",
                      )}
                    >
                      {"sampleAgeSeconds" in trade ? (
                        <span>
                          {tradeAgeLabel(
                            (trade as SampleTokenTrade).sampleAgeSeconds +
                              Math.max(0, clock.now - clock.startedAt) / 1000,
                            t,
                            locale,
                          )}
                        </span>
                      ) : trade.createdAt === undefined ? (
                        <Unavailable label={t("Time unavailable")} />
                      ) : (
                        <time
                          dateTime={new Date(trade.createdAt).toISOString()}
                        >
                          {observedTradeAge(
                            trade.createdAt,
                            Math.max(clock.now, trade.createdAt),
                            t,
                            locale,
                          )}
                        </time>
                      )}
                    </TableCell>
                    <TableCell
                      className={cn(
                        typography.secondary,
                        "text-right text-muted-foreground",
                      )}
                    >
                      {transaction ? (
                        <Tooltip>
                          <TooltipTrigger
                            className={styles.transaction}
                            render={
                              <a
                                aria-label={t(
                                  token.testnet
                                    ? "View transaction {value0} on explorer (opens in a new tab)"
                                    : "View sample transaction {value0} on explorer (opens in a new tab)",
                                  { value0: transaction.hash },
                                )}
                                href={transaction.href}
                                rel="noopener noreferrer"
                                target="_blank"
                              />
                            }
                          >
                            {t(transaction.label)}
                            <ArrowRightUp aria-hidden="true" />
                          </TooltipTrigger>
                          <TooltipContent>
                            {t(
                              token.testnet
                                ? "Transaction hash · opens explorer"
                                : "Sample transaction hash · opens explorer",
                            )}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        <Unavailable label={t("Transaction unavailable")} />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell
                  className={`${typography.body} text-muted-foreground`}
                  colSpan={6}
                >
                  {query.trim()
                    ? t("No trades match this wallet or trader.")
                    : token.testnet
                      ? !activityAvailable
                        ? t("Activity is unavailable")
                        : t("No trades yet.")
                      : t(
                          "No trades yet for {value0}. New sample trades will appear here as the market simulation runs.",
                          { value0: token.symbol },
                        )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className={loading ? "invisible" : undefined}>
        <TokenListPagination
          itemLabel="trades"
          label={t("Trades")}
          newItems={newTrades}
          onPageChange={(next) => {
            if (next === 0) showLatest();
            else {
              if (page.page === 0) setReadingSnapshot(matchingTrades);
              setSelectedPage(next);
            }
          }}
          onPageSizeChange={(size) => {
            setPageSize(size);
            showLatest();
          }}
          onShowLatest={showLatest}
          page={page.page}
          pageSize={pageSize}
          total={source.length}
        />
      </div>
    </div>
  );
}
