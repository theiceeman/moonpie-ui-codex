import { Tokens } from "../constants/index.ts";
import type { Token } from "../constants/types.ts";
import { marketSeed } from "../features/demo/market-economics-demo.ts";
import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import {
  formatPaymentAmount,
  formatTokenQuantity,
} from "./token-amount-format.ts";
import { getTokenChain, TOKEN_CHAINS, tokenChainKey } from "./token-chains.ts";
import { demoTokenDetails } from "./token-detail-data.ts";
import { demoTokenActorAddress } from "./token-discussion-demo.ts";
import type { ObservedTokenTrade } from "./token-trade-history.ts";

export type SampleTokenTrade = ObservedTokenTrade &
  Readonly<{
    sampleAgeSeconds: number;
    quantity: string;
    payment: string;
    priceUsdExact: string;
  }>;
const approved = new Set(Tokens.map(tokenChainKey));

/** Fictional review links only; this adapter never supplies settlement metadata. */
export function demoTradeTransaction({
  token,
  eventId,
  source,
}: {
  token: Pick<Token, "id" | "chain">;
  eventId: string;
  source: "demo" | "wallet" | "public";
}) {
  const chain = getTokenChain(token);
  if (
    source !== "demo" ||
    !chain ||
    typeof eventId !== "string" ||
    !eventId.trim() ||
    eventId.length > 512
  )
    return;
  const key = `${tokenChainKey(token)}:${eventId}`;
  const hash = `0x${Array.from({ length: 8 }, (_, index) => marketSeed(`${key}:display-transaction:${index}`).toString(16).padStart(8, "0")).join("")}`;
  const origin =
    chain === "assetchain"
      ? "https://scan.assetchain.org"
      : "https://bscscan.com";
  return Object.freeze({
    hash,
    href: `${origin}/tx/${hash}`,
    label: `${hash.slice(2, 6)}…${hash.slice(-4)}`,
  });
}

/** Separate illustrative rows, not observations, wallet settlement or chain transactions. */
export function demoTokenTrades(token: Token): readonly SampleTokenTrade[] {
  const key = tokenChainKey(token);
  const chain = getTokenChain(token);
  if (!chain || !approved.has(key)) return Object.freeze([]);
  // Seed records retain their original example price while live observations grow.
  const fixture = Tokens.find((candidate) => tokenChainKey(candidate) === key);
  const details = fixture && demoTokenDetails(fixture);
  const price =
    details?.priceUsdExact && bridgeAmountToUnits(details.priceUsdExact, 18);
  const rate = details && bridgeAmountToUnits(details.paymentUsdExact, 18);
  if (!price || !rate) return Object.freeze([]);
  const scale = BigInt(10) ** BigInt(18);
  const maximumQuantities = [
    2_500_000, 1_400_000, 900_000, 4_200_000, 1_800_000, 600_000,
  ];

  return Object.freeze(
    ["125", "72.5", "48", "230", "96.25", "35"].map((desiredPayment, index) => {
      const desired = bridgeAmountToUnits(desiredPayment, 18) as bigint;
      // Tiny legacy market-cap examples must never imply trades above fixed supply.
      const limit = (BigInt(maximumQuantities[index]) * scale * price) / rate;
      const paymentUnits = desired < limit ? desired : limit;
      const payment = bridgeAmountFromUnits(paymentUnits, 18);
      const quantity = bridgeAmountFromUnits((paymentUnits * rate) / price, 18);
      return Object.freeze({
        id: `${key}:illustrative-trade:${index}`,
        side: index % 3 === 1 ? ("sell" as const) : ("buy" as const),
        quantityLabel: formatTokenQuantity(quantity) as string,
        paymentLabel: formatPaymentAmount(payment) as string,
        paymentSymbol: TOKEN_CHAINS[chain].paymentSymbol,
        actorAddress: demoTokenActorAddress(key, 40 + index),
        sampleAgeSeconds: 60 * (index * 3 + 1),
        quantity,
        payment,
        priceUsdExact: details?.priceUsdExact as string,
      });
    }),
  );
}
