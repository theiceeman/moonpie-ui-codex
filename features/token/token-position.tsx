"use client";

import { InfoCircle } from "@solar-icons/react-perf/BoldDuotone";
import { ChatRoundDots } from "@solar-icons/react-perf/category/messages/BoldDuotone";
import { useSyncExternalStore } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { LoadingRegion } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { tokenChainKey } from "@/lib/token-chains";
import { demoTokenDetails } from "@/lib/token-detail-data";
import { tokenPositionDisplay } from "@/lib/token-position-demo";
import styles from "./token-position.module.css";
import { useTradeWorkspace } from "./trade-workspace";

const subscribeHydration = () => () => {};
const clientHydrated = () => true;
const serverHydrated = () => false;

/** Private sample inventory, marked at the same price as the token and chart. */
export function TokenPosition({ token }: { token: Token }) {
  const { t } = useLocale();
  const wallet = useWallet();
  const demo = useLaunchpadDemo();
  const market = useMarketDemo();
  const workspace = useTradeWorkspace();
  // Restored provider state must not change a late-hydrating consumer's SSR tree.
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    clientHydrated,
    serverHydrated,
  );
  const account = wallet.address ?? demo.account;
  const position =
    !wallet.address && demo.preview ? workspace?.position : undefined;
  const details = demoTokenDetails(token, market.pools[tokenChainKey(token)]);
  const display = position
    ? tokenPositionDisplay(position, details?.priceUsdExact)
    : undefined;
  const quantity = position
    ? formatTokenQuantity(position.balances.token)
    : undefined;
  // Keep a real, sub-display-unit return visible without rounding it up.
  const percentage = display?.percentage?.replace(/^([+−])0\.00%$/, "$1<0.01%");
  const pnl = display?.pnl?.replace(
    /^([+−])\$0\.00$/,
    (_value, sign: string) => `${sign}<$0.01`,
  );

  return (
    <section aria-label={t("My position")} className={styles.card}>
      <h2 className={styles.heading}>{t("My position")}</h2>
      {!hydrated ? (
        <LoadingRegion className={styles.loading} label={t("Loading position")}>
          <Skeleton className={styles.loadingValue} />
          <Skeleton className={styles.loadingQuantity} />
          <Skeleton className={styles.loadingComparison} />
        </LoadingRegion>
      ) : !account ? (
        <div className={styles.empty}>
          <ChatRoundDots aria-hidden="true" size={30} />
          <p>{t("Your position will appear here.")}</p>
        </div>
      ) : position && quantity ? (
        <>
          <div className={styles.balance}>
            <p className={styles.value}>
              <AnimatedNumber value={display?.total ?? "—"} />
            </p>
            <p className={styles.quantity}>
              <AnimatedNumber value={`${quantity} ${token.symbol}`} />
            </p>
          </div>
          <div className={styles.comparison}>
            <div className={styles.comparisonHead}>
              <span className={styles.pnlLabel}>{t("Session P&L")}</span>
              <Tooltip>
                <TooltipTrigger
                  aria-label={t("About session P&L")}
                  className={styles.help}
                  render={<button type="button" />}
                >
                  <InfoCircle aria-hidden="true" size={17} />
                </TooltipTrigger>
                <TooltipContent>
                  {t(
                    "Change since this session started, including confirmed local buys, sells and fees. Starting holdings use their value at session start, not their historical acquisition cost. The percentage compares the change with that starting value plus purchases.",
                  )}
                </TooltipContent>
              </Tooltip>
            </div>
            <p className={styles.pnl} data-direction={display?.direction}>
              <AnimatedNumber className={styles.pnlValue} value={pnl ?? "—"} />
              {percentage && (
                <AnimatedNumber
                  className={styles.percentage}
                  value={`(${percentage})`}
                />
              )}
            </p>
            <p className={styles.pnlCaption}>{t("Since session start")}</p>
          </div>
        </>
      ) : (
        <div className={styles.state}>
          <p>{t("Unavailable")}</p>
          <p className={styles.support}>
            {t("Position data is unavailable for this account.")}
          </p>
        </div>
      )}
    </section>
  );
}
