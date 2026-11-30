"use client";
import { Settings } from "@solar-icons/react-perf/category/settings/BoldDuotone";
import { useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { SlidingSegment } from "@/components/ui/sliding-segment";
import type { Token } from "@/constants/types";
import { supportsProtectedTestnetCurve } from "@/lib/testnet/config";
import BuyTokenForm from "./buy-token-form";
import SellTokenForm from "./sell-token-form";
import { useTokenData } from "./token-data-provider";
import styles from "./token-detail.module.css";
import { TradeWorkspaceProvider, useTradeWorkspace } from "./trade-workspace";

export default function TradeContainer({
  token,
  inSheet = false,
}: {
  token: Token;
  inSheet?: boolean;
}) {
  const { t: tr } = useLocale();

  const workspace = useTradeWorkspace();
  if (!workspace)
    return (
      <TradeWorkspaceProvider token={token}>
        <TradeContainer inSheet={inSheet} token={token} />
      </TradeWorkspaceProvider>
    );

  const formProps = {
    token,
    balances: workspace.balances,
    onSettled: (quote: Parameters<typeof workspace.settle>[0]) =>
      workspace.settle(quote),
    onFocusRestored: workspace.clearHandoffFocus,
  };
  return (
    <AutoHeight
      aria-label={tr("Trade {value0}", { value0: token.symbol })}
      as="section"
      className={styles.tradeCard}
      data-in-sheet={inSheet || undefined}
    >
      {!inSheet && (
        <div className={styles.tradeHeader}>
          <h2 className={styles.tradeHeading}>
            {tr("Trade ")}
            {token.symbol}
          </h2>
          <TradeSettings token={token} />
        </div>
      )}
      <div className={styles.tradeControls}>
        <div hidden={workspace.tradeLocked}>
          <SlidingSegment
            className={styles.tradeSegment}
            disabled={workspace.tradeLocked}
            label={tr("Trade direction")}
            onValueChange={(value) => {
              if (value === "buy" || value === "sell")
                workspace.setDirection(value);
            }}
            optionClassName={styles.tradeSegmentOption}
            options={[
              { value: "buy", label: "Buy" },
              { value: "sell", label: "Sell" },
            ]}
            tone={workspace.direction}
            value={workspace.direction}
          />
        </div>

        {workspace.direction === "buy" ? (
          <BuyTokenForm
            {...formProps}
            amount={workspace.drafts.buy}
            onAmountChange={(amount) => workspace.setDraft("buy", amount)}
            onRequestHandoffFocus={() => workspace.requestHandoffFocus("buy")}
            restoreFocus={workspace.focusDirection === "buy"}
          />
        ) : (
          <SellTokenForm
            {...formProps}
            amount={workspace.drafts.sell}
            onAmountChange={(amount) => workspace.setDraft("sell", amount)}
            onRequestHandoffFocus={() => workspace.requestHandoffFocus("sell")}
            restoreFocus={workspace.focusDirection === "sell"}
          />
        )}
      </div>
    </AutoHeight>
  );
}

export function TradeSettings({ token }: { token: Token }) {
  const { t: tr } = useLocale();
  const workspace = useTradeWorkspace();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customSlippage, setCustomSlippage] = useState<string>();
  const actual = useTokenData();

  if (!token.testnet || !workspace) return null;
  const curve =
    workspace.tradeRoute === "curve" ||
    (workspace.tradeRoute === "unknown" &&
      (actual.data?.bonded === false ||
        (actual.data?.bonded === undefined && token.bonded < 100)));
  const slippageDisabled =
    curve && !supportsProtectedTestnetCurve(token.chain, token.testnet.factory);
  return (
    <div hidden={workspace.tradeLocked}>
      <ResponsivePanel
        onOpenChange={setSettingsOpen}
        open={settingsOpen && !workspace.tradeLocked}
        title={tr("Trading settings")}
        trigger={
          <Button
            aria-label={tr("Trading settings")}
            disabled={workspace.tradeLocked}
            size="icon"
            variant="ghost"
          >
            <Settings aria-hidden="true" size={20} />
          </Button>
        }
      >
        <div className={styles.tradeSettings}>
          {slippageDisabled ? (
            <p>
              {tr(
                "{value0} uses a legacy bonding curve. Slippage protection is available on new curves.",
                { value0: token.symbol },
              )}
            </p>
          ) : (
            <>
              <span>{tr("Slippage tolerance")}</span>
              <SlidingSegment
                label={tr("Slippage tolerance")}
                onValueChange={(value) => {
                  setCustomSlippage(undefined);
                  workspace.setSlippageBps(Number(value));
                }}
                options={[
                  { value: "10", label: "0.1%" },
                  { value: "50", label: "0.5%" },
                  { value: "100", label: "1%" },
                ]}
                value={String(workspace.slippageBps)}
              />
              <label className={styles.slippageInput}>
                <span>{tr("Custom")}</span>
                <span>
                  <input
                    aria-label={tr("Custom slippage tolerance")}
                    inputMode="decimal"
                    max={50}
                    min={0}
                    onBlur={() => setCustomSlippage(undefined)}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (/^\d{0,2}(?:\.\d{0,2})?$/.test(value)) {
                        setCustomSlippage(value);
                        if (value && Number(value) <= 50)
                          workspace.setSlippageBps(
                            Math.round(Number(value) * 100),
                          );
                      }
                    }}
                    step="0.1"
                    type="text"
                    value={customSlippage ?? workspace.slippageBps / 100}
                  />
                  %
                </span>
              </label>
            </>
          )}
        </div>
      </ResponsivePanel>
    </div>
  );
}
