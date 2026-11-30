import type { BridgeNetworkId } from "./bridge-networks";

export type BridgeAsset = {
  id: string;
  chainId: Exclude<BridgeNetworkId, "assetchain">;
  symbol: "USDC" | "USDT" | "WETH" | "WBTC" | "xRWA" | "BTC";
  name: string;
  /** Token units, retained as an exact decimal string rather than a number. */
  balance: string;
  /** Optional total holding valuation in USD; its origin follows the scan source. */
  usdValue?: string;
  decimals: number;
  icon: string;
};

export type BridgeScanRequest = {
  address?: string;
  signal: AbortSignal;
};

export type BridgeScanResult = {
  source: "demo" | "live";
  assets: readonly BridgeAsset[];
};

export type BridgeAssetScanner = (
  request: BridgeScanRequest,
) => Promise<BridgeScanResult>;

// Supported source identities, matching the documented BRIDGE_SOURCES catalog.
// This is not a contract-address or token-decimals configuration.
const supportedPairs: Readonly<
  Record<BridgeAsset["chainId"], readonly string[]>
> = {
  ethereum: ["USDC", "USDT", "WETH", "WBTC"],
  base: ["USDC"],
  arbitrum: ["USDT", "xRWA"],
  bnb: ["USDT"],
  bitlayer: ["BTC"],
};

function isNonemptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Keep supported, positive balances without rounding or overstating dust.
 * Invalid records are omitted; a scanner failure must reject separately rather
 * than become an empty successful result. First valid identity wins.
 */
export function normalizeBridgeAssets(
  records: readonly BridgeAsset[],
): BridgeAsset[] {
  const assets: BridgeAsset[] = [];
  const ids = new Set<string>();
  const pairs = new Set<string>();

  for (const record of records) {
    if (
      !record ||
      !isNonemptyString(record.id) ||
      !isNonemptyString(record.name) ||
      !isNonemptyString(record.icon) ||
      !Object.hasOwn(supportedPairs, record.chainId) ||
      !supportedPairs[record.chainId].includes(record.symbol) ||
      typeof record.balance !== "string" ||
      !/^\d+(?:\.\d+)?$/.test(record.balance) ||
      !/[1-9]/.test(record.balance) ||
      !Number.isInteger(record.decimals) ||
      record.decimals < 0 ||
      record.decimals > 255 ||
      (record.balance.split(".")[1]?.length ?? 0) > record.decimals
    ) {
      continue;
    }

    const pair = `${record.chainId}:${record.symbol}`;
    if (ids.has(record.id) || pairs.has(pair)) continue;

    ids.add(record.id);
    pairs.add(pair);
    assets.push({ ...record });
  }

  return assets;
}
