import { bridgeAmountFromUnits } from "../bridge-amount.ts";
import type { ExecutionMode } from "../execution-context.ts";
import type { EthereumProvider } from "../wallet/provider.ts";
import { requireTestnetNetwork, TESTNET_CHAIN_IDS } from "./config.ts";
import {
  isPublicWalletAddress,
  validateAssetsWallet,
} from "./wallet-assets.ts";

const proxy = "0xe2cda9543226732281be5e6bedd239005bb34d68";
const implementation = "0xce673cf30fb3c8fe8c2d8b47724dd354f39f344a";
const implementationSlot =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const claimData = "0x4e71d92d";
const claimedTopic =
  "0xf7a40077ff7a04c7e61f6f26fb13774259ddf1b6bce9ecf26a8276cdd3992683";
const transferTopic =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const chainId = TESTNET_CHAIN_IDS.assetchain;
const assets = Object.freeze({
  "0xd5f772b66a0e1707c60ca922c8e0e55a48fc4719": "MOCK",
  "0xec848af125c0c72fe7c1a01dc1257b2ff0dd1245": "TKN",
});
type Asset = keyof typeof assets;
type Amount = Readonly<{
  token: Asset;
  symbol: (typeof assets)[Asset];
  raw: bigint;
  amount: string;
}>;
export type TestnetRewardClaimReview = Readonly<{
  account: string;
  amounts: readonly Amount[];
}>;
export type TestnetRewardClaimSubmission = Readonly<{
  account: string;
  hash: string;
}>;
export type TestnetRewardClaimReceipt =
  | { status: "pending" | "unknown" | "reverted" | "empty" }
  | { status: "confirmed"; amounts: readonly Amount[] };
type ReadOptions = { fetcher?: typeof fetch; signal?: AbortSignal };
type SubmitOptions = ReadOptions & {
  mode: () => ExecutionMode;
  provider: EthereumProvider;
  isCurrent: () => boolean;
};

export class TestnetRewardClaimError extends Error {
  readonly code: "unavailable" | "changed" | "rejected";
  constructor(code: TestnetRewardClaimError["code"], message: string) {
    super(message);
    this.name = "TestnetRewardClaimError";
    this.code = code;
  }
}
function unavailable(): never {
  throw new TestnetRewardClaimError(
    "unavailable",
    "Your claim details couldn’t be verified. Try again.",
  );
}
function changed(): never {
  throw new TestnetRewardClaimError(
    "changed",
    "Your wallet or available rewards changed. Review again.",
  );
}
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const hash = (value: unknown): value is string =>
  typeof value === "string" &&
  /^0x[\da-f]{64}$/i.test(value) &&
  !/^0x0{64}$/i.test(value);
const quantity = (value: unknown): bigint =>
  typeof value === "string" && /^0x(?:0|[1-9a-f][\da-f]{0,63})$/i.test(value)
    ? BigInt(value)
    : unavailable();
const addressWord = (value: string) =>
  value.slice(2).toLowerCase().padStart(64, "0");
const decodedAddress = (value: unknown) =>
  typeof value === "string" && /^0{24}[\da-f]{40}$/.test(value)
    ? `0x${value.slice(24)}`
    : unavailable();
const isAsset = (value: string): value is Asset => Object.hasOwn(assets, value);
function words(value: unknown, count: number) {
  if (
    typeof value !== "string" ||
    !/^0x[\da-f]+$/i.test(value) ||
    value.length !== 2 + count * 64
  )
    return unavailable();
  return value.slice(2).toLowerCase().match(/.{64}/g) ?? [];
}
function amount(token: Asset, raw: bigint): Amount {
  return Object.freeze({
    token,
    symbol: assets[token],
    raw,
    amount: bridgeAmountFromUnits(raw, 18),
  });
}
function createRpc({ fetcher = fetch, signal }: ReadOptions) {
  const { rpc } = requireTestnetNetwork("assetchain");
  let id = 0;
  return async (method: string, params: unknown[] = []) => {
    const request = ++id;
    const response = await fetcher(rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: request, method, params }),
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([
        AbortSignal.timeout(15_000),
        ...(signal ? [signal] : []),
      ]),
    });
    if (!response.ok) return unavailable();
    const body = await response.text();
    if (body.length > 1_048_576) return unavailable();
    const row = object(JSON.parse(body));
    if (
      row.jsonrpc !== "2.0" ||
      row.id !== request ||
      row.error ||
      !("result" in row)
    )
      return unavailable();
    return row.result;
  };
}
type Rpc = ReturnType<typeof createRpc>;
async function verifyImplementation(rpc: Rpc, block: string) {
  const [slot, proxyCode, implementationCode] = await Promise.all([
    rpc("eth_getStorageAt", [proxy, implementationSlot, block]),
    rpc("eth_getCode", [proxy, block]),
    rpc("eth_getCode", [implementation, block]),
  ]);
  if (
    decodedAddress(words(slot, 1)[0]) !== implementation ||
    [proxyCode, implementationCode].some(
      (code) => typeof code !== "string" || !/^0x(?:[\da-f]{2})+$/i.test(code),
    )
  )
    return unavailable();
}

/** The onchain claim ledger is independent of the authenticated referral API. */
export async function readTestnetRewardClaim(
  account: string,
  options: ReadOptions = {},
): Promise<TestnetRewardClaimReview> {
  if (!isPublicWalletAddress(account)) return unavailable();
  const wallet = account.toLowerCase();
  const rpc = createRpc(options);
  const [chain, head] = await Promise.all([
    rpc("eth_chainId"),
    rpc("eth_getBlockByNumber", ["latest", false]),
  ]);
  const header = object(head);
  const block = `0x${quantity(header.number).toString(16)}`;
  if (quantity(chain) !== BigInt(chainId) || !hash(header.hash))
    return unavailable();
  const call = (to: string, data: string) =>
    rpc("eth_call", [{ to, data }, block]);
  const [supported, claims] = await Promise.all([
    call(proxy, "0xd3c7c2c7"),
    call(proxy, `0x7bcb4a64${addressWord(wallet)}`),
    verifyImplementation(rpc, block),
  ]);
  // The verified programme currently has exactly two assets. An added asset changes all-claims scope.
  const [offset, length, ...tokens] = words(supported, 4);
  const [first, second] = tokens.map(decodedAddress);
  if (
    BigInt(`0x${offset}`) !== BigInt(32) ||
    BigInt(`0x${length}`) !== BigInt(2) ||
    first === second ||
    !isAsset(first) ||
    !isAsset(second)
  )
    return unavailable();
  const entries = words(claims, 12);
  if (
    [96, 192, 288].some(
      (offset, index) => BigInt(`0x${entries[index]}`) !== BigInt(offset),
    ) ||
    [3, 6, 9].some((index) => BigInt(`0x${entries[index]}`) !== BigInt(2)) ||
    tokens.some((token, index) => token !== entries[index + 4])
  )
    return unavailable();
  const [decimals, canonical] = await Promise.all([
    Promise.all([first, second].map((token) => call(token, "0x313ce567"))),
    rpc("eth_getBlockByNumber", [block, false]),
  ]);
  if (
    decimals.some(
      (value) => BigInt(`0x${words(value, 1)[0]}`) !== BigInt(18),
    ) ||
    object(canonical).hash !== header.hash ||
    object(canonical).number !== block
  )
    return unavailable();
  return Object.freeze({
    account: wallet,
    amounts: Object.freeze(
      [first, second].map((token, index) =>
        amount(token, BigInt(`0x${entries[7 + index]}`)),
      ),
    ),
  });
}

const active = new Set<string>();
export async function submitTestnetRewardClaim(
  review: TestnetRewardClaimReview,
  options: SubmitOptions,
): Promise<TestnetRewardClaimSubmission> {
  const current = () => {
    if (
      options.mode() !== "testnet" ||
      options.signal?.aborted ||
      !options.isCurrent()
    )
      changed();
  };
  current();
  const account = review.account;
  if (!isPublicWalletAddress(account) || active.has(account)) return changed();
  active.add(account);
  try {
    const checkWallet = async () => {
      current();
      try {
        await validateAssetsWallet(
          options.provider,
          account,
          chainId,
          options.signal,
        );
      } catch {
        return changed();
      }
      current();
    };
    await checkWallet();
    const fresh = await readTestnetRewardClaim(account, options);
    if (
      !fresh.amounts.some(({ raw }) => raw > BigInt(0)) ||
      review.amounts.length !== fresh.amounts.length ||
      fresh.amounts.some(
        ({ token, raw }, index) =>
          token !== review.amounts[index].token ||
          raw !== review.amounts[index].raw,
      )
    )
      return changed();
    const rpc = createRpc(options);
    const transaction = {
      from: account,
      to: proxy,
      data: claimData,
      value: "0x0",
    };
    const [simulation, gas] = await Promise.all([
      rpc("eth_call", [transaction, "latest"]),
      rpc("eth_estimateGas", [transaction]),
    ]);
    if (simulation !== "0x" || quantity(gas) <= BigInt(0)) return unavailable();
    await checkWallet();
    let submitted: unknown;
    try {
      submitted = await options.provider.request({
        method: "eth_sendTransaction",
        params: [{ ...transaction, chainId: `0x${chainId.toString(16)}` }],
      });
    } catch (error) {
      if (object(error).code === 4001)
        throw new TestnetRewardClaimError(
          "rejected",
          "The request was cancelled in your wallet.",
        );
      return unavailable();
    }
    if (!hash(submitted)) return unavailable();
    return Object.freeze({ account, hash: submitted.toLowerCase() });
  } finally {
    active.delete(account);
  }
}

export function parseTestnetRewardClaimSubmission(
  value: unknown,
): TestnetRewardClaimSubmission | undefined {
  const { account, hash: transaction } = object(value);
  if (isPublicWalletAddress(account) && hash(transaction))
    return { account: account.toLowerCase(), hash: transaction.toLowerCase() };
}

/** Validate the no-argument call and reconcile all proxy payout logs with token transfers. */
export async function inspectTestnetRewardClaim(
  submission: TestnetRewardClaimSubmission,
  options: ReadOptions = {},
): Promise<TestnetRewardClaimReceipt> {
  const record = parseTestnetRewardClaimSubmission(submission);
  if (!record) return { status: "unknown" };
  try {
    const rpc = createRpc(options);
    const [chain, receiptValue] = await Promise.all([
      rpc("eth_chainId"),
      rpc("eth_getTransactionReceipt", [record.hash]),
    ]);
    if (quantity(chain) !== BigInt(chainId)) return { status: "unknown" };
    if (receiptValue === null) return { status: "pending" };
    const receipt = object(receiptValue);
    if (
      receipt.transactionHash !== record.hash ||
      receipt.from !== record.account ||
      receipt.to !== proxy ||
      !hash(receipt.blockHash) ||
      (receipt.status !== "0x0" && receipt.status !== "0x1")
    )
      return { status: "unknown" };
    const height = quantity(receipt.blockNumber);
    const [txValue, blockValue, head] = await Promise.all([
      rpc("eth_getTransactionByHash", [record.hash]),
      rpc("eth_getBlockByNumber", [receipt.blockNumber, false]),
      rpc("eth_blockNumber"),
    ]);
    const tx = object(txValue),
      block = object(blockValue);
    const txChain =
      tx.chainId !== undefined
        ? quantity(tx.chainId)
        : (quantity(tx.v) - BigInt(35)) / BigInt(2);
    if (
      tx.hash !== record.hash ||
      tx.from !== record.account ||
      tx.to !== proxy ||
      tx.input !== claimData ||
      quantity(tx.value) !== BigInt(0) ||
      txChain !== BigInt(chainId) ||
      tx.blockHash !== receipt.blockHash ||
      tx.blockNumber !== receipt.blockNumber ||
      block.hash !== receipt.blockHash ||
      block.number !== receipt.blockNumber ||
      quantity(head) < height
    )
      return { status: "unknown" };
    if (quantity(head) === height) return { status: "pending" };
    if (receipt.status === "0x0") return { status: "reverted" };
    if (!Array.isArray(receipt.logs)) return { status: "unknown" };
    await verifyImplementation(rpc, `0x${height.toString(16)}`);
    const claimed = new Map<Asset, bigint>();
    const transfers = new Map<Asset, bigint>();
    const walletTopic = `0x${addressWord(record.account)}`;
    const proxyTopic = `0x${addressWord(proxy)}`;
    for (const value of receipt.logs) {
      const log = object(value);
      if (
        !Array.isArray(log.topics) ||
        log.removed === true ||
        log.transactionHash !== record.hash
      )
        continue;
      const [signature, first, second] = log.topics;
      if (log.address === proxy && signature === claimedTopic) {
        if (log.topics.length !== 3 || first !== walletTopic)
          return { status: "unknown" };
        const token = decodedAddress(words(second, 1)[0]);
        if (!isAsset(token)) return { status: "unknown" };
        const raw = BigInt(`0x${words(log.data, 1)[0]}`);
        if (raw <= BigInt(0)) return { status: "unknown" };
        claimed.set(token, (claimed.get(token) ?? BigInt(0)) + raw);
      } else if (
        typeof log.address === "string" &&
        isAsset(log.address) &&
        signature === transferTopic &&
        first === proxyTopic &&
        second === walletTopic &&
        log.topics.length === 3
      ) {
        const token = log.address;
        transfers.set(
          token,
          (transfers.get(token) ?? BigInt(0)) +
            BigInt(`0x${words(log.data, 1)[0]}`),
        );
      }
    }
    if (
      claimed.size !== transfers.size ||
      [...claimed].some(([token, raw]) => transfers.get(token) !== raw)
    )
      return { status: "unknown" };
    if (!claimed.size) return { status: "empty" };
    return {
      status: "confirmed",
      amounts: [...claimed].map(([token, raw]) => amount(token, raw)),
    };
  } catch {
    return { status: "unknown" };
  }
}
