import {
  type ExecutionContext,
  type ExecutionMode,
  parseExecutionContext,
  parseSubmittedOperation,
  type SubmittedOperation,
  TESTNET_CHAIN_ID,
  TESTNET_FACTORY,
} from "../execution-context.ts";
import { testnetWalletNetwork } from "../wallet/network.ts";
import type { EthereumProvider } from "../wallet/provider.ts";
import { requireTestnetNetwork } from "./config.ts";

const {
  id: _networkId,
  configurationError: _configurationError,
  ...assetNetwork
} = testnetWalletNetwork("assetchain");
export const ASSET_TESTNET_NETWORK = Object.freeze({
  ...assetNetwork,
});

// web3_sha3 of the source event signature, checked on the approved read-only RPC.
export const TOKEN_DEPLOYED_TOPIC =
  "0xd7b4770d872cf541c7302a5671e3ceb80df26b15aacab2ba0f395c3056b9ad5f";

/** Source signatures are evidence, not authorization to use the candidate. */
export const CANDIDATE_LAUNCHPAD_ABI = Object.freeze({
  create: "deployToken(string,string,uint256,uint8)",
  buy: "buyTokens(uint256)",
  sell: "sellTokens(uint256)",
  approve: "approve(address,uint256)",
  buyQuote: "calculatePurchaseTokenOut(uint256)",
  sellQuote: "calculateSaleTokenOut(uint256)",
  deployed: "TokenDeployed(address,address,address)",
});

export type LaunchpadAction = "create" | "approve" | "buy" | "sell";
export type LaunchpadGateReason = Readonly<{
  code:
    | "mainnet-disabled"
    | "simulation-only"
    | "initializer-unresolved"
    | "trade-protection-unresolved"
    | "testnet-metadata-unconfigured";
  message: string;
}>;
/** Existing Testnet create/trade operations are approved; each adapter still validates its intent. */
export function launchpadActionGate(
  action: LaunchpadAction,
  mode: ExecutionMode = "testnet",
): Readonly<{ allowed: boolean; reasons: readonly LaunchpadGateReason[] }> {
  if (mode === "mainnet") {
    return {
      allowed: false,
      reasons: [
        { code: "mainnet-disabled", message: "Mainnet execution is disabled." },
      ],
    };
  }
  if (mode !== "testnet") {
    return {
      allowed: false,
      reasons: [
        {
          code: "simulation-only",
          message: "Demo uses its separate simulation.",
        },
      ],
    };
  }
  return {
    allowed: ["create", "approve", "buy", "sell"].includes(action),
    reasons: [],
  };
}

export class LaunchpadWalletError extends Error {
  readonly code:
    | "invalid-context"
    | "stale-context"
    | "wrong-chain"
    | "wrong-account"
    | "wallet-rejected"
    | "wallet-unavailable";
  constructor(
    code:
      | "invalid-context"
      | "stale-context"
      | "wrong-chain"
      | "wrong-account"
      | "wallet-rejected"
      | "wallet-unavailable",
    message: string,
  ) {
    super(message);
    this.code = code;
    this.name = "LaunchpadWalletError";
  }
}

function record(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function address(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^0x[\da-f]{40}$/i.test(value) &&
    !/^0x0{40}$/i.test(value)
  );
}
function hash(value: unknown): value is string {
  return typeof value === "string" && /^0x[\da-f]{64}$/i.test(value);
}
function quantity(value: unknown): value is string {
  return (
    typeof value === "string" && /^0x(?:0|[1-9a-f][\da-f]{0,63})$/i.test(value)
  );
}
function assertCurrent(isCurrent?: () => boolean) {
  if (isCurrent && !isCurrent())
    throw new LaunchpadWalletError(
      "stale-context",
      "The selected wallet or execution context changed. Review again.",
    );
}
function walletErrorCode(value: unknown): number | undefined {
  try {
    if (
      value &&
      typeof value === "object" &&
      "code" in value &&
      typeof value.code === "number"
    )
      return value.code;
  } catch {}
  return undefined;
}
async function walletRequest(
  provider: EthereumProvider,
  method: string,
  params?: unknown[],
) {
  try {
    return await provider.request({ method, ...(params ? { params } : {}) });
  } catch (error) {
    if (walletErrorCode(error) === 4001)
      throw new LaunchpadWalletError(
        "wallet-rejected",
        "The request was cancelled in your wallet.",
      );
    throw new LaunchpadWalletError(
      "wallet-unavailable",
      "The selected wallet could not complete this request.",
    );
  }
}

/** Read the explicitly selected provider, never window.ethereum's first wallet. */
export async function validateSelectedTestnetWallet({
  provider,
  context,
  isCurrent,
}: {
  provider: EthereumProvider;
  context: ExecutionContext;
  isCurrent?: () => boolean;
}): Promise<ExecutionContext> {
  const selected = parseExecutionContext(context);
  if (
    !selected ||
    selected.mode !== "testnet" ||
    !provider ||
    typeof provider.request !== "function"
  )
    throw new LaunchpadWalletError(
      "invalid-context",
      "A validated testnet wallet context is required.",
    );
  assertCurrent(isCurrent);
  const chain = await walletRequest(provider, "eth_chainId");
  assertCurrent(isCurrent);
  if (!quantity(chain) || BigInt(chain) !== BigInt(TESTNET_CHAIN_ID))
    throw new LaunchpadWalletError(
      "wrong-chain",
      "Select Asset Chain Testnet in your wallet.",
    );
  const accounts = await walletRequest(provider, "eth_accounts");
  assertCurrent(isCurrent);
  if (
    !Array.isArray(accounts) ||
    !address(accounts[0]) ||
    accounts[0].toLowerCase() !== selected.account
  )
    throw new LaunchpadWalletError(
      "wrong-account",
      "The selected wallet account changed. Connect and review again.",
    );
  // Account reads can race a network change; recheck immediately before return.
  const finalChain = await walletRequest(provider, "eth_chainId");
  assertCurrent(isCurrent);
  if (!quantity(finalChain) || BigInt(finalChain) !== BigInt(TESTNET_CHAIN_ID))
    throw new LaunchpadWalletError(
      "wrong-chain",
      "The wallet network changed. Review again.",
    );
  return selected;
}

/** Invoke only from an explicit network-selection action; no automatic prompts. */
export async function requestAssetTestnetNetwork({
  provider,
  isCurrent,
}: {
  provider: EthereumProvider;
  isCurrent?: () => boolean;
}): Promise<void> {
  requireTestnetNetwork("assetchain");
  if (!provider || typeof provider.request !== "function")
    throw new LaunchpadWalletError(
      "invalid-context",
      "Select a wallet before changing its network.",
    );
  assertCurrent(isCurrent);
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: ASSET_TESTNET_NETWORK.chainId }],
    });
  } catch (error) {
    assertCurrent(isCurrent);
    if (walletErrorCode(error) !== 4902) {
      if (walletErrorCode(error) === 4001)
        throw new LaunchpadWalletError(
          "wallet-rejected",
          "The network request was cancelled in your wallet.",
        );
      throw new LaunchpadWalletError(
        "wallet-unavailable",
        "Your wallet could not select Asset Chain Testnet.",
      );
    }
    await walletRequest(provider, "wallet_addEthereumChain", [
      ASSET_TESTNET_NETWORK,
    ]);
    assertCurrent(isCurrent);
    await walletRequest(provider, "wallet_switchEthereumChain", [
      { chainId: ASSET_TESTNET_NETWORK.chainId },
    ]);
  }
  assertCurrent(isCurrent);
  const chain = await walletRequest(provider, "eth_chainId");
  assertCurrent(isCurrent);
  if (!quantity(chain) || BigInt(chain) !== BigInt(TESTNET_CHAIN_ID))
    throw new LaunchpadWalletError(
      "wrong-chain",
      "Your wallet has not switched to Asset Chain Testnet.",
    );
}

export type ReadonlyRpc = (
  method: string,
  params: readonly unknown[],
  signal?: AbortSignal,
) => Promise<unknown>;
export type ReceiptInspection = Readonly<{
  status: "pending" | "unknown" | "confirmed" | "reverted";
  reason:
    | "not-mined"
    | "awaiting-confirmations"
    | "confirmed-receipt"
    | "reverted-receipt"
    | "invalid-operation"
    | "wrong-chain"
    | "receipt-mismatch"
    | "canonical-block-unavailable"
    | "rpc-unavailable"
    | "aborted";
  confirmations?: string;
  receipt?: Record<string, unknown>;
}>;

/** A receipt is transaction evidence; token metadata and DEX readiness need their own reads. */
export async function inspectSubmittedReceipt(
  value: SubmittedOperation,
  {
    rpc,
    confirmations = 2,
    signal,
  }: {
    rpc: ReadonlyRpc;
    confirmations?: number;
    signal?: AbortSignal;
  },
): Promise<ReceiptInspection> {
  const operation = parseSubmittedOperation(value);
  if (
    !operation ||
    operation.context.mode !== "testnet" ||
    !Number.isSafeInteger(confirmations) ||
    confirmations < 1 ||
    confirmations > 100
  )
    return { status: "unknown", reason: "invalid-operation" };
  try {
    const read = async (method: string, params: readonly unknown[]) => {
      if (signal?.aborted) throw new Error("aborted");
      const result = await rpc(method, params, signal);
      if (signal?.aborted) throw new Error("aborted");
      return result;
    };
    const chain = await read("eth_chainId", []);
    if (!quantity(chain) || BigInt(chain) !== BigInt(operation.context.chainId))
      return { status: "unknown", reason: "wrong-chain" };
    const receipt = await read("eth_getTransactionReceipt", [operation.hash]);
    if (receipt === null) return { status: "pending", reason: "not-mined" };
    if (
      !record(receipt) ||
      !hash(receipt.transactionHash) ||
      receipt.transactionHash.toLowerCase() !== operation.hash ||
      !address(receipt.from) ||
      receipt.from.toLowerCase() !== operation.context.account ||
      !address(receipt.to) ||
      receipt.to.toLowerCase() !== operation.intent.to ||
      !quantity(receipt.blockNumber) ||
      !hash(receipt.blockHash) ||
      (receipt.status !== "0x0" && receipt.status !== "0x1")
    )
      return { status: "unknown", reason: "receipt-mismatch" };
    const [height, block] = await Promise.all([
      read("eth_blockNumber", []),
      read("eth_getBlockByNumber", [receipt.blockNumber, false]),
    ]);
    if (
      !quantity(height) ||
      !record(block) ||
      !quantity(block.number) ||
      block.number !== receipt.blockNumber ||
      !hash(block.hash) ||
      block.hash.toLowerCase() !== receipt.blockHash.toLowerCase() ||
      BigInt(height) < BigInt(receipt.blockNumber)
    )
      return { status: "unknown", reason: "canonical-block-unavailable" };
    const observed = BigInt(height) - BigInt(receipt.blockNumber) + BigInt(1);
    if (observed < BigInt(confirmations))
      return {
        status: "pending",
        reason: "awaiting-confirmations",
        confirmations: observed.toString(),
      };
    const finalChain = await read("eth_chainId", []);
    if (
      !quantity(finalChain) ||
      BigInt(finalChain) !== BigInt(operation.context.chainId)
    )
      return { status: "unknown", reason: "wrong-chain" };
    return {
      status: receipt.status === "0x1" ? "confirmed" : "reverted",
      reason:
        receipt.status === "0x1" ? "confirmed-receipt" : "reverted-receipt",
      confirmations: observed.toString(),
      receipt,
    };
  } catch {
    return {
      status: "unknown",
      reason: signal?.aborted ? "aborted" : "rpc-unavailable",
    };
  }
}

export function assetTestnetTransactionUrl(
  transactionHash: string,
): string | undefined {
  return hash(transactionHash) && ASSET_TESTNET_NETWORK.blockExplorerUrls[0]
    ? `${ASSET_TESTNET_NETWORK.blockExplorerUrls[0]}/tx/${transactionHash}`
    : undefined;
}

/** Decode only this factory's one matched non-indexed deployment event. */
export function decodeFactoryTokenDeployment(
  receipt: unknown,
): Readonly<{ token: string; exchange: string; creator: string }> | undefined {
  if (
    !record(receipt) ||
    receipt.status !== "0x1" ||
    !hash(receipt.transactionHash) ||
    !address(receipt.from) ||
    !address(receipt.to) ||
    receipt.to.toLowerCase() !== TESTNET_FACTORY ||
    !Array.isArray(receipt.logs)
  )
    return undefined;
  const matches = receipt.logs.filter(
    (log) =>
      record(log) &&
      address(log.address) &&
      log.address.toLowerCase() === TESTNET_FACTORY &&
      hash(log.transactionHash) &&
      log.transactionHash.toLowerCase() ===
        (receipt.transactionHash as string).toLowerCase() &&
      log.removed !== true &&
      Array.isArray(log.topics) &&
      log.topics.length === 1 &&
      typeof log.topics[0] === "string" &&
      log.topics[0].toLowerCase() === TOKEN_DEPLOYED_TOPIC &&
      typeof log.data === "string" &&
      /^0x(?:0{24}[\da-f]{40}){3}$/i.test(log.data),
  );
  if (matches.length !== 1) return undefined;
  const data = (matches[0] as Record<string, string>).data.slice(2);
  const [token, exchange, creator] = [0, 1, 2].map((index) =>
    `0x${data.slice(index * 64 + 24, index * 64 + 64)}`.toLowerCase(),
  );
  if (
    !address(token) ||
    !address(exchange) ||
    !address(creator) ||
    token === exchange ||
    creator !== receipt.from.toLowerCase()
  )
    return undefined;
  return { token, exchange, creator };
}
