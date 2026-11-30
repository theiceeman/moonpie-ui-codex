"use client";

import { useEffect, useState } from "react";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import MediaGate from "@/components/media-gate";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { getTokenChain, tokenChainKey } from "@/lib/token-chains";
import { tokenPageTitle } from "@/lib/token-page-title";

import styles from "./token-detail.module.css";
import TokenGroupLayout from "./token-group-layout";
import { TokenTradeLoading } from "./token-loading";
import { type TokenChartMetric, TokenMarketChart } from "./token-market-chart";
import TokenOverview from "./token-overview";
import { TokenPosition } from "./token-position";
import TokenProgress from "./token-progress";
import TradeContainer from "./trade-container";
import { TradeWorkspaceProvider } from "./trade-workspace";
import TraderDrawer from "./trader-drawer";

export default function TokenDetails({
  token: initialToken,
}: {
  token: Token;
}) {
  const market = useMarketDemo();
  const token =
    market.tokens.find(
      (record) => tokenChainKey(record) === tokenChainKey(initialToken),
    ) ?? initialToken;
  return <TokenDetailContent key={tokenChainKey(token)} token={token} />;
}

function TokenDetailContent({ token }: { token: Token }) {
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
    <TradeWorkspaceProvider token={token}>
      <div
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
      </div>
    </TradeWorkspaceProvider>
  );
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
