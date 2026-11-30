"use client";

import { ArrowRightUp } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { Copy } from "@solar-icons/react-perf/category/ui/BoldDuotone";
import { useMemo, useState } from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { useToast } from "@/components/ui/toast";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useCreatorPresentation } from "@/features/profile/creator-identity";
import { profileWalletExplorerHref } from "@/lib/profile-wallet-explorer";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { getTokenChain, tokenChainKey } from "@/lib/token-chains";
import { testnetTokenExplorer } from "@/lib/token-detail-presentation";
import { demoTokenHolders } from "@/lib/token-discussion-demo";
import { testnetHolderSnapshot } from "@/lib/token-testnet-data";
import styles from "./token-community.module.css";
import { useTokenData } from "./token-data-provider";
import { TokenHolderMap } from "./token-holder-map";
import {
  TokenHolderRoleAvatar,
  type TokenHolderRoleKind,
} from "./token-holder-role";
import { TokenListPagination } from "./token-list-pagination";
import {
  TOKEN_LIST_DEFAULT_PAGE_SIZE,
  type TokenListPageSize,
  tokenListPagination,
} from "./token-list-pagination-state";
import { TokenTableLoadingRows } from "./token-loading";
import { TokenWalletSearch, useTokenWalletLabel } from "./token-wallet-search";
import { tokenWalletMatches } from "./token-wallet-search-state";

function Holder({
  address,
  role,
  kind,
}: {
  address: string;
  role?: string;
  kind?: TokenHolderRoleKind;
}) {
  const { t: tr } = useLocale();
  const identity = useCreatorPresentation(address);
  const roleLabel =
    kind === "dev"
      ? tr("Dev wallet")
      : kind === "pool"
        ? tr("Liquidity pool")
        : kind === "curve"
          ? tr("Bonding curve")
          : role;
  return (
    <div className={styles.identity} data-holder-kind={kind}>
      {kind ? (
        <TokenHolderRoleAvatar kind={kind} />
      ) : (
        <ImageComponent
          alt=""
          className={styles.avatar}
          height={30}
          src={identity.avatar}
          width={30}
        />
      )}
      <div>
        <Tooltip>
          <TooltipTrigger
            className={styles.author}
            render={<span />}
            tabIndex={0}
          >
            {roleLabel || identity.label}
          </TooltipTrigger>
          <TooltipContent>{identity.shortAddress}</TooltipContent>
        </Tooltip>
        {role ? (
          <span className={styles.role}>{identity.shortAddress}</span>
        ) : null}
      </div>
    </div>
  );
}

export default function TokenHolders({ token }: { token: Token }) {
  const { t: tr } = useLocale();

  const { pools, holderLedgers } = useMarketDemo();
  const pool = pools[tokenChainKey(token)];
  const ledger = holderLedgers[tokenChainKey(token)];
  const real = useTokenData();
  const data = useMemo(() => {
    if (!token.testnet) return demoTokenHolders(token, pool, ledger);
    const snapshot = testnetHolderSnapshot(real.data);
    if (!snapshot) return;
    return {
      shownPercent: snapshot.coverage.knownSupplyPercent,
      totalHolders: snapshot.nodes.length,
      rows: snapshot.nodes.map((row) => ({
        ...row,
        kind:
          row.role === "curve"
            ? ("curve" as const)
            : row.creator
              ? ("dev" as const)
              : undefined,
        role:
          row.role === "curve"
            ? "Bonding curve"
            : row.creator
              ? "Dev wallet"
              : undefined,
      })),
    };
  }, [token, pool, ledger, real.data]);
  const loading = Boolean(token.testnet && !data && real.pending.detail);
  const { toast } = useToast();
  const [selectedPage, setSelectedPage] = useState(0);
  const [pageSize, setPageSize] = useState<TokenListPageSize>(
    TOKEN_LIST_DEFAULT_PAGE_SIZE,
  );
  const [query, setQuery] = useState("");
  const walletLabel = useTokenWalletLabel();
  const filtered =
    data?.rows.filter((row) =>
      tokenWalletMatches(
        query,
        row.address,
        walletLabel(row.address),
        row.role,
      ),
    ) ?? [];
  const page = tokenListPagination(filtered.length, selectedPage, pageSize);
  const visibleRows = filtered.slice(page.start, page.end);
  const chain = getTokenChain(token);
  async function copy(address: string) {
    try {
      await navigator.clipboard.writeText(address);
      toast({ title: "Address copied", variant: "success" });
    } catch {
      toast({ title: "Could not copy address", variant: "error" });
    }
  }
  const pagination = (
    <TokenListPagination
      itemLabel="available holders"
      label={tr("Holders")}
      onPageChange={setSelectedPage}
      onPageSizeChange={(size) => {
        setPageSize(size);
        setSelectedPage(0);
      }}
      page={page.page}
      pageSize={pageSize}
      total={filtered.length}
    />
  );

  return (
    <div>
      <div className={styles.tableToolbar}>
        <span aria-live="polite" className={styles.resultCount}>
          {loading ? (
            tr("Loading holders…")
          ) : (
            <>
              {data ? data.totalHolders.toLocaleString("en-US") : "—"}
              {tr(" holders")}
            </>
          )}
        </span>
        <TokenWalletSearch
          label={tr("Search holders by wallet or trader")}
          onChange={(value) => {
            setQuery(value);
            setSelectedPage(0);
          }}
          value={query}
        />

        <TokenHolderMap token={token} />
      </div>
      <div aria-busy={loading || undefined} className={styles.tableViewport}>
        <table className={styles.table}>
          <caption className="sr-only">
            {token.testnet ? "" : tr("Sample ")}
            {token.symbol}
            {tr(" holder distribution")}
          </caption>
          <thead>
            <tr>
              <th scope="col">{tr("Rank")}</th>
              <th scope="col">{tr("Holder")}</th>
              <th scope="col">{tr("Share of supply")}</th>
              <th className={styles.right} scope="col">
                {tr("Holding")}
              </th>
              <th className={styles.right} scope="col">
                <span className="sr-only">{tr("Address actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <TokenTableLoadingRows
                columns={["rank", "holder", "share", "holding", "actions"]}
              />
            )}
            {visibleRows.map((row) => {
              const href = token.testnet
                ? `${testnetTokenExplorer(token)}/address/${row.address}`
                : chain &&
                  profileWalletExplorerHref({ address: row.address, chain });
              return (
                <tr key={row.address}>
                  <td>
                    {(data?.rows.findIndex(
                      (item) => item.address === row.address,
                    ) ?? 0) + 1}
                  </td>
                  <td>
                    <Holder
                      address={row.address}
                      kind={row.kind}
                      role={row.role}
                    />
                  </td>
                  <td>
                    <div className={styles.percentage}>
                      <span>
                        <AnimatedNumber
                          value={`${row.percentage.toLocaleString("en-US", {
                            maximumFractionDigits: 2,
                          })}%`}
                        />
                      </span>
                      <span aria-hidden="true" className={styles.bar}>
                        <span style={{ width: `${row.percentage}%` }} />
                      </span>
                    </div>
                  </td>
                  <td className={styles.right}>
                    <AnimatedNumber
                      value={formatTokenQuantity(row.quantity) ?? "—"}
                    />{" "}
                    <span className="text-muted-foreground">
                      {token.symbol}
                    </span>
                  </td>
                  <td className={styles.right}>
                    <span className={styles.addressActions}>
                      <Tooltip>
                        <TooltipTrigger
                          aria-label={tr("Copy address {value0}", {
                            value0: row.address,
                          })}
                          className={styles.iconButton}
                          onClick={() => void copy(row.address)}
                        >
                          <Copy aria-hidden="true" />
                        </TooltipTrigger>
                        <TooltipContent>{tr("Copy address")}</TooltipContent>
                      </Tooltip>
                      {href ? (
                        <Tooltip>
                          <TooltipTrigger
                            aria-label={tr(
                              "View address on explorer (opens in a new tab)",
                            )}
                            className={styles.iconButton}
                            render={
                              <a
                                href={href}
                                rel="noopener noreferrer"
                                target="_blank"
                              />
                            }
                          >
                            <ArrowRightUp aria-hidden="true" />
                          </TooltipTrigger>
                          <TooltipContent>
                            {tr("View on explorer")}
                          </TooltipContent>
                        </Tooltip>
                      ) : null}
                    </span>
                  </td>
                </tr>
              );
            })}
            {!loading && !visibleRows.length && (
              <tr>
                <td className={styles.empty} colSpan={5}>
                  {!data
                    ? tr("Holder data for this token is not connected yet.")
                    : query.trim()
                      ? tr("No holders match this wallet or trader.")
                      : tr("No holder distribution yet")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className={loading ? "invisible" : undefined}>{pagination}</div>
      <p className={loading ? `${styles.footnote} invisible` : styles.footnote}>
        <AnimatedNumber
          value={
            data
              ? data.shownPercent.toLocaleString("en-US", {
                  maximumFractionDigits: 2,
                })
              : "—"
          }
        />

        {tr(
          token.testnet
            ? "% of token supply represented in the available distribution."
            : "% of the 1B token supply represented in this distribution.",
        )}
      </p>
    </div>
  );
}
