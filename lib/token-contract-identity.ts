import { Tokens } from "../constants/index.ts";
import type { Token, TokenChain } from "../constants/types.ts";
import { marketSeed } from "../features/demo/market-economics-demo.ts";
import { sampleTokenMovement } from "../features/explore/token-history-demo.ts";
import { getTokenChain, tokenChainKey } from "./token-chains.ts";

const fixtures = new Set(Tokens.map(tokenChainKey));

export function isTokenContractAddress(value: unknown): value is `0x${string}` {
  return (
    typeof value === "string" &&
    /^0x[\da-f]{40}$/i.test(value) &&
    !/^0x0{40}$/i.test(value)
  );
}

/**
 * These are the existing fictional detail-display addresses, not deployments.
 * Keep their seed unchanged so old copies, demo links and routes agree.
 */
function demoContractAddress(key: string) {
  const words = Array.from({ length: 5 }, (_, index) =>
    marketSeed(`${key}:display-contract:${index}`)
      .toString(16)
      .padStart(8, "0"),
  ).join("");
  return `0xde${words.slice(0, 38)}`;
}

export function tokenContractIdentity(token: Token):
  | Readonly<{
      chain: TokenChain;
      address: string;
      source: "contract" | "demo";
    }>
  | undefined {
  const chain = getTokenChain(token);
  if (!chain) return;
  if (isTokenContractAddress(token.contractAddress))
    return Object.freeze({
      chain,
      address: token.contractAddress.toLowerCase(),
      source: "contract",
    });
  // A malformed supplied contract must never turn into a fictional replacement.
  if (token.contractAddress !== undefined) return;
  const local =
    token.id.startsWith("demo-launch-") &&
    token.demoDetails?.source === "demo-launch" &&
    token.demoDetails.checkpointId === token.id;
  const arrival =
    /^demo-market-[1-9]\d*$/.test(token.id) &&
    Boolean(sampleTokenMovement(token));
  if (!fixtures.has(tokenChainKey(token)) && !local && !arrival) return;
  return Object.freeze({
    chain,
    address: demoContractAddress(tokenChainKey(token)),
    source: "demo",
  });
}

export function tokenRouteSegment(token: Token): string | undefined {
  const identity = tokenContractIdentity(token);
  return identity ? `${identity.chain}:${identity.address}` : undefined;
}

function decodedRouteSegment(input: string): string | undefined {
  try {
    return decodeURIComponent(input);
  } catch {
    return;
  }
}

/** Next can retain an encoded colon in params even when the visible URL has one. */
export function tokenRouteMatchesCanonical(token: Token, input: string) {
  const canonical = tokenRouteSegment(token);
  return canonical !== undefined && decodedRouteSegment(input) === canonical;
}

/** A full contract can be ambiguous across chains; no ticker/wallet fallback. */
export function resolveTokenRoute(tokens: readonly Token[], input: string) {
  const segment = decodedRouteSegment(input);
  if (segment === undefined) return;
  const legacy = tokens.filter((token) => token.id === segment);
  if (legacy.length) return legacy.length === 1 ? legacy[0] : undefined;
  const address = parseTokenContractRoute(segment);
  if (!address) return;
  const matching = tokens.filter((token) => {
    const identity = tokenContractIdentity(token);
    return (
      identity?.address === address.address &&
      (!address.chain || address.chain === identity.chain)
    );
  });
  return matching.length === 1 ? matching[0] : undefined;
}

export function parseTokenContractRoute(
  input: string,
): Readonly<{ chain?: TokenChain; address: string }> | undefined {
  if (isTokenContractAddress(input)) return { address: input.toLowerCase() };
  const [chain, address, extra] = input.split(":");
  if (
    extra !== undefined ||
    (chain !== "assetchain" && chain !== "bnb") ||
    !isTokenContractAddress(address)
  )
    return;
  return { chain, address: address.toLowerCase() };
}

/** Session-only local records cannot be resolved on the server. */
export function isLocalTokenRoute(input: string) {
  const segment = decodedRouteSegment(input);
  if (segment === undefined) return false;
  return (
    segment.startsWith("demo-launch-") ||
    /^demo-market-[1-9]\d*$/.test(segment) ||
    Boolean(parseTokenContractRoute(segment))
  );
}

export function appendTokenRouteQuery(
  href: string,
  values: Readonly<Record<string, string | readonly string[] | undefined>>,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string") query.append(key, value);
    else if (value) for (const item of value) query.append(key, item);
  }
  const serialized = query.toString();
  return serialized ? `${href}?${serialized}` : href;
}
