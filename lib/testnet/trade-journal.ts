import type { GraduatedTradeSubmission } from "./graduated-trade.ts";
import type { LegacyTradeSubmission } from "./legacy-trade.ts";

type Submission = LegacyTradeSubmission | GraduatedTradeSubmission;
type StorageLike = Pick<Storage, "getItem" | "setItem">;
export const TESTNET_TRADE_JOURNAL_KEY = "moonpie:launchpad:testnet:trades:v1";
const limit = 50;
let sessionRecords: Submission[] = [];
let persistenceFailed = false;
const address = (value: unknown): value is string =>
  typeof value === "string" && /^0x[\da-f]{40}$/i.test(value);
export function isTestnetTradeSubmission(value: unknown): value is Submission {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Partial<Submission>;
  return (
    row.mode === "testnet" &&
    ["approve", "buy", "sell"].includes(row.action ?? "") &&
    typeof row.hash === "string" &&
    /^0x[\da-f]{64}$/i.test(row.hash) &&
    (row.factory === undefined || address(row.factory)) &&
    address(row.to) &&
    typeof row.data === "string" &&
    row.data.length <= 8_192 &&
    /^0x(?:[\da-f]{2})+$/i.test(row.data) &&
    typeof row.submittedAt === "number" &&
    Number.isSafeInteger(row.submittedAt) &&
    row.submittedAt > 0 &&
    !!row.context &&
    ((row.context.chain === "assetchain" && row.context.chainId === 42421) ||
      (row.context.chain === "bnb" && row.context.chainId === 97)) &&
    address(row.context.account) &&
    address(row.context.exchange) &&
    address(row.context.token) &&
    address(row.context.paymentToken) &&
    (row.context.factory === undefined || address(row.context.factory)) &&
    ["buy", "sell"].includes(row.context.direction) &&
    typeof row.context.amount === "string" &&
    row.context.amount.length <= 128 &&
    /^\d+(?:\.\d+)?$/.test(row.context.amount) &&
    (row.route === undefined ||
      row.route === "graduated" ||
      (row.route === "protected-curve" &&
        !!row.factory &&
        row.factory.toLowerCase() === row.context.factory?.toLowerCase()))
  );
}
function key(row: Submission) {
  return `${row.context.chainId}:${row.context.account.toLowerCase()}:${row.hash.toLowerCase()}:${row.action}`;
}
function snapshot(row: Submission): Submission {
  const context = Object.freeze({
    chain: row.context.chain,
    chainId: row.context.chainId,
    account: row.context.account,
    exchange: row.context.exchange,
    token: row.context.token,
    paymentToken: row.context.paymentToken,
    direction: row.context.direction,
    amount: row.context.amount,
    ...(row.context.factory === undefined
      ? {}
      : { factory: row.context.factory }),
    ...(typeof row.context.providerId === "string" &&
    row.context.providerId.length <= 128
      ? { providerId: row.context.providerId }
      : {}),
  });
  const base = {
    mode: "testnet" as const,
    action: row.action,
    hash: row.hash,
    ...(row.factory === undefined ? {} : { factory: row.factory }),
    context,
    to: row.to,
    data: row.data,
    submittedAt: row.submittedAt,
  };
  return Object.freeze(
    "route" in row && row.route === "graduated"
      ? {
          ...base,
          route: "graduated" as const,
          router: row.router,
          pool: row.pool,
          token0: row.token0,
          spendRaw: row.spendRaw,
          minReceiveRaw: row.minReceiveRaw,
          spendDecimals: row.spendDecimals,
          receiveDecimals: row.receiveDecimals,
        }
      : row.route === "protected-curve"
        ? { ...base, route: row.route }
        : base,
  );
}
function merge(...sources: readonly (readonly Submission[])[]): Submission[] {
  const byKey = new Map<string, Submission>();
  for (const source of sources)
    for (const row of source) byKey.set(key(row), snapshot(row));
  return [...byKey.values()]
    .sort((a, b) => a.submittedAt - b.submittedAt)
    .slice(-limit);
}
function stored(storage?: StorageLike): {
  records: Submission[];
  unavailable: boolean;
} {
  if (!storage) return { records: [], unavailable: true };
  try {
    const raw = storage.getItem(TESTNET_TRADE_JOURNAL_KEY) ?? "[]";
    if (raw.length > 524_288) return { records: [], unavailable: true };
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return { records: [], unavailable: true };
    const bounded = data.slice(-limit);
    const records = bounded.filter(isTestnetTradeSubmission);
    return { records, unavailable: records.length !== bounded.length };
  } catch {
    return { records: [], unavailable: true };
  }
}

/** Hashes and their public original context survive wallet/mode changes even if persistence fails. */
export function recordTestnetTradeSubmission(
  submission: Submission,
  storage?: StorageLike,
): { persistent: boolean } {
  if (!isTestnetTradeSubmission(submission)) return { persistent: false };
  // Retain first, before getters, quota checks or storage permissions can throw.
  sessionRecords = merge(sessionRecords, [submission]);
  const previous = stored(storage);
  sessionRecords = merge(previous.records, sessionRecords);
  if (!storage || previous.unavailable) {
    persistenceFailed = true;
    return { persistent: false };
  }
  try {
    storage.setItem(TESTNET_TRADE_JOURNAL_KEY, JSON.stringify(sessionRecords));
    persistenceFailed = false;
    return { persistent: true };
  } catch {
    persistenceFailed = true;
    return { persistent: false };
  }
}

export function readTestnetTradeJournal(storage?: StorageLike): {
  records: unknown[];
  unavailable: boolean;
} {
  const previous = stored(storage);
  sessionRecords = merge(previous.records, sessionRecords);
  return {
    records: [...sessionRecords],
    unavailable: previous.unavailable || persistenceFailed,
  };
}
