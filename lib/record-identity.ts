import { Tokens } from "../constants/index.ts";
import type { Token } from "../constants/types.ts";
import {
  appendTokenRouteQuery,
  tokenRouteSegment,
} from "./token-contract-identity.ts";

// Exact lookup in the supplied data source. Unknown IDs never fall back to a token.
export function findToken(tokens: readonly Token[], id: string) {
  return tokens.find((token) => token.id === id);
}

export function findCreator(tokens: readonly Token[], address: string) {
  const createdTokens = tokens.filter(
    (token) => token.owner.toLowerCase() === address.toLowerCase(),
  );
  if (!createdTokens.length) return undefined;
  return { address: createdTokens[0].owner, createdTokens };
}

export type CreatorRecord = NonNullable<ReturnType<typeof findCreator>>;

export function tokenHref(token: Token | string) {
  const record = typeof token === "string" ? findToken(Tokens, token) : token;
  const segment = record && tokenRouteSegment(record);
  const launch = record?.testnet?.launchHash;
  return segment
    ? appendTokenRouteQuery(`/token/${segment}`, { launch })
    : `/token/${encodeURIComponent(typeof token === "string" ? token : token.id)}`;
}

export function creatorHref(address: string) {
  return `/profile/${encodeURIComponent(address)}`;
}

export function tokenCreatorHref(token: Pick<Token, "id" | "owner">) {
  const href = creatorHref(token.owner);
  return token.id.startsWith("demo-launch-") ||
    token.id.startsWith("demo-market-")
    ? `${href}?preview=local`
    : href;
}
