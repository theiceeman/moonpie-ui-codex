import {
  type TokenChainFilter,
  tokenChainSelectionFromQuery,
} from "../../lib/token-chains.ts";

export const CHAIN_SELECTION_STORAGE_KEY = "moonpie:discovery-chain:v1";

/** Public discovery scope only; never persist wallet/network or account state. */
export function parseChainSelection(
  stored: string | null,
): TokenChainFilter | undefined {
  if (!stored || stored.length > 256) return undefined;
  try {
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== "object" || Array.isArray(value))
      return undefined;
    const record = value as { version?: unknown; chain?: unknown };
    if (record.version !== 1 || typeof record.chain !== "string")
      return undefined;
    return tokenChainSelectionFromQuery(record.chain);
  } catch {
    return undefined;
  }
}

export function serializeChainSelection(chain: TokenChainFilter): string {
  return JSON.stringify({ version: 1, chain });
}

/** An explicit supported URL takes precedence over a saved discovery choice. */
export function resolveInitialChainSelection(
  stored: string | null,
  query: string | null,
): TokenChainFilter {
  return (
    tokenChainSelectionFromQuery(query) ?? parseChainSelection(stored) ?? "all"
  );
}
