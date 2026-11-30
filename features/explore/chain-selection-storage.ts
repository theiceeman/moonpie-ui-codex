import {
  type TokenChainFilter,
  tokenChainSelectionFromQuery,
} from "../../lib/token-chains.ts";
import { parseTokenContractRoute } from "../../lib/token-contract-identity.ts";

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

export function tokenRouteChain(pathname: string) {
  const token = /^\/token\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (!token) return;
  try {
    return parseTokenContractRoute(decodeURIComponent(token))?.chain;
  } catch {
    // The token page handles invalid route segments.
  }
}

/** A deployment's chain applies only to its route. */
export function resolveLaunchpadRouteChain(
  pathname: string,
  query: string | null,
  selected: TokenChainFilter,
): TokenChainFilter {
  if (pathname === "/reward") return "assetchain";
  const chain =
    tokenRouteChain(pathname) ??
    tokenChainSelectionFromQuery(query) ??
    selected;
  return pathname === "/create" && chain === "all" ? "assetchain" : chain;
}
