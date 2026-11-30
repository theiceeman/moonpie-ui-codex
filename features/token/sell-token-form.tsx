"use client";

import TokenTradeForm, { type TradeFormProps } from "./token-trade-form";

export default function SellTokenForm(props: TradeFormProps) {
  return <TokenTradeForm {...props} direction="sell" />;
}
