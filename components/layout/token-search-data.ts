import type { Token, TokenChain } from "../../constants/types.ts";
import { getTokenChain, tokenChainKey } from "../../lib/token-chains.ts";

export const RECENT_TOKEN_SEARCHES_KEY = "moonpie:recent-token-searches:v1";
export const MAX_RECENT_TOKEN_SEARCHES = 10;

/** Only public source identity is saved, never query text, account or token metadata. */
export type RecentTokenSearch = Readonly<{
  id: string;
  chain: TokenChain | "unknown";
}>;

type TokenIdentity = Pick<Token, "id" | "chain">;

export function recentTokenSearchKey(record: RecentTokenSearch): string {
  return `${record.chain}:${record.id}`;
}

function validRecord(value: unknown): value is RecentTokenSearch {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<RecentTokenSearch>;
  return (
    typeof record.id === "string" &&
    record.id.length > 0 &&
    record.id.length <= 192 &&
    !Array.from(record.id).some(
      (character) =>
        character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127,
    ) &&
    (record.chain === "assetchain" ||
      record.chain === "bnb" ||
      record.chain === "unknown")
  );
}

function boundedRecords(records: readonly unknown[]): RecentTokenSearch[] {
  const seen = new Set<string>();
  const result: RecentTokenSearch[] = [];
  for (const record of records) {
    if (!validRecord(record)) continue;
    const key = recentTokenSearchKey(record);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ id: record.id, chain: record.chain });
    if (result.length === MAX_RECENT_TOKEN_SEARCHES) break;
  }
  return result;
}

export function parseRecentTokenSearches(
  stored: string | null,
): RecentTokenSearch[] {
  if (!stored || stored.length > 8192) return [];
  try {
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== "object") return [];
    const record = value as { version?: unknown; tokens?: unknown };
    return record.version === 1 && Array.isArray(record.tokens)
      ? boundedRecords(record.tokens)
      : [];
  } catch {
    return [];
  }
}

export function serializeRecentTokenSearches(
  records: readonly RecentTokenSearch[],
) {
  return JSON.stringify({ version: 1, tokens: boundedRecords(records) });
}

export function rememberTokenSearch(
  records: readonly RecentTokenSearch[],
  token: TokenIdentity,
): RecentTokenSearch[] {
  return boundedRecords([
    { id: token.id, chain: getTokenChain(token) ?? "unknown" },
    ...records,
  ]);
}

/** Missing session-local records stay unavailable instead of resolving by ticker or ID alone. */
export function resolveRecentTokenSearches<T extends TokenIdentity>(
  records: readonly RecentTokenSearch[],
  tokens: readonly T[],
): T[] {
  const byIdentity = new Map(
    tokens.map((token) => [tokenChainKey(token), token]),
  );
  return records.flatMap((record) => {
    const token = byIdentity.get(recentTokenSearchKey(record));
    return token ? [token] : [];
  });
}
