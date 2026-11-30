import type { TokenChain } from "../../constants/types.ts";
import { testnetFactoryProfiles } from "./config.ts";

export const testnetDeploymentTopic =
  "0xd7b4770d872cf541c7302a5671e3ceb80df26b15aacab2ba0f395c3056b9ad5f";
const tokenBuyTopic =
  "0x7480906ebd104a6d59b01553a078610f77a08ac2216d4b046f920bed1e5108ea";
const transferTopic =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export const isTestnetLaunchHash = (value: unknown): value is string =>
  typeof value === "string" &&
  /^0x[\da-f]{64}$/i.test(value) &&
  !/^0x0{64}$/i.test(value);

export const isAddress = (value: unknown): value is string =>
  typeof value === "string" &&
  /^0x[0-9a-f]{40}$/i.test(value) &&
  !/^0x0{40}$/i.test(value);
export const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export function addressWord(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^0x0{24}[0-9a-f]{40}$/i.test(value) ||
    !isAddress(`0x${value.slice(-40)}`)
  )
    throw Error("Invalid contract identity.");
  return `0x${value.slice(-40).toLowerCase()}`;
}

export function testnetCloneCode(implementation: string) {
  return `0x363d3d373d3d3d363d73${implementation.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3`;
}

export class TestnetMarketRpcUnavailableError extends Error {
  constructor() {
    super("The testnet data service could not be reached.");
  }
}

export class InvalidTestnetLaunchError extends Error {}

export function retryableMarketStatus(status: number) {
  return status === 408 || status === 429 || status >= 500;
}

export function waitForTestnetMarketRetry(delay: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, delay);
    signal.addEventListener("abort", abort, { once: true });
  });
}

export function testnetMarketRpc(
  url: string,
  signal: AbortSignal,
  fetcher: typeof fetch,
) {
  let serial = 0;
  return async (method: string, params: unknown[] = []) => {
    signal.throwIfAborted();
    const id = ++serial;
    const response = await fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal,
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }).catch((error: unknown) => {
      signal.throwIfAborted();
      if (error instanceof TypeError)
        throw new TestnetMarketRpcUnavailableError();
      throw error;
    });
    if (retryableMarketStatus(response.status))
      throw new TestnetMarketRpcUnavailableError();
    const envelope = response.ok
      ? object(
          await response.json().catch(() => {
            signal.throwIfAborted();
            throw new TestnetMarketRpcUnavailableError();
          }),
        )
      : {};
    const rpcError = object(envelope.error);
    if (
      envelope.jsonrpc === "2.0" &&
      envelope.id === id &&
      (rpcError.code === -32005 ||
        (typeof rpcError.message === "string" &&
          /header not found|block not found|missing trie node|rate limit|too many requests|timed? ?out|temporarily unavailable/i.test(
            rpcError.message,
          )))
    )
      throw new TestnetMarketRpcUnavailableError();
    if (
      envelope.jsonrpc !== "2.0" ||
      envelope.id !== id ||
      envelope.error ||
      !("result" in envelope)
    )
      throw Error("Testnet token identity could not be verified.");
    return envelope.result;
  };
}

type Rpc = ReturnType<typeof testnetMarketRpc>;

export class PendingTestnetDeploymentError extends Error {
  constructor() {
    super("The deployment is awaiting a confirmed block.");
  }
}
export function parseTestnetDeploymentLog(value: unknown, factory: string) {
  const log = object(value);
  if (
    !isAddress(log.address) ||
    log.address.toLowerCase() !== factory.toLowerCase() ||
    log.removed === true ||
    !Array.isArray(log.topics) ||
    log.topics.length !== 1 ||
    log.topics[0] !== testnetDeploymentTopic ||
    typeof log.data !== "string" ||
    !/^0x[\da-f]{192}$/i.test(log.data) ||
    !isTestnetLaunchHash(log.transactionHash)
  )
    return;
  return {
    tokenAddress: addressWord(`0x${log.data.slice(2, 66)}`),
    exchangeAddress: addressWord(`0x${log.data.slice(66, 130)}`),
    creator: addressWord(`0x${log.data.slice(130, 194)}`),
    hash: log.transactionHash.toLowerCase(),
  };
}

function readLaunchBuy(
  logs: Record<string, unknown>[],
  deployment: NonNullable<ReturnType<typeof parseTestnetDeploymentLog>>,
  payment: string,
) {
  const { exchangeAddress, tokenAddress, creator } = deployment;
  const buys = logs.filter(
    (log) =>
      log.address === exchangeAddress &&
      Array.isArray(log.topics) &&
      log.topics.length === 1 &&
      log.topics[0] === tokenBuyTopic,
  );
  const buy = buys[0];
  if (
    buys.length !== 1 ||
    typeof buy.data !== "string" ||
    !/^0x[\da-f]{256}$/i.test(buy.data) ||
    buy.data.slice(194).toLowerCase() !== creator.slice(2).padStart(64, "0") ||
    typeof buy.logIndex !== "string" ||
    !/^0x(?:0|[1-9a-f][\da-f]*)$/i.test(buy.logIndex)
  )
    return;
  const paymentWord = `0x${buy.data.slice(2, 66)}`;
  const tokenWord = `0x${buy.data.slice(66, 130)}`;
  const paymentRaw = BigInt(paymentWord);
  const tokenRaw = BigInt(tokenWord);
  const fee = BigInt(`0x${buy.data.slice(130, 194)}`);
  if (paymentRaw <= BigInt(0) || tokenRaw <= BigInt(0) || fee > paymentRaw)
    return;
  const transfer = (asset: string, from: string, to: string, data: string) =>
    logs.filter(
      (log) =>
        log.address === asset &&
        Array.isArray(log.topics) &&
        log.topics.length === 3 &&
        log.topics[0] === transferTopic &&
        log.topics[1] === `0x${from.slice(2).padStart(64, "0")}` &&
        log.topics[2] === `0x${to.slice(2).padStart(64, "0")}` &&
        log.data === data,
    ).length === 1;
  if (
    !transfer(payment, creator, tokenAddress, paymentWord) ||
    !transfer(payment, tokenAddress, exchangeAddress, paymentWord) ||
    !transfer(tokenAddress, exchangeAddress, creator, tokenWord)
  )
    return;
  return { paymentRaw, tokenRaw, logIndex: buy.logIndex };
}

/** The public hash is a lookup hint; the canonical receipt establishes factory and pair. */
export async function readTestnetMarketDeployment(
  chain: TokenChain,
  hash: string,
  head: string,
  rpc: Rpc,
) {
  if (!isTestnetLaunchHash(hash))
    throw new InvalidTestnetLaunchError("Invalid deployment hash.");
  const result = await rpc("eth_getTransactionReceipt", [hash]);
  if (result === null) throw new PendingTestnetDeploymentError();
  const receipt = object(result);
  const config = testnetFactoryProfiles(chain).find(
    ({ factory }) => factory.toLowerCase() === String(receipt.to).toLowerCase(),
  );
  if (
    !config ||
    receipt.status !== "0x1" ||
    String(receipt.transactionHash).toLowerCase() !== hash.toLowerCase() ||
    !isAddress(receipt.from) ||
    !isTestnetLaunchHash(receipt.blockHash) ||
    typeof receipt.blockNumber !== "string" ||
    !/^0x[\da-f]{1,64}$/i.test(receipt.blockNumber) ||
    !Array.isArray(receipt.logs)
  )
    throw new InvalidTestnetLaunchError(
      "The deployment receipt could not be verified.",
    );
  if (BigInt(receipt.blockNumber) >= BigInt(head))
    throw new PendingTestnetDeploymentError();
  const blockResult = await rpc("eth_getBlockByNumber", [
    receipt.blockNumber,
    false,
  ]);
  if (blockResult === null) throw new PendingTestnetDeploymentError();
  const block = object(blockResult);
  const timestamp = block.timestamp;
  if (
    block.hash !== receipt.blockHash ||
    block.number !== receipt.blockNumber ||
    typeof timestamp !== "string" ||
    !/^0x[\da-f]{1,16}$/i.test(timestamp)
  )
    throw new InvalidTestnetLaunchError(
      "The deployment block could not be verified.",
    );
  const createdAt = Number(BigInt(timestamp)) * 1000;
  if (
    !Number.isSafeInteger(createdAt) ||
    createdAt <= 0 ||
    createdAt > Date.now() + 60_000
  )
    throw new InvalidTestnetLaunchError("Invalid deployment time.");
  const logs = receipt.logs
    .map(object)
    .filter(
      (log) =>
        log.removed !== true &&
        log.transactionHash === receipt.transactionHash &&
        log.blockHash === receipt.blockHash &&
        log.blockNumber === receipt.blockNumber,
    );
  const events = logs.flatMap((log) => {
    const event = parseTestnetDeploymentLog(log, config.factory);
    return event ? [event] : [];
  });
  const deployment = events[0];
  if (
    events.length !== 1 ||
    deployment.hash !== hash.toLowerCase() ||
    deployment.creator !== receipt.from.toLowerCase() ||
    deployment.tokenAddress === deployment.exchangeAddress ||
    [deployment.tokenAddress, deployment.exchangeAddress].includes(
      config.payment.toLowerCase(),
    )
  )
    throw new InvalidTestnetLaunchError(
      "The factory deployment event could not be verified.",
    );
  return {
    ...deployment,
    config,
    blockNumber: BigInt(receipt.blockNumber).toString(),
    blockHash: receipt.blockHash.toLowerCase(),
    createdAt: new Date(createdAt).toISOString(),
    initialBuy: readLaunchBuy(logs, deployment, config.payment.toLowerCase()),
  };
}
