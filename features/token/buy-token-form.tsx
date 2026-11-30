"use client";

import TokenTradeForm, { type TradeFormProps } from "./token-trade-form";

export default function BuyTokenForm(props: TradeFormProps) {
  return <TokenTradeForm {...props} direction="buy" />;
}
