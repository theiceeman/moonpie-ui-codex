import type { TokenChain } from "../constants/types.ts";
import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import { type MessageValues, translate } from "./i18n/locale.ts";
import type { InitialBuyUnit } from "./validations/token-schema.ts";

/** Illustrative launch economics only, never prices, balances or costs from V1. */
export const DEMO_LAUNCH_BALANCE = "1250.420000000000000001";
export const DEMO_LAUNCH_CREATION_FEE = "0";
/** Illustrative purchase-only transaction fee; the live contract rate is unverified. */
export const DEMO_LAUNCH_TRANSACTION_FEE_BPS = BigInt(100);
export const DEMO_LAUNCH_SUPPLY = "1000000000";
export const DEMO_LAUNCH_TOKEN_RATE = BigInt(400000);
export const DEMO_LAUNCH_DECIMALS = 18;

export type DemoLaunchEstimateInput =
  | { mode: "quick"; liquidityAmount?: string; initialBuyUnit?: InitialBuyUnit }
  | { mode: "structured"; percentage: string };

export type DemoLaunchEstimate = Readonly<{
  source: "demo";
  paymentSymbol: "xRWA";
  balance: string;
  creationFee: string;
  transactionFee: string;
  purchaseCost: string;
  totalCost: string;
  tokenAmount: string;
  affordable: boolean;
  shortfall: string;
}>;

export function launchInitialBuyUnits(value = ""): bigint | undefined {
  const normalized = value.trim().replace(/^\./, "0.").replace(/\.$/, "");
  return bridgeAmountToUnits(normalized || "0", DEMO_LAUNCH_DECIMALS);
}

/** Asset demo conversion only. BNB has a known pair but no configured token rate. */
export function convertDemoLaunchAmount(
  value: string,
  from: InitialBuyUnit,
  to: InitialBuyUnit,
  chain: TokenChain,
): string | undefined {
  if (
    (from !== "payment" && from !== "token") ||
    (to !== "payment" && to !== "token") ||
    (chain !== "assetchain" && chain !== "bnb")
  )
    return undefined;
  const units = launchInitialBuyUnits(value);
  if (units === undefined) return undefined;
  if (from === to) return bridgeAmountFromUnits(units, DEMO_LAUNCH_DECIMALS);
  if (chain !== "assetchain") return undefined;
  const converted =
    from === "payment"
      ? units * DEMO_LAUNCH_TOKEN_RATE
      : (units + DEMO_LAUNCH_TOKEN_RATE - BigInt(1)) / DEMO_LAUNCH_TOKEN_RATE;
  return bridgeAmountFromUnits(converted, DEMO_LAUNCH_DECIMALS);
}

export function estimateDemoLaunch(
  input: DemoLaunchEstimateInput,
  paymentBalance = DEMO_LAUNCH_BALANCE,
): DemoLaunchEstimate {
  const balance = bridgeAmountToUnits(paymentBalance, DEMO_LAUNCH_DECIMALS);
  let purchase: bigint | undefined;
  let token: bigint;
  if (input.mode === "quick") {
    const units = launchInitialBuyUnits(input.liquidityAmount);
    const unit = input.initialBuyUnit ?? "payment";
    if (unit !== "payment" && unit !== "token")
      throw new RangeError("Choose a supported initial buy unit.");
    if (units === undefined)
      throw new RangeError("Use up to 18 decimal places.");
    if (unit === "token") {
      token = units;
      purchase =
        (token + DEMO_LAUNCH_TOKEN_RATE - BigInt(1)) / DEMO_LAUNCH_TOKEN_RATE;
    } else {
      purchase = units;
      token = purchase * DEMO_LAUNCH_TOKEN_RATE;
    }
  } else {
    if (!["10", "20", "30", "40", "50"].includes(input.percentage))
      throw new RangeError("Choose a supported supply allocation.");
    const supply = bridgeAmountToUnits(
      DEMO_LAUNCH_SUPPLY,
      DEMO_LAUNCH_DECIMALS,
    );
    if (supply === undefined) throw new RangeError("Invalid demo supply.");
    token = (supply * BigInt(input.percentage)) / BigInt(100);
    purchase = token / DEMO_LAUNCH_TOKEN_RATE;
  }
  if (balance === undefined)
    throw new RangeError("The payment balance is unavailable.");
  const basisPoints = BigInt(10_000);
  const transactionFee =
    (purchase * DEMO_LAUNCH_TRANSACTION_FEE_BPS + basisPoints - BigInt(1)) /
    basisPoints;
  const total = purchase + transactionFee;
  return Object.freeze({
    source: "demo",
    paymentSymbol: "xRWA",
    balance: bridgeAmountFromUnits(balance, DEMO_LAUNCH_DECIMALS),
    creationFee: DEMO_LAUNCH_CREATION_FEE,
    transactionFee: bridgeAmountFromUnits(transactionFee, DEMO_LAUNCH_DECIMALS),
    purchaseCost: bridgeAmountFromUnits(purchase, DEMO_LAUNCH_DECIMALS),
    totalCost: bridgeAmountFromUnits(total, DEMO_LAUNCH_DECIMALS),
    tokenAmount: bridgeAmountFromUnits(token, DEMO_LAUNCH_DECIMALS),
    affordable: total <= balance,
    shortfall: bridgeAmountFromUnits(
      total > balance ? total - balance : BigInt(0),
      DEMO_LAUNCH_DECIMALS,
    ),
  });
}

export function demoLaunchBalanceMessage(
  estimate: DemoLaunchEstimate,
  tr: (message: string, values?: MessageValues) => string = (message, values) =>
    translate(undefined, message, values),
): string {
  return tr(
    "Insufficient {symbol} balance. This launch needs {total} {symbol}; {balance} {symbol} is available.",
    {
      symbol: estimate.paymentSymbol,
      total: estimate.totalCost,
      balance: estimate.balance,
    },
  );
}
