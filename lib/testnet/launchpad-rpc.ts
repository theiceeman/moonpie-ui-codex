import { requireTestnetNetwork, TESTNET_MARKETS } from "./config.ts";

/** Pinned candidate deployment. Code/getter observations do not approve execution. */
const asset = TESTNET_MARKETS.assetchain;
export const LAUNCHPAD_TESTNET = Object.freeze({
  chainId: asset.chainId,
  rpcUrl: asset.rpc,
  networkName: asset.chainName,
  nativeSymbol: asset.nativeSymbol,
  nativeDecimals: asset.nativeDecimals,
  factory: asset.factory,
  paymentToken: asset.payment,
  implementation: asset.implementation,
  tokenImplementation: asset.tokenImplementation,
  oracle: asset.oracle,
  dexFactory: asset.dexFactory,
  positionManager: asset.positionManager,
});

// Factory signatures come from the pinned MoonpieFactory V3 source. Their
// Keccak selectors were independently read with web3_sha3 on the expected chain.
const FACTORY_GETTERS = {
  paymentToken: "0x3013ce29",
  oracle: "0x7dc0d1d0",
  implementation: "0x57e08f1e",
  tokenImplementation: "0x2f3a3d5d",
  dexFactory: "0x5b549182",
  positionManager: "0xb44a2722",
  raiseTarget: "0x85131976",
  tradeFee: "0x24bcdfbd",
  platformFeePercentage: "0xcdd78cfc",
} as const;

export type RpcReadOptions = {
  signal?: AbortSignal;
  fetcher?: typeof fetch;
};

export type LaunchpadReadMethod =
  | "eth_chainId"
  | "eth_blockNumber"
  | "eth_getCode"
  | "eth_call"
  | "eth_getBalance"
  | "eth_getBlockByNumber"
  | "eth_getTransactionByHash"
  | "eth_getTransactionReceipt";

const READ_METHODS = new Set<string>([
  "eth_chainId",
  "eth_blockNumber",
  "eth_getCode",
  "eth_call",
  "eth_getBalance",
  "eth_getBlockByNumber",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
]);

export type TestnetReadErrorCode =
  | "aborted"
  | "rpc-unavailable"
  | "invalid-rpc-response"
  | "wrong-chain"
  | "missing-code"
  | "deployment-mismatch"
  | "invalid-account"
  | "invalid-token-metadata";

export class TestnetReadError extends Error {
  readonly code: TestnetReadErrorCode;

  constructor(code: TestnetReadErrorCode, message: string) {
    super(message);
    this.name = "TestnetReadError";
    this.code = code;
  }
}

export type LaunchpadDeployment = {
  chainId: 42421;
  blockNumber: bigint;
  factory: string;
  paymentToken: string;
  paymentDecimals: number;
  paymentName: string;
  /** Actual ERC20 symbol; this candidate currently reports TKN, not xRWA. */
  paymentSymbol: string;
  implementation: string;
  tokenImplementation: string;
  oracle: string;
  dexFactory: string;
  positionManager: string;
  raiseTargetRaw: bigint;
  tradeFeeRaw: bigint;
  platformFeePercentageRaw: bigint;
  code: {
    factoryBytes: number;
    paymentTokenBytes: number;
    implementationBytes: number;
    tokenImplementationBytes: number;
    oracleBytes: number;
    dexFactoryBytes: number;
    positionManagerBytes: number;
  };
  observedAt: string;
  executionReady: false;
  transactionProtection: "unresolved";
};

export type LaunchpadBalances = {
  account: string;
  chainId: 42421;
  blockNumber: bigint;
  nativeRaw: bigint;
  paymentRaw: bigint;
  paymentToken: string;
  paymentDecimals: number;
  paymentName: string;
  paymentSymbol: string;
  observedAt: string;
};

const MAX_RESPONSE_BYTES = 1_048_576;
const QUANTITY = /^0x(?:0|[1-9a-f][0-9a-f]*)$/i;
const WORD = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const DATA = /^0x(?:[0-9a-f]{2})*$/i;

function invalid(message = "The testnet RPC returned invalid data."): never {
  throw new TestnetReadError("invalid-rpc-response", message);
}

function quantity(value: unknown): bigint {
  if (typeof value !== "string" || value.length > 66 || !QUANTITY.test(value))
    return invalid();
  return BigInt(value);
}

function uintWord(value: unknown): bigint {
  if (typeof value !== "string" || !WORD.test(value)) return invalid();
  return BigInt(value);
}

function addressWord(value: unknown): string {
  if (
    typeof value !== "string" ||
    !WORD.test(value) ||
    !/^0x0{24}/i.test(value)
  )
    return invalid();
  const address = `0x${value.slice(26)}`;
  if (/^0x0{40}$/i.test(address)) return invalid();
  return address;
}

function symbolWord(value: unknown): string {
  if (
    typeof value !== "string" ||
    !DATA.test(value) ||
    value.length < 194 ||
    value.length > 322 ||
    (value.length - 2) % 64 !== 0
  )
    return invalid("The testnet token symbol could not be verified.");
  const hex = value.slice(2);
  if (BigInt(`0x${hex.slice(0, 64)}`) !== BigInt(32)) return invalid();
  const length = uintWord(`0x${hex.slice(64, 128)}`);
  if (length < BigInt(1) || length > BigInt(32)) return invalid();
  const end = 128 + Number(length) * 2;
  if (hex.slice(end).replaceAll("0", "") !== "") return invalid();
  const bytes = Uint8Array.from(
    hex.slice(128, end).match(/.{2}/g) ?? [],
    (byte) => Number.parseInt(byte, 16),
  );
  const symbol = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (!/^[\x21-\x7e]{1,32}$/.test(symbol)) return invalid();
  return symbol;
}

function createReader(options: RpcReadOptions) {
  requireTestnetNetwork("assetchain");
  let nextId = 1;
  const fetcher = options.fetcher ?? fetch;
  return async (method: string, params: unknown[]): Promise<unknown> => {
    if (options.signal?.aborted)
      throw new TestnetReadError("aborted", "Testnet refresh was cancelled.");
    const id = nextId++;
    const timeout = AbortSignal.timeout(12_000);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeout])
      : timeout;
    let response: Response;
    try {
      response = await fetcher(LAUNCHPAD_TESTNET.rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        signal,
      });
    } catch {
      throw new TestnetReadError(
        options.signal?.aborted ? "aborted" : "rpc-unavailable",
        options.signal?.aborted
          ? "Testnet refresh was cancelled."
          : "The testnet RPC is unavailable. Try again.",
      );
    }
    if (!response.ok)
      throw new TestnetReadError(
        "rpc-unavailable",
        "The testnet RPC is unavailable. Try again.",
      );
    const size = response.headers.get("content-length");
    if (size && Number(size) > MAX_RESPONSE_BYTES) return invalid();
    let payload: unknown;
    try {
      const text = await response.text();
      if (text.length > MAX_RESPONSE_BYTES) return invalid();
      payload = JSON.parse(text);
    } catch (error) {
      if (error instanceof TestnetReadError) throw error;
      if (options.signal?.aborted)
        throw new TestnetReadError("aborted", "Testnet refresh was cancelled.");
      return invalid();
    }
    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      !("jsonrpc" in payload) ||
      payload.jsonrpc !== "2.0" ||
      !("id" in payload) ||
      payload.id !== id ||
      "error" in payload ||
      !("result" in payload)
    )
      return invalid();
    if (options.signal?.aborted)
      throw new TestnetReadError("aborted", "Testnet refresh was cancelled.");
    return payload.result;
  };
}

/** Chain-checked read transport for recovery; never accepts signing or writes. */
export async function launchpadRpc(
  method: LaunchpadReadMethod,
  params: unknown[] = [],
  options: RpcReadOptions = {},
): Promise<unknown> {
  if (!READ_METHODS.has(method) || !Array.isArray(params)) return invalid();
  const rpc = createReader(options);
  const chain = await rpc("eth_chainId", []);
  if (quantity(chain) !== BigInt(LAUNCHPAD_TESTNET.chainId))
    throw new TestnetReadError(
      "wrong-chain",
      "The RPC did not identify Asset Chain testnet. No data was accepted.",
    );
  return method === "eth_chainId" ? chain : rpc(method, params);
}

/** Adapts the fixed-chain reader to operation-recovery's signal-aware interface. */
export function createLaunchpadReadonlyRpc(options: RpcReadOptions = {}) {
  return (
    method: string,
    params: readonly unknown[] = [],
    signal?: AbortSignal,
  ): Promise<unknown> => {
    if (!READ_METHODS.has(method))
      return Promise.reject(
        new TestnetReadError(
          "invalid-rpc-response",
          "Only testnet read methods are available.",
        ),
      );
    const combinedSignal =
      options.signal && signal
        ? AbortSignal.any([options.signal, signal])
        : (signal ?? options.signal);
    return launchpadRpc(method as LaunchpadReadMethod, [...params], {
      ...options,
      signal: combinedSignal,
    });
  };
}

async function observeDeployment(options: RpcReadOptions) {
  const rpc = createReader(options);
  if (
    quantity(await rpc("eth_chainId", [])) !== BigInt(LAUNCHPAD_TESTNET.chainId)
  )
    throw new TestnetReadError(
      "wrong-chain",
      "The RPC did not identify Asset Chain testnet. No data was accepted.",
    );
  const blockNumber = quantity(await rpc("eth_blockNumber", []));
  const block = `0x${blockNumber.toString(16)}`;
  const call = (to: string, data: string) =>
    rpc("eth_call", [{ to, data }, block]);
  const getters = await Promise.all(
    Object.entries(FACTORY_GETTERS).map(async ([name, selector]) => [
      name,
      await call(LAUNCHPAD_TESTNET.factory, selector),
    ]),
  );
  const values = Object.fromEntries(getters) as Record<
    keyof typeof FACTORY_GETTERS,
    unknown
  >;
  const addresses = {
    paymentToken: addressWord(values.paymentToken),
    implementation: addressWord(values.implementation),
    tokenImplementation: addressWord(values.tokenImplementation),
    oracle: addressWord(values.oracle),
    dexFactory: addressWord(values.dexFactory),
    positionManager: addressWord(values.positionManager),
  };
  for (const [name, actual] of Object.entries(addresses)) {
    const expected = LAUNCHPAD_TESTNET[name as keyof typeof addresses];
    if (actual.toLowerCase() !== expected.toLowerCase())
      throw new TestnetReadError(
        "deployment-mismatch",
        "The testnet factory dependencies differ from the reviewed candidate.",
      );
  }
  const codeAddresses = [
    LAUNCHPAD_TESTNET.factory,
    ...Object.values(addresses),
  ];
  const codeLengths = await Promise.all(
    codeAddresses.map(async (address) => {
      const code = await rpc("eth_getCode", [address, block]);
      if (typeof code !== "string" || !DATA.test(code)) return invalid();
      if (code.length === 2)
        throw new TestnetReadError(
          "missing-code",
          "A reviewed testnet dependency has no deployed code.",
        );
      return (code.length - 2) / 2;
    }),
  );
  const [decimalsResult, symbolResult, nameResult] = await Promise.all([
    call(addresses.paymentToken, "0x313ce567"),
    call(addresses.paymentToken, "0x95d89b41"),
    call(addresses.paymentToken, "0x06fdde03"),
  ]);
  const paymentDecimals = uintWord(decimalsResult);
  if (paymentDecimals !== BigInt(18))
    throw new TestnetReadError(
      "invalid-token-metadata",
      "The payment token units differ from the reviewed 18-decimal candidate.",
    );
  const paymentSymbol = symbolWord(symbolResult);
  const deployment: LaunchpadDeployment = {
    chainId: 42421,
    blockNumber,
    factory: LAUNCHPAD_TESTNET.factory,
    ...addresses,
    paymentDecimals: Number(paymentDecimals),
    paymentSymbol,
    paymentName: symbolWord(nameResult),
    raiseTargetRaw: uintWord(values.raiseTarget),
    tradeFeeRaw: uintWord(values.tradeFee),
    platformFeePercentageRaw: uintWord(values.platformFeePercentage),
    code: {
      factoryBytes: codeLengths[0],
      paymentTokenBytes: codeLengths[1],
      implementationBytes: codeLengths[2],
      tokenImplementationBytes: codeLengths[3],
      oracleBytes: codeLengths[4],
      dexFactoryBytes: codeLengths[5],
      positionManagerBytes: codeLengths[6],
    },
    observedAt: new Date().toISOString(),
    executionReady: false,
    transactionProtection: "unresolved",
  };
  return { deployment, rpc, block };
}

export async function validateLaunchpadDeployment(
  options: RpcReadOptions = {},
): Promise<LaunchpadDeployment> {
  return (await observeDeployment(options)).deployment;
}

export async function readLaunchpadBalances(
  account: string,
  options: RpcReadOptions = {},
): Promise<LaunchpadBalances> {
  if (!ADDRESS.test(account) || /^0x0{40}$/i.test(account))
    throw new TestnetReadError(
      "invalid-account",
      "Select a valid wallet account.",
    );
  const { deployment, rpc, block } = await observeDeployment(options);
  const normalizedAccount = account.toLowerCase();
  const [native, payment] = await Promise.all([
    rpc("eth_getBalance", [normalizedAccount, block]),
    rpc("eth_call", [
      {
        to: deployment.paymentToken,
        data: `0x70a08231${normalizedAccount.slice(2).padStart(64, "0")}`,
      },
      block,
    ]),
  ]);
  return {
    account: normalizedAccount,
    chainId: 42421,
    blockNumber: deployment.blockNumber,
    nativeRaw: quantity(native),
    paymentRaw: uintWord(payment),
    paymentToken: deployment.paymentToken,
    paymentDecimals: deployment.paymentDecimals,
    paymentSymbol: deployment.paymentSymbol,
    paymentName: deployment.paymentName,
    observedAt: new Date().toISOString(),
  };
}

/** Exact decimal string: no Number conversion, rounding or fabricated zero. */
export function formatTestnetUnits(value: bigint, decimals: number): string {
  if (
    typeof value !== "bigint" ||
    value < BigInt(0) ||
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > 36
  )
    throw new RangeError("Invalid exact token amount.");
  if (decimals === 0) return value.toString();
  const padded = value.toString().padStart(decimals + 1, "0");
  const whole = padded.slice(0, -decimals);
  const fraction = padded.slice(-decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}
