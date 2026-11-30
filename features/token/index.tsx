"use client";

import { type ComponentProps, useEffect, useState } from "react";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import MediaGate from "@/components/media-gate";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useWallet } from "@/features/wallet/wallet-provider";
import { getTokenChain, tokenChainKey } from "@/lib/token-chains";
import { tokenPageTitle } from "@/lib/token-page-title";
import type { TestnetTokenDetailData } from "@/lib/token-testnet-data";
import { TokenDataProvider, useTokenData } from "./token-data-provider";
import { TokenDataUnavailable } from "./token-data-unavailable";
import styles from "./token-detail.module.css";
import TokenGroupLayout from "./token-group-layout";
import { TokenTradeLoading } from "./token-loading";
import { type TokenChartMetric, TokenMarketChart } from "./token-market-chart";
import TokenOverview from "./token-overview";
import { TokenPosition } from "./token-position";
import TokenProgress from "./token-progress";
import TradeContainer from "./trade-container";
import { TradeWorkspaceProvider, useTradeWorkspace } from "./trade-workspace";
import TraderDrawer from "./trader-drawer";

export default function TokenDetails({
  token: initialToken,
  initialData,
}: {
  token: Token;
  initialData?: TestnetTokenDetailData;
}) {
  const mode = useExecutionMode();
  const market = useMarketDemo();
  const token =
    market.tokens.find(
      (record) => tokenChainKey(record) === tokenChainKey(initialToken),
    ) ?? initialToken;
  if (mode !== "demo" && !(mode === "testnet" && token.testnet))
    return <TokenDataUnavailable />;
  return (
    <TokenDetailContent
      initialData={initialData}
      key={tokenChainKey(token)}
      token={token}
    />
  );
}

function TokenDetailContent({
  token,
  initialData,
}: {
  token: Token;
  initialData?: TestnetTokenDetailData;
}) {
  const { t: tr } = useLocale();

  const { allowed } = useAnimationPreferences();
  const { preview, account, sessionKey, alignSampleNetwork } =
    useLaunchpadDemo();
  const chain = getTokenChain(token);
  const [metric, setMetric] = useState<TokenChartMetric>("price");
  const pageTitle = tokenPageTitle(token);
  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);
  useEffect(() => {
    if (preview && account && sessionKey.startsWith("sample:") && chain)
      alignSampleNetwork(chain);
    // Network itself is deliberately excluded: a manual mismatch on this
    // mounted token remains available for the explicit wallet-switch flow.
  }, [preview, account, sessionKey, chain, alignSampleNetwork]);
  return (
    <TokenDataProvider initialData={initialData} token={token}>
      <TradeWorkspaceProvider token={token}>
        <TokenDetailReadiness
          className={styles.page}
          data-motion-disabled={!allowed("entrances") || undefined}
          data-updates-disabled={!allowed("updates") || undefined}
        >
          <div className={styles.workspace}>
            <div className={styles.main}>
              <div className={styles.overview}>
                <TokenOverview
                  metric={metric}
                  onMetricChange={setMetric}
                  token={token}
                />
              </div>
              <div className={styles.chart}>
                <ChartWithPurchases
                  metric={metric}
                  onMetricChange={setMetric}
                  token={token}
                />
              </div>
              <div className={styles.activity}>
                <TokenGroupLayout token={token} />
              </div>
            </div>
            <aside
              aria-label={tr("Trading and token progress")}
              className={styles.side}
            >
              <MediaGate
                fallback={
                  <div className={styles.desktopTradePending}>
                    <TokenTradeLoading critical />
                  </div>
                }
                query="(min-width: 75rem)"
              >
                <TradeContainer token={token} />
              </MediaGate>
              <TokenPosition token={token} />
              <TokenProgress token={token} />
            </aside>
          </div>

          <MediaGate query="(width < 75rem)">
            <div className="relative">
              <TraderDrawer token={token} />
            </div>
          </MediaGate>
        </TokenDetailReadiness>
      </TradeWorkspaceProvider>
    </TokenDataProvider>
  );
}

function TokenDetailReadiness(props: ComponentProps<"div">) {
  const mode = useExecutionMode();
  const wallet = useWallet();
  const { pending } = useTokenData();
  const trade = useTradeWorkspace();
  const loading =
    mode === "testnet" &&
    (wallet.restoring ||
      pending.detail ||
      trade?.realBalances?.paymentStatus === "loading" ||
      trade?.realBalances?.tokenStatus === "loading");
  return <div {...props} data-navigation-pending={loading || undefined} />;
}

function ChartWithPurchases({
  token,
  metric,
  onMetricChange,
}: {
  token: Token;
  metric: TokenChartMetric;
  onMetricChange: (metric: TokenChartMetric) => void;
}) {
  return (
    <TokenMarketChart
      metric={metric}
      onMetricChange={onMetricChange}
      token={token}
    />
  );
}
