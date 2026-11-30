import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import { DEMO_WALLET_ACCOUNTS } from "./demo-wallet-identities.ts";
import {
  type DemoSessionWallet,
  isDemoSessionWallet,
} from "./launchpad-demo-session.ts";
import { TOKEN_CHAINS } from "./token-chains.ts";
import { DEMO_TRADE_DECIMALS, type DemoTradeRequest } from "./trade-demo.ts";

export const DEMO_ALLOWANCE_LIMIT = 128;
export type DemoAllowanceContext = Readonly<{
  source: "demo" | "wallet" | "public";
  wallet: DemoSessionWallet;
  request: DemoTradeRequest;
}>;
export type DemoTradeAllowance = Readonly<{
  key: string;
  remaining: string;
}>;

/** Logical fixture identity, never a deployed contract address or an API input. */
export function demoTradeAllowanceKey(context: DemoAllowanceContext) {
  const { request, source, wallet } = context;
  if (
    source !== "demo" ||
    !isDemoSessionWallet(wallet) ||
    request.account?.toLowerCase() !== DEMO_WALLET_ACCOUNTS[wallet] ||
    (request.network !== "assetchain" && request.network !== "bnb") ||
    typeof request.tokenId !== "string" ||
    !request.tokenId.trim() ||
    request.tokenId.length > 256 ||
    (request.direction !== "buy" && request.direction !== "sell")
  )
    return;
  const asset =
    request.direction === "buy"
      ? `payment:${TOKEN_CHAINS[request.network].paymentSymbol}`
      : `token:${request.tokenId}`;
  const spender = `demo:curve:${request.network}:${request.tokenId}`;
  return JSON.stringify([
    "demo",
    wallet,
    DEMO_WALLET_ACCOUNTS[wallet],
    request.network,
    asset,
    spender,
  ]);
}

export function demoTradeAllowanceAmount(
  allowances: readonly DemoTradeAllowance[],
  context: DemoAllowanceContext,
): string {
  const key = demoTradeAllowanceKey(context);
  if (!key) return "0";
  return allowances.find((entry) => entry.key === key)?.remaining ?? "0";
}

export function demoTradeNeedsApproval(
  allowances: readonly DemoTradeAllowance[],
  context: DemoAllowanceContext,
): boolean {
  const amount = bridgeAmountToUnits(
    context.request.amount,
    DEMO_TRADE_DECIMALS,
  );
  const available = bridgeAmountToUnits(
    demoTradeAllowanceAmount(allowances, context),
    DEMO_TRADE_DECIMALS,
  );
  return !amount || available === undefined || amount > available;
}

/** Finite reusable limit: the known spend-asset balance shown before approval. */
export function demoTradeApprovalLimit(request: DemoTradeRequest): string {
  return request.direction === "buy"
    ? request.balances.payment
    : request.balances.token;
}

export function grantDemoTradeAllowance(
  allowances: readonly DemoTradeAllowance[],
  context: DemoAllowanceContext,
): readonly DemoTradeAllowance[] | undefined {
  const key = demoTradeAllowanceKey(context);
  const limit = demoTradeApprovalLimit(context.request);
  const units = bridgeAmountToUnits(limit, DEMO_TRADE_DECIMALS);
  const amount = bridgeAmountToUnits(
    context.request.amount,
    DEMO_TRADE_DECIMALS,
  );
  if (!key || !units || !amount || amount > units) return;
  return Object.freeze(
    [
      ...allowances.filter((entry) => entry.key !== key),
      Object.freeze({ key, remaining: limit }),
    ].slice(-DEMO_ALLOWANCE_LIMIT),
  );
}

/** Call only after successful local settlement; cancelled/failed trades consume nothing. */
export function consumeDemoTradeAllowance(
  allowances: readonly DemoTradeAllowance[],
  context: DemoAllowanceContext,
): readonly DemoTradeAllowance[] | undefined {
  const key = demoTradeAllowanceKey(context);
  if (!key || demoTradeNeedsApproval(allowances, context)) return;
  const amount = bridgeAmountToUnits(
    context.request.amount,
    DEMO_TRADE_DECIMALS,
  );
  const available = bridgeAmountToUnits(
    demoTradeAllowanceAmount(allowances, context),
    DEMO_TRADE_DECIMALS,
  );
  if (!amount || available === undefined) return;
  return Object.freeze(
    allowances.map((entry) =>
      entry.key === key
        ? Object.freeze({
            key,
            remaining: bridgeAmountFromUnits(
              available - amount,
              DEMO_TRADE_DECIMALS,
            ),
          })
        : entry,
    ),
  );
}

/** Demo settings revoke the selected sample wallet's permissions only. */
export function revokeDemoTradeAllowances(
  allowances: readonly DemoTradeAllowance[],
  wallet: DemoSessionWallet,
): readonly DemoTradeAllowance[] {
  if (!isDemoSessionWallet(wallet)) return allowances;
  return Object.freeze(
    allowances.filter((entry) => {
      try {
        const key = JSON.parse(entry.key);
        return key[1] !== wallet;
      } catch {
        return false;
      }
    }),
  );
}

export function parseDemoTradeAllowances(
  value: unknown,
): readonly DemoTradeAllowance[] {
  if (!Array.isArray(value) || value.length > DEMO_ALLOWANCE_LIMIT) return [];
  const keys = new Set<string>();
  const result: DemoTradeAllowance[] = [];
  for (const entry of value) {
    if (
      !entry ||
      typeof entry !== "object" ||
      typeof entry.key !== "string" ||
      entry.key.length > 1024 ||
      typeof entry.remaining !== "string" ||
      entry.remaining.length > 96 ||
      bridgeAmountToUnits(entry.remaining, DEMO_TRADE_DECIMALS) === undefined ||
      keys.has(entry.key)
    )
      return [];
    try {
      const key: unknown = JSON.parse(entry.key);
      if (
        !Array.isArray(key) ||
        key.length !== 6 ||
        key[0] !== "demo" ||
        !isDemoSessionWallet(key[1]) ||
        key[2] !== DEMO_WALLET_ACCOUNTS[key[1]] ||
        (key[3] !== "assetchain" && key[3] !== "bnb") ||
        typeof key[4] !== "string" ||
        typeof key[5] !== "string" ||
        !key[5].startsWith(`demo:curve:${key[3]}:`)
      )
        return [];
      const tokenId = key[5].slice(`demo:curve:${key[3]}:`.length);
      const network = key[3] === "bnb" ? "bnb" : "assetchain";
      const payment = `payment:${TOKEN_CHAINS[network].paymentSymbol}`;
      if (
        !tokenId.trim() ||
        tokenId.length > 256 ||
        (key[4] !== payment && key[4] !== `token:${tokenId}`)
      )
        return [];
    } catch {
      return [];
    }
    keys.add(entry.key);
    result.push(Object.freeze({ key: entry.key, remaining: entry.remaining }));
  }
  return Object.freeze(result);
}
