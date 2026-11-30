import { bridgeAmountToUnits } from "./bridge-amount.ts";
import type { BridgeAsset } from "./bridge-assets";

// Decimal metadata controls scaling only; valuations never become JS numbers.
const USD_DECIMALS = 255;
const ONE_DOLLAR = BigInt(10) ** BigInt(USD_DECIMALS);
const ONE_CENT = ONE_DOLLAR / BigInt(100);

function usdUnits(value: string | undefined): bigint | undefined {
  return value === undefined
    ? undefined
    : bridgeAmountToUnits(value, USD_DECIMALS);
}

/** Unknown valuations remain visible; only known values below $1 are collapsed. */
export function orderBridgeAssetsByUsdValue(records: readonly BridgeAsset[]): {
  primary: BridgeAsset[];
  small: BridgeAsset[];
} {
  const ordered = records
    .map((asset, index) => ({ asset, index, value: usdUnits(asset.usdValue) }))
    .sort((left, right) => {
      if (left.value === undefined) {
        return right.value === undefined ? left.index - right.index : 1;
      }
      if (right.value === undefined) return -1;
      if (left.value === right.value) return left.index - right.index;
      return left.value > right.value ? -1 : 1;
    });

  const primary: BridgeAsset[] = [];
  const small: BridgeAsset[] = [];
  for (const { asset, value } of ordered) {
    if (value !== undefined && value < ONE_DOLLAR) small.push(asset);
    else primary.push(asset);
  }
  return { primary, small };
}

/** Floor display cents so a sub-dollar holding never appears to reach $1. */
export function formatBridgeUsd(value?: string): string {
  const units = usdUnits(value);
  if (units === undefined) return "Value unavailable";
  if (units > BigInt(0) && units < ONE_CENT) return "<$0.01";
  const cents = (units / ONE_CENT).toString().padStart(3, "0");
  const whole = cents.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `$${whole}.${cents.slice(-2)}`;
}
