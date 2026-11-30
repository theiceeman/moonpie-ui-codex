import type { TokenChain } from "../../constants/types.ts";
import { fetchTestnetBackend } from "./backend-fetch.ts";
import {
  requireTestnetApiOrigin,
  requireTestnetFactoryProfile,
} from "./config.ts";
import { parseBackendToken } from "./market-api.ts";
import {
  addressWord,
  testnetCloneCode,
  testnetMarketRpc,
} from "./market-deployment.ts";
import {
  parseRewardBearer,
  parseRewardIdentity,
} from "./reward-account-api.ts";

export type MoonTalkComment = Readonly<{
  id: string;
  author: string;
  message: string;
  createdAt: number;
}>;
export type MoonTalkPost = Readonly<{
  chain: TokenChain;
  tokenId: string;
  account: string;
  exchangeAddress: string;
  tokenAddress: string;
  factory?: string;
  message: string;
  parentId?: string;
}>;
/** A requested network change must not invalidate itself when the wallet reports the new network. */
export function moonTalkSwitchIntent(identity: {
  mode: string;
  account?: string;
  chain?: TokenChain;
  chainId?: number;
  tokenId?: string;
  exchangeAddress?: string;
  tokenAddress?: string;
  factory?: string;
}) {
  return JSON.stringify([
    identity.mode,
    identity.account?.toLowerCase(),
    identity.chain,
    identity.chainId,
    identity.tokenId,
    identity.exchangeAddress?.toLowerCase(),
    identity.tokenAddress?.toLowerCase(),
    identity.factory?.toLowerCase(),
  ]);
}
export class MoonTalkApiError extends Error {
  readonly status: 400 | 401 | 409 | 503;
  constructor(status: MoonTalkApiError["status"] = 503) {
    super(
      status === 409
        ? "The original message is no longer available. Refresh the conversation and try again."
        : "Your message could not be sent. Try again.",
    );
    this.status = status;
  }
}
const uuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);
const address = (value: unknown): value is string =>
  typeof value === "string" &&
  /^0x[\da-f]{40}$/i.test(value) &&
  !/^0x0{40}$/i.test(value);
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const excerpt = (message: string) =>
  message.replace(/\s+/g, " ").trim().slice(0, 160);
const replyHeader = (parent: MoonTalkComment) =>
  `[MoonTalk reply: ${parent.id}]\n> ${excerpt(parent.message)}\n\n`;

export function parseMoonTalkPost(value: unknown): MoonTalkPost {
  const row = object(value);
  if (
    Object.keys(row).some(
      (key) =>
        ![
          "chain",
          "tokenId",
          "account",
          "exchangeAddress",
          "tokenAddress",
          "factory",
          "message",
          "parentId",
        ].includes(key),
    ) ||
    (row.chain !== "assetchain" && row.chain !== "bnb") ||
    !uuid(row.tokenId) ||
    !address(row.account) ||
    !address(row.exchangeAddress) ||
    !address(row.tokenAddress) ||
    (row.factory !== undefined && !address(row.factory)) ||
    typeof row.message !== "string" ||
    !row.message.trim() ||
    row.message.length > 500 ||
    Array.from(row.message).some((character) => {
      const code = character.charCodeAt(0);
      return (
        (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127
      );
    }) ||
    (row.parentId !== undefined && !uuid(row.parentId))
  )
    throw new MoonTalkApiError(400);
  return {
    chain: row.chain,
    tokenId: row.tokenId,
    account: row.account.toLowerCase(),
    exchangeAddress: row.exchangeAddress.toLowerCase(),
    tokenAddress: row.tokenAddress.toLowerCase(),
    ...(row.factory ? { factory: String(row.factory).toLowerCase() } : {}),
    message: row.message.trim(),
    ...(row.parentId ? { parentId: row.parentId as string } : {}),
  };
}

export function parseMoonTalkComments(
  payload: unknown,
  tokenId: string,
): readonly MoonTalkComment[] {
  const envelope = object(payload);
  if (
    envelope.error !== false ||
    !Array.isArray(envelope.result) ||
    envelope.result.length > 10_000
  )
    throw new MoonTalkApiError();
  const ids = new Set<string>();
  return envelope.result.map((value) => {
    const row = object(value),
      user = object(row.user);
    const createdAt =
      typeof row.created_at === "string" ? Date.parse(row.created_at) : NaN;
    if (
      row.token_id !== tokenId ||
      !uuid(row.unique_id) ||
      ids.has(row.unique_id) ||
      !address(user.wallet_address) ||
      typeof row.message !== "string" ||
      !row.message.trim() ||
      row.message.length > 5_000 ||
      !Number.isSafeInteger(createdAt) ||
      createdAt <= 0
    )
      throw new MoonTalkApiError();
    ids.add(row.unique_id);
    return {
      id: row.unique_id,
      author: user.wallet_address.toLowerCase(),
      message: row.message,
      createdAt,
    };
  });
}

/** The existing service persists message text only; replies remain readable in older clients. */
export function moonTalkReplyText(
  message: string,
  parentId: string | undefined,
  comments: readonly MoonTalkComment[],
) {
  if (!parentId) return message;
  const parent = comments.find((row) => row.id === parentId);
  if (!parent) throw new MoonTalkApiError(409);
  return `${replyHeader(parent)}${message}`;
}

/** Thread only actual stored quote references with an exact matching parent in this token's response. */
export function projectMoonTalkReplies(comments: readonly MoonTalkComment[]) {
  const byId = new Map(comments.map((row) => [row.id, row]));
  return comments.map((row) => {
    const matched = /^\[MoonTalk reply: ([\da-f-]{36})\]\n/.exec(row.message);
    const parent = matched ? byId.get(matched[1]) : undefined;
    if (
      !parent ||
      parent.id === row.id ||
      /^\[MoonTalk reply: [\da-f-]{36}\]\n/.test(parent.message) ||
      parent.createdAt > row.createdAt ||
      !row.message.startsWith(replyHeader(parent))
    )
      return row;
    const body = row.message.slice(replyHeader(parent).length);
    if (!body.trim()) return row;
    return {
      ...row,
      message: body,
      parentId: parent.id,
      quotedReply: {
        id: parent.id,
        author: parent.author,
        message: excerpt(parent.message),
      },
    };
  });
}

/** Fixed-origin authenticated POST; never forwards a caller-selected URL, user ID or author. */
export async function postTestnetMoonTalk(
  value: unknown,
  authorization: string | null,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  const input = parseMoonTalkPost(value),
    origin = requireTestnetApiOrigin();
  let config: ReturnType<typeof requireTestnetFactoryProfile>;
  try {
    config = requireTestnetFactoryProfile(input.chain, input.factory);
  } catch {
    throw new MoonTalkApiError(400);
  }
  let bearer: string;
  try {
    bearer = parseRewardBearer(authorization);
  } catch {
    throw new MoonTalkApiError(401);
  }
  const budget = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
  const get = async (path: string, privateRead = false) => {
    const response = await fetchTestnetBackend(
      fetcher,
      `${origin}/api/${path}`,
      {
        method: "GET",
        headers: privateRead ? { Authorization: bearer } : {},
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: budget,
      },
    );
    if (!response.ok)
      throw new MoonTalkApiError(
        response.status === 401 || response.status === 403 ? 401 : 503,
      );
    const raw = await response.text();
    if (raw.length > 1_048_576) throw new MoonTalkApiError();
    return JSON.parse(raw) as unknown;
  };
  // Bind the bearer to its actual owner rather than trusting a caller-supplied author ID.
  try {
    parseRewardIdentity(await get("user/me", true), input.account);
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "status" in error &&
      error.status === 401
    )
      throw new MoonTalkApiError(401);
    throw new MoonTalkApiError();
  }
  const envelope = object(
    await get(`tokens/${input.tokenId}?chain=${config.apiChain}`),
  );
  let metadata: ReturnType<typeof parseBackendToken>;
  try {
    metadata = parseBackendToken(
      Array.isArray(envelope.result) ? envelope.result[0] : undefined,
      input.chain,
      config.profileId === "protected-v1",
    );
  } catch {
    throw new MoonTalkApiError(400);
  }
  if (
    envelope.error !== false ||
    metadata.backendId !== input.tokenId ||
    metadata.exchangeAddress !== input.exchangeAddress
  )
    throw new MoonTalkApiError(400);
  const rpc = testnetMarketRpc(config.rpc, budget, fetcher);
  const call = (data: string) =>
    rpc("eth_call", [{ to: input.exchangeAddress, data }, "latest"]);
  const [chain, code, payment, token] = await Promise.all([
    rpc("eth_chainId"),
    rpc("eth_getCode", [input.exchangeAddress, "latest"]),
    call("0x3013ce29"),
    call("0xfc0c546a"),
  ]);
  if (
    typeof chain !== "string" ||
    !/^0x[\da-f]+$/i.test(chain) ||
    BigInt(chain) !== BigInt(config.chainId) ||
    typeof code !== "string" ||
    code.toLowerCase() !== testnetCloneCode(config.implementation) ||
    addressWord(payment) !== config.payment.toLowerCase() ||
    addressWord(token) !== input.tokenAddress
  )
    throw new MoonTalkApiError(400);
  const commentsPath = `token/comments/${input.tokenId}?chain=${config.apiChain}`;
  const message = input.parentId
    ? moonTalkReplyText(
        input.message,
        input.parentId,
        parseMoonTalkComments(await get(commentsPath), input.tokenId),
      )
    : input.message;
  signal.throwIfAborted();
  const response = await fetchTestnetBackend(
    fetcher,
    `${origin}/api/${commentsPath}`,
    {
      method: "POST",
      headers: { Authorization: bearer, "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: budget,
    },
  );
  if (!response.ok)
    throw new MoonTalkApiError(
      response.status === 401 || response.status === 403
        ? 401
        : response.status === 400
          ? 400
          : 503,
    );
  const accepted = object(await response.json());
  if (accepted.error !== false || accepted.code !== 200)
    throw new MoonTalkApiError();
  // The service returns no comment DTO. Only a separate public read can confirm what was indexed.
  let comments: readonly MoonTalkComment[] | undefined;
  try {
    comments = parseMoonTalkComments(await get(commentsPath), input.tokenId);
  } catch {
    /* The accepted write remains distinct from a failed refresh. */
  }
  return {
    accepted: true as const,
    tokenId: input.tokenId,
    chainId: config.chainId,
    account: input.account,
    comments,
  };
}
