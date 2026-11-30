import { testnetWalletNetwork } from "../wallet/network.ts";
import type { EthereumProvider } from "../wallet/provider.ts";
import {
  requireTestnetNetwork,
  TESTNET_CHAIN_IDS,
  TESTNET_MARKETS,
} from "./config.ts";

export type TestnetAssetChain = 42421 | 97;
export type TestnetAssetScope = "all" | "assetchain" | "bnb";
const ALL_ASSET_CHAINS = Object.freeze([42421, 97] as const);
const ASSET_CHAIN = Object.freeze([42421] as const);
const BSC_CHAIN = Object.freeze([97] as const);
export function testnetAssetChains(scope: TestnetAssetScope) {
  if (scope === "all") return ALL_ASSET_CHAINS;
  if (scope === "assetchain") return ASSET_CHAIN;
  if (scope === "bnb") return BSC_CHAIN;
  throw new TestnetAssetsError(
    "wrong-chain",
    "Select a supported testnet to view balances.",
  );
}
export type KnownTestnetAsset = Readonly<{
  id: string;
  chainId: TestnetAssetChain;
  kind: "native" | "erc20";
  address?: string;
  nativeName?: string;
  nativeSymbol?: string;
  icon?: string;
}>;

// Contract addresses identify these assets. Symbols always come from the
// observed ERC20 metadata; the distinct Token/TKN contracts are not xRWA/USDT.
function configuredAssets(
  chain: "assetchain" | "bnb",
): readonly KnownTestnetAsset[] {
  const config = TESTNET_MARKETS[chain];
  const chainId = config.chainId;
  return Object.freeze(
    [
      {
        id: `${chainId}:native`,
        chainId,
        kind: "native" as const,
        nativeName: config.nativeName,
        nativeSymbol: config.nativeSymbol,
        icon:
          chain === "assetchain"
            ? "/assets/bridge/networks/assetchain.svg"
            : "/assets/swap/bnb-coin.png",
      },
      {
        id: `${chainId}:${config.payment.toLowerCase()}`,
        chainId,
        kind: "erc20" as const,
        address: config.payment,
      },
      ...(config.bridgedXrwa
        ? [
            {
              id: `${chainId}:${config.bridgedXrwa.toLowerCase()}`,
              chainId,
              kind: "erc20" as const,
              address: config.bridgedXrwa,
              icon: "/assets/icons/xRwa.png",
            },
          ]
        : []),
    ].filter((asset) =>
      asset.kind === "native"
        ? Boolean(asset.nativeName && asset.nativeSymbol)
        : Boolean(asset.address),
    ),
  );
}
const ASSET_ASSETS = configuredAssets("assetchain");
const BSC_ASSETS = configuredAssets("bnb");
export function knownTestnetAssets(chainId: TestnetAssetChain) {
  return chainId === TESTNET_CHAIN_IDS.bnb ? BSC_ASSETS : ASSET_ASSETS;
}
export function testnetAssetNetwork(chainId: TestnetAssetChain) {
  return testnetWalletNetwork(chainId === 97 ? "bnb" : "assetchain");
}
export function isPublicWalletAddress(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^0x[\da-f]{40}$/i.test(value) &&
    !/^0x0{40}$/i.test(value)
  );
}

export type TestnetAssetObservation = KnownTestnetAsset &
  Readonly<{
    status: "ready" | "error";
    name?: string;
    symbol?: string;
    decimals?: number;
    balanceRaw?: bigint;
    message?: string;
  }>;
export type TestnetAssetsSnapshot = Readonly<{
  account: string;
  chainId: TestnetAssetChain;
  blockNumber: bigint;
  observedAt: string;
  status: "ready" | "partial" | "error";
  assets: readonly TestnetAssetObservation[];
}>;
export type TestnetAssetsNetworkResult = Readonly<{
  chainId: TestnetAssetChain;
  snapshot?: TestnetAssetsSnapshot;
  message?: string;
}>;
export type TestnetAssetsPortfolio = Readonly<{
  status: "ready" | "partial" | "error";
  networks: readonly TestnetAssetsNetworkResult[];
}>;

export class TestnetAssetsError extends Error {
  readonly code:
    | "invalid-account"
    | "invalid-data"
    | "rpc-unavailable"
    | "wrong-chain"
    | "stale-wallet"
    | "aborted";
  constructor(code: TestnetAssetsError["code"], message: string) {
    super(message);
    this.code = code;
    this.name = "TestnetAssetsError";
  }
}
function invalid(): never {
  throw new TestnetAssetsError(
    "invalid-data",
    "Asset balances could not be verified.",
  );
}
function quantity(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^0x(?:0|[1-9a-f][\da-f]{0,63})$/i.test(value)
  )
    return invalid();
  return BigInt(value);
}
function uint(value: unknown) {
  if (typeof value !== "string" || !/^0x[\da-f]{64}$/i.test(value))
    return invalid();
  return BigInt(value);
}
function metadata(value: unknown, maximum: number) {
  if (
    typeof value !== "string" ||
    !/^0x(?:[\da-f]{2})+$/i.test(value) ||
    value.length > 1026
  )
    return invalid();
  const hex = value.slice(2);
  let bytes: string;
  if (hex.length === 64) {
    bytes = hex.replace(/(?:00)+$/, "");
  } else {
    if (
      hex.length < 192 ||
      hex.length % 64 ||
      uint(`0x${hex.slice(0, 64)}`) !== BigInt(32)
    )
      return invalid();
    const length = uint(`0x${hex.slice(64, 128)}`);
    if (length < BigInt(1) || length > BigInt(maximum)) return invalid();
    const end = 128 + Number(length) * 2;
    if (end > hex.length || /[^0]/.test(hex.slice(end))) return invalid();
    bytes = hex.slice(128, end);
  }
  const result = new TextDecoder("utf-8", { fatal: true }).decode(
    Uint8Array.from(bytes.match(/.{2}/g) ?? [], (byte) =>
      Number.parseInt(byte, 16),
    ),
  );
  if (
    !result.trim() ||
    result.length > maximum ||
    !/^[\x20-\x7e]+$/.test(result)
  )
    return invalid();
  return result;
}

/** Exact balance display, with no Number conversion, compact-unit loss or USD inference. */
export function formatTestnetAssetUnits(raw: bigint, decimals: number) {
  if (
    raw < BigInt(0) ||
    raw >= BigInt(2) ** BigInt(256) ||
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > 255
  )
    return undefined;
  const digits = raw.toString().padStart(decimals + 1, "0");
  const whole = (decimals ? digits.slice(0, -decimals) : digits).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ",",
  );
  const fractional = decimals ? digits.slice(-decimals).replace(/0+$/, "") : "";
  return `${whole}${fractional ? `.${fractional}` : ""}`;
}

type ReadOptions = {
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  now?: () => string;
};
function reader(chainId: TestnetAssetChain, options: ReadOptions) {
  requireTestnetNetwork(
    chainId === TESTNET_CHAIN_IDS.bnb ? "bnb" : "assetchain",
  );
  let nextId = 0;
  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(25_000)])
    : AbortSignal.timeout(25_000);
  return async (
    method:
      | "eth_chainId"
      | "eth_blockNumber"
      | "eth_getCode"
      | "eth_getBalance"
      | "eth_call",
    params: unknown[] = [],
  ): Promise<unknown> => {
    if (signal.aborted)
      throw new TestnetAssetsError("aborted", "Balance refresh was cancelled.");
    const id = ++nextId;
    try {
      const response = await (options.fetcher ?? fetch)(
        testnetAssetNetwork(chainId).rpcUrls[0],
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
        },
      );
      if (!response.ok)
        throw new TestnetAssetsError(
          "rpc-unavailable",
          "Asset balances are temporarily unavailable. Try again.",
        );
      const declaredSize = response.headers.get("content-length");
      if (declaredSize && Number(declaredSize) > 1_048_576) return invalid();
      const text = await response.text();
      if (text.length > 1_048_576) return invalid();
      const result = JSON.parse(text);
      if (
        !result ||
        typeof result !== "object" ||
        Array.isArray(result) ||
        result.jsonrpc !== "2.0" ||
        result.id !== id ||
        "error" in result ||
        !("result" in result)
      )
        return invalid();
      if (signal.aborted)
        throw new TestnetAssetsError(
          "aborted",
          "Balance refresh was cancelled.",
        );
      return result.result;
    } catch (error) {
      if (error instanceof TestnetAssetsError) throw error;
      throw new TestnetAssetsError(
        options.signal?.aborted ? "aborted" : "rpc-unavailable",
        options.signal?.aborted
          ? "Balance refresh was cancelled."
          : "Asset balances are temporarily unavailable. Try again.",
      );
    }
  };
}

/** Public read-only balances for a bounded known-asset list; no account enumeration or writes. */
export async function readKnownTestnetAssets(
  account: string,
  chainId: TestnetAssetChain,
  options: ReadOptions = {},
): Promise<TestnetAssetsSnapshot> {
  if (!isPublicWalletAddress(account))
    throw new TestnetAssetsError(
      "invalid-account",
      "Enter a valid wallet address.",
    );
  if (chainId !== 42421 && chainId !== 97)
    throw new TestnetAssetsError(
      "wrong-chain",
      "Select a supported testnet to view balances.",
    );
  const rpc = reader(chainId, options);
  if (quantity(await rpc("eth_chainId")) !== BigInt(chainId))
    throw new TestnetAssetsError(
      "wrong-chain",
      "The balance service returned a different network. No data was accepted.",
    );
  const block = await rpc("eth_blockNumber");
  const blockNumber = quantity(block);
  const assets = await Promise.all(
    knownTestnetAssets(chainId).map(
      async (asset): Promise<TestnetAssetObservation> => {
        try {
          if (asset.kind === "native")
            return {
              ...asset,
              status: "ready",
              name: asset.nativeName,
              symbol: asset.nativeSymbol,
              decimals: 18,
              balanceRaw: quantity(
                await rpc("eth_getBalance", [account, block]),
              ),
            };
          const code = await rpc("eth_getCode", [asset.address, block]);
          if (typeof code !== "string" || !/^0x(?:[\da-f]{2})+$/i.test(code))
            return invalid();
          const call = (data: string) =>
            rpc("eth_call", [{ to: asset.address, data }, block]);
          const [name, symbol, decimals, balance] = await Promise.all([
            call("0x06fdde03"),
            call("0x95d89b41"),
            call("0x313ce567"),
            call(
              `0x70a08231${account.slice(2).toLowerCase().padStart(64, "0")}`,
            ),
          ]);
          const actualDecimals = uint(decimals);
          if (actualDecimals !== BigInt(18)) return invalid();
          return {
            ...asset,
            status: "ready",
            name: metadata(name, 128),
            symbol: metadata(symbol, 32),
            decimals: Number(actualDecimals),
            balanceRaw: uint(balance),
          };
        } catch (error) {
          if (options.signal?.aborted)
            throw new TestnetAssetsError(
              "aborted",
              "Balance refresh was cancelled.",
            );
          return {
            ...asset,
            status: "error",
            message:
              error instanceof TestnetAssetsError
                ? error.message
                : "Asset balances could not be verified.",
          };
        }
      },
    ),
  );
  if (quantity(await rpc("eth_chainId")) !== BigInt(chainId))
    throw new TestnetAssetsError(
      "wrong-chain",
      "The balance service returned a different network. No data was accepted.",
    );
  const valid = assets.filter((asset) => asset.status === "ready").length;
  return {
    account: account.toLowerCase(),
    chainId,
    blockNumber,
    observedAt: options.now?.() ?? new Date().toISOString(),
    status: valid === assets.length ? "ready" : valid ? "partial" : "error",
    assets,
  };
}

/** Independent, block-pinned network observations; balances are never summed across chains. */
export async function readTestnetAssetsPortfolio(
  account: string,
  scope: TestnetAssetScope,
  options: ReadOptions = {},
): Promise<TestnetAssetsPortfolio> {
  if (!isPublicWalletAddress(account))
    throw new TestnetAssetsError(
      "invalid-account",
      "Enter a valid wallet address.",
    );
  const networks = await Promise.all(
    testnetAssetChains(scope).map(
      async (chainId): Promise<TestnetAssetsNetworkResult> => {
        try {
          return {
            chainId,
            snapshot: await readKnownTestnetAssets(account, chainId, options),
          };
        } catch (error) {
          if (options.signal?.aborted) throw error;
          return {
            chainId,
            message:
              error instanceof TestnetAssetsError
                ? error.message
                : "Asset balances could not be verified.",
          };
        }
      },
    ),
  );
  const complete = networks.every(
    ({ snapshot }) => snapshot?.status === "ready",
  );
  const anyVerified = networks.some(({ snapshot }) =>
    snapshot?.assets.some((asset) => asset.status === "ready"),
  );
  return {
    status: complete ? "ready" : anyVerified ? "partial" : "error",
    networks,
  };
}

/** Read only the already-selected account; never requests permission or switches a network. */
export async function validateAssetsWallet(
  provider: EthereumProvider,
  account: string,
  chainId: number,
  signal?: AbortSignal,
) {
  const current = () => {
    if (signal?.aborted)
      throw new TestnetAssetsError("aborted", "Balance refresh was cancelled.");
  };
  current();
  const firstChain = quantity(
    await provider.request({ method: "eth_chainId" }),
  );
  current();
  const accounts = await provider.request({ method: "eth_accounts" });
  current();
  const first = Array.isArray(accounts) ? accounts[0] : undefined;
  const finalChain = quantity(
    await provider.request({ method: "eth_chainId" }),
  );
  current();
  if (
    !isPublicWalletAddress(first) ||
    first.toLowerCase() !== account.toLowerCase() ||
    firstChain !== BigInt(chainId) ||
    finalChain !== firstChain
  )
    throw new TestnetAssetsError(
      "stale-wallet",
      "The selected wallet changed. Refresh balances again.",
    );
}

type TradeWalletAsset = Readonly<{
  address: string;
  decimals?: number;
  symbol?: string;
}>;

/** Read only the two trade assets through the selected provider and confirm its identity before publishing. */
export async function readTradeWalletBalances(
  provider: EthereumProvider,
  account: string,
  chainId: TestnetAssetChain,
  token: TradeWalletAsset,
  payment: TradeWalletAsset,
  signal?: AbortSignal,
) {
  if (
    !isPublicWalletAddress(account) ||
    !isPublicWalletAddress(token.address) ||
    !isPublicWalletAddress(payment.address)
  )
    return invalid();
  await validateAssetsWallet(provider, account, chainId, signal);
  const balanceData = `0x70a08231${account.slice(2).toLowerCase().padStart(64, "0")}`;
  const read = async (asset: TradeWalletAsset, readSymbol: boolean) => {
    const call = (data: string) => {
      signal?.throwIfAborted();
      return provider.request({
        method: "eth_call",
        params: [{ to: asset.address, data }, "latest"],
      });
    };
    const [raw, decimals, symbol] = await Promise.all([
      call(balanceData).then(uint),
      asset.decimals ?? call("0x313ce567").then((value) => Number(uint(value))),
      asset.symbol ??
        (readSymbol
          ? call("0x95d89b41")
              .then((value) => metadata(value, 32))
              .catch(() => undefined)
          : undefined),
    ]);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36)
      return invalid();
    return { raw, decimals, symbol };
  };
  const results = await Promise.allSettled([
    read(token, false),
    read(payment, true),
  ]);
  await validateAssetsWallet(provider, account, chainId, signal);
  return results;
}
