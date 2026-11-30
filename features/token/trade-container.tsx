"use client";
import { useLocale } from "@/components/layout/locale-provider";

import { AutoHeight } from "@/components/ui/auto-height";
import { SlidingSegment } from "@/components/ui/sliding-segment";
import type { Token } from "@/constants/types";
import BuyTokenForm from "./buy-token-form";
import SellTokenForm from "./sell-token-form";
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
        <h2 className={styles.tradeHeading}>
          {tr("Trade ")}
          {token.symbol}
        </h2>
      )}
      <div className={styles.tradeControls}>
        <SlidingSegment
          className={styles.tradeSegment}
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
