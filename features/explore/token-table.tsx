/** biome-ignore-all lint/a11y/noNoninteractiveTabindex: The table overflow viewport must be keyboard-focusable so all columns can be scrolled. */
"use client";

import {
  ArrowDown,
  ArrowUp,
  SortVertical,
  VerifiedCheck,
} from "@solar-icons/react-perf/BoldDuotone";
import { motion, useReducedMotion } from "framer-motion";
import ImageComponent from "@/components/image-component";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { useNavigationEntranceReady } from "@/components/layout/navigation-content";
import Link from "@/components/layout/navigation-link";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { CreatorLink } from "@/features/profile/creator-identity";
import { tokenHref } from "@/lib/record-identity";
import { getTokenChain, TOKEN_CHAINS, tokenChainKey } from "@/lib/token-chains";
import type { TokenSort } from "@/lib/token-discovery";
import AnimatedTokenValue from "./animated-token-value";
import ChangePeriodSelect from "./change-period-select";
import styles from "./explore.module.css";
import type { ExploreDisplay } from "./explore-controls";
import TokenBondingProgress from "./token-bonding-progress";
import { TokenChainBadge } from "./token-chain-badge";
import TokenChangeBadge from "./token-change-badge";
import TokenFavoriteButton from "./token-favorite-button";
import type { SampleTokenPeriod } from "./token-history-demo";
import { tokenDemoMetrics } from "./token-metrics-demo";
import TokenSparkline from "./token-sparkline";

function ExplainedHeading({
  label,
  explanation,
}: {
  label: string;
  explanation: string;
}) {
  const { t: tr } = useLocale();

  return (
    <Tooltip>
      <TooltipTrigger render={<span className="cursor-default" />}>
        {tr(label)}
      </TooltipTrigger>
      <TooltipContent sideOffset={7}>{explanation}</TooltipContent>
    </Tooltip>
  );
}

export default function TokenTable({
  tokens,
  sort,
  onSort,
  display,
  changePeriod,
  onPeriodChange,
}: {
  tokens: readonly Token[];
  sort: TokenSort;
  onSort: (sort: TokenSort) => void;
  display: ExploreDisplay;
  changePeriod: SampleTokenPeriod;
  onPeriodChange: (period: SampleTokenPeriod) => void;
}) {
  const { locale, t } = useLocale();
  const currency = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  });
  const count = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  function ageLabel(seconds: number | undefined) {
    if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0)
      return "—";
    const [divisor, unit] =
      seconds >= 86_400
        ? [86_400, "day"]
        : seconds >= 3600
          ? [3600, "hour"]
          : seconds >= 60
            ? [60, "minute"]
            : [1, "second"];
    return new Intl.NumberFormat(locale, {
      style: "unit",
      unit,
      unitDisplay: "narrow",
      maximumFractionDigits: 0,
    }).format(Math.floor(seconds / Number(divisor)));
  }
  const SortIcon =
    sort === "market-cap-desc"
      ? ArrowDown
      : sort === "market-cap-asc"
        ? ArrowUp
        : SortVertical;
  const reduceMotion = useReducedMotion();
  const ready = useNavigationEntranceReady();
  const { allowed } = useAnimationPreferences();
  const entrances = allowed("entrances") && !reduceMotion;
  return (
    <motion.section
      aria-label={`${t("Token table")}. ${t("Scroll horizontally for more columns")}`}
      className={styles.tableViewport}
      layoutScroll
      tabIndex={0}
    >
      <table className={styles.table} data-compact={display.compact}>
        <caption className="sr-only">{t("Explore tokens")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("Token")}</th>
            <th scope="col">{t("Graph")}</th>
            <th scope="col">{t("Chain")}</th>
            {display.creators ? <th scope="col">{t("Creator")}</th> : null}
            <th
              aria-sort={
                sort === "market-cap-desc"
                  ? "descending"
                  : sort === "market-cap-asc"
                    ? "ascending"
                    : "none"
              }
              scope="col"
            >
              <button
                aria-label={t("Sort by market cap")}
                className={styles.sortButton}
                onClick={() =>
                  onSort(
                    sort === "default"
                      ? "market-cap-desc"
                      : sort === "market-cap-desc"
                        ? "market-cap-asc"
                        : "default",
                  )
                }
                type="button"
              >
                {t("Market cap")} <SortIcon aria-hidden="true" size={15} />
              </button>
            </th>
            <th scope="col">{t("Bonding curve")}</th>
            {display.change ? (
              <th scope="col">
                <ChangePeriodSelect
                  onValueChange={onPeriodChange}
                  value={changePeriod}
                />
              </th>
            ) : null}
            {display.ath ? (
              <th
                aria-label={`${t("ATH market cap")}: ${t("Highest total market cap in USD, not the price of one token.")}`}
                scope="col"
              >
                <ExplainedHeading
                  explanation={t(
                    "Highest total market cap in USD, not the price of one token.",
                  )}
                  label={t("ATH market cap")}
                />
              </th>
            ) : null}
            {display.age ? (
              <th
                aria-label={`${t("Age")}: ${t("Time since the token launched.")}`}
                scope="col"
              >
                <ExplainedHeading
                  explanation={t("Time since the token launched.")}
                  label={t("Age")}
                />
              </th>
            ) : null}
            {display.transactions ? (
              <th scope="col">{t("Transactions")}</th>
            ) : null}
            {display.volume ? (
              <th
                aria-label={`${t("24h volume")}: ${t("Total trading volume over the last 24 hours, in USD.")}`}
                scope="col"
              >
                <ExplainedHeading
                  explanation={t(
                    "Total trading volume over the last 24 hours, in USD.",
                  )}
                  label={t("24h volume")}
                />
              </th>
            ) : null}
            <th scope="col">
              <span className="sr-only">{t("Wishlist")}</span>
            </th>
            <th scope="col">{t("Verified")}</th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((token) => {
            const chain = getTokenChain(token);
            const metrics = tokenDemoMetrics(token);
            const key = tokenChainKey(token);
            const cap = token.testnet
              ? token.testnet.valuationUsd
              : token.marketCap;
            const ath = token.testnet
              ? token.testnet.allTimeValuationHighUsd
              : metrics.athMarketCap;
            const volume = token.testnet
              ? token.testnet.volume24hUsd
              : metrics.volume24h;
            const transactions = token.testnet
              ? token.testnet.transactionCount
              : metrics.transactions;
            return (
              <motion.tr
                animate={{
                  opacity: entrances && !ready && !token.testnet ? 0 : 1,
                }}
                data-explore-market={token.testnet ? key : undefined}
                initial={entrances ? { opacity: 0 } : false}
                key={key}
                layout={allowed("updates") ? "position" : false}
                transition={{
                  duration: entrances ? 0.35 : 0,
                  layout: { duration: allowed("updates") ? 0.4 : 0 },
                }}
              >
                <td>
                  <Link
                    aria-label={`${t("View")} ${token.name} (${token.symbol})`}
                    className={styles.tableToken}
                    href={tokenHref(token)}
                    prefetch={false}
                  >
                    <span className={styles.tableArtWrap}>
                      <ImageComponent
                        alt=""
                        className={styles.tableArt}
                        height={40}
                        src={token.image}
                        width={40}
                      />

                      <TokenChainBadge
                        className={styles.tableChainBadge}
                        size={14}
                        token={token}
                      />
                    </span>
                    <span>
                      <strong>{token.name}</strong>
                      <span className={styles.ticker}>{token.symbol}</span>
                    </span>
                  </Link>
                </td>
                <td>
                  <TokenSparkline period={changePeriod} token={token} />
                </td>
                <td className={styles.tableChain}>
                  {chain ? TOKEN_CHAINS[chain].name : t("Unavailable")}
                </td>
                {display.creators ? (
                  <td>
                    {token.owner ? (
                      <CreatorLink
                        className={styles.tableCreator}
                        token={token}
                      />
                    ) : (
                      t("Unavailable")
                    )}
                  </td>
                ) : null}
                <td className={styles.numeric}>
                  <AnimatedTokenValue
                    value={
                      cap !== undefined && Number.isFinite(cap)
                        ? currency.format(cap)
                        : t("Unavailable")
                    }
                  />
                </td>
                <td>
                  <TokenBondingProgress value={token.bonded} />
                </td>
                {display.change ? (
                  <td>
                    <TokenChangeBadge period={changePeriod} token={token} />
                  </td>
                ) : null}
                {display.ath ? (
                  <td className={styles.numeric}>
                    <AnimatedTokenValue
                      value={ath === undefined ? "—" : currency.format(ath)}
                    />
                  </td>
                ) : null}
                {display.age ? (
                  <td className={styles.numeric}>
                    <AnimatedTokenValue value={ageLabel(metrics.ageSeconds)} />
                  </td>
                ) : null}
                {display.transactions ? (
                  <td className={styles.numeric}>
                    <AnimatedTokenValue
                      value={
                        transactions === undefined
                          ? "—"
                          : count.format(transactions)
                      }
                    />
                  </td>
                ) : null}
                {display.volume ? (
                  <td className={styles.numeric}>
                    <AnimatedTokenValue
                      value={
                        volume === undefined ? "—" : currency.format(volume)
                      }
                    />
                  </td>
                ) : null}
                <td>
                  <TokenFavoriteButton token={token} />
                </td>
                <td>
                  <span className={styles.verification}>
                    {token.verified ? (
                      <VerifiedCheck aria-hidden="true" size={18} />
                    ) : null}
                    {t(token.verified ? "Verified" : "Unverified")}
                  </span>
                </td>
              </motion.tr>
            );
          })}
        </tbody>
      </table>
    </motion.section>
  );
}
