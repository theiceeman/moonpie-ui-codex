import type { Token } from "../constants/types.ts";
import {
  MARKET_SUPPLY_UNITS,
  type MarketPool,
} from "../features/demo/market-economics-demo.ts";
import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import { isDemoWalletAccount } from "./demo-wallet-identities.ts";
import { demoTokenDetails } from "./token-detail-data.ts";
import {
  type DemoHolderSnapshot,
  getDemoHolderGraph,
} from "./token-holder-ledger.ts";
import {
  type TokenTradeBalanceEvidence,
  type TokenTradeContext,
  tokenTradeContextKey,
} from "./token-trade-bar.ts";

const scale = BigInt(10) ** BigInt(18);
const issuedQualifications = new WeakSet<object>();

export type MoonTalkQualification = Readonly<{
  contextKey: string;
}>;

export type MoonTalkContext = TokenTradeContext &
  Readonly<{
    token: Token;
    authenticated: boolean;
    balanceEvidence?: TokenTradeBalanceEvidence;
  }>;

export type MoonTalkPolicy = Readonly<{
  canPost: boolean;
  isHolder: boolean;
  qualified: boolean;
  positionClosed: boolean;
  reason: "connect" | "verify" | "unknown" | "insufficient" | "eligible";
  quantity?: string;
  valueUsd?: string;
}>;

/** Exact current marks only: a rounded dollar or an earlier purchase is not proof. */
function holdingValue(token: Token, quantity: string) {
  const units = bridgeAmountToUnits(quantity, 18);
  if (units === undefined || units > MARKET_SUPPLY_UNITS) return;
  const priceUsd = demoTokenDetails(token)?.priceUsdExact;
  const price = priceUsd ? bridgeAmountToUnits(priceUsd, 18) : undefined;
  const product = price ? units * price : undefined;
  return Object.freeze({
    quantity: bridgeAmountFromUnits(units, 18),
    valueUsd:
      product === undefined
        ? undefined
        : bridgeAmountFromUnits(product / scale, 18),
    isHolder: units > BigInt(0),
    meetsMinimum: product !== undefined && product >= scale * scale,
  });
}

function matchingQualification(
  context: MoonTalkContext,
  qualification?: MoonTalkQualification,
) {
  return (
    typeof qualification === "object" &&
    qualification !== null &&
    issuedQualifications.has(qualification) &&
    qualification.contextKey === tokenTradeContextKey(context)
  );
}

/**
 * Demo entry requires current route/session inventory worth at least $1. Once
 * qualified, that exact account/token session keeps access after a sale. The
 * production service must persist eligibility and verify entry holdings/valuation
 * atomically; this client receipt never authorizes a real-wallet message.
 */
export function moonTalkPolicy(
  context: MoonTalkContext,
  qualification?: MoonTalkQualification,
): MoonTalkPolicy {
  const unavailable = {
    canPost: false,
    isHolder: false,
    qualified: false,
    positionClosed: false,
  };
  if (
    context.source === "public" ||
    !context.account ||
    !/^0x[\da-f]{40}$/i.test(context.account)
  )
    return { ...unavailable, reason: "connect" };
  if (context.source !== "demo" || !isDemoWalletAccount(context.account))
    return { ...unavailable, reason: "unknown" };
  if (!context.authenticated) return { ...unavailable, reason: "verify" };
  if (
    typeof context.sessionKey !== "string" ||
    !context.sessionKey.trim() ||
    context.sessionKey.length > 512
  )
    return { ...unavailable, reason: "unknown" };
  const holding =
    context.balanceEvidence?.contextKey === tokenTradeContextKey(context)
      ? holdingValue(context.token, context.balanceEvidence.quantity)
      : undefined;
  const qualified =
    matchingQualification(context, qualification) ||
    holding?.meetsMinimum === true;
  return Object.freeze({
    canPost: qualified,
    isHolder: holding?.isHolder ?? false,
    qualified,
    positionClosed: qualified && holding?.quantity === "0",
    reason: qualified
      ? "eligible"
      : holding?.valueUsd === undefined
        ? "unknown"
        : "insufficient",
    quantity: holding?.quantity,
    valueUsd: holding?.valueUsd,
  });
}

/** Opaque, session-local proof issued only after exact current qualification. */
export function qualifyMoonTalk(
  context: MoonTalkContext,
  existing?: MoonTalkQualification,
): MoonTalkQualification | undefined {
  if (matchingQualification(context, existing)) return existing;
  if (!moonTalkPolicy(context).canPost) return;
  const receipt = Object.freeze({ contextKey: tokenTradeContextKey(context) });
  issuedQualifications.add(receipt);
  return receipt;
}

/** Public author badges use only the coherent public ledger, never private buys. */
export function demoMoonTalkAuthorHolding({
  token,
  address,
  pool,
  ledger,
}: {
  token: Token;
  address: string;
  pool?: MarketPool;
  ledger?: DemoHolderSnapshot;
}) {
  if (!/^0x[\da-f]{40}$/i.test(address)) return;
  const snapshot = getDemoHolderGraph(token, pool, ledger);
  if (
    snapshot?.nodes.some(
      (node) =>
        node.role !== "wallet" && node.address === address.toLowerCase(),
    )
  )
    return;
  const row = snapshot?.nodes.find(
    (node) => node.role === "wallet" && node.address === address.toLowerCase(),
  );
  const knownClosed =
    snapshot?.coverage.complete &&
    snapshot.transfers.some(
      (transfer) =>
        transfer.to === address.toLowerCase() ||
        transfer.from === address.toLowerCase(),
    );
  const holding = row
    ? holdingValue(token, row.quantity)
    : knownClosed
      ? holdingValue(token, "0")
      : undefined;
  return holding
    ? Object.freeze({ ...holding, positionClosed: !holding.isHolder })
    : undefined;
}
