import { Tokens } from "../constants/index.ts";
import type { Token } from "../constants/types.ts";
import type { MarketPool } from "../features/demo/market-economics-demo.ts";
import { sampleTokenMovement } from "../features/explore/token-history-demo.ts";
import { bridgeAmountToUnits } from "./bridge-amount.ts";
import { isDemoWalletAccount } from "./demo-wallet-identities.ts";
import type { Locale } from "./i18n/locale.ts";
import {
  type MoonTalkContext,
  type MoonTalkQualification,
  moonTalkPolicy,
} from "./moon-talk-policy.ts";
import { getTokenChain, tokenChainKey } from "./token-chains.ts";
import { demoTokenDetails } from "./token-detail-data.ts";
import {
  type DemoHolderSnapshot,
  demoTokenActorAddress,
  getDemoHolderGraph,
} from "./token-holder-ledger.ts";
import { type TimeLabelTranslator, tradeAgeLabel } from "./trade-time.ts";

export {
  demoMoonTalkAuthorHolding,
  type MoonTalkContext,
  type MoonTalkPolicy,
  type MoonTalkQualification,
  moonTalkPolicy,
  qualifyMoonTalk,
} from "./moon-talk-policy.ts";
export { demoTokenActorAddress } from "./token-holder-ledger.ts";

type Identity = Pick<
  Token,
  "id" | "chain" | "symbol" | "marketPreview" | "demoDetails"
>;

type Session = {
  account?: string;
  source: "demo" | "wallet" | "public";
  authenticated: boolean;
};
export const DEMO_COMMENT_MAX_LENGTH = 500;
export const DEMO_COMMENT_LIMIT = 100;
const publicKeys = new Set(Tokens.map(tokenChainKey));

export type DemoTokenComment = Readonly<{
  id: string;
  tokenKey: string;
  author: string;
  message: string;
  parentId?: string;
  /** Fixed sample relative age; local submissions instead have a wall-clock time. */
  ageSeconds: number;
  createdAt?: number;
  likes: number;
  likedBy: readonly string[];
}>;

/** One manually requested local example, never a market or network subscription. */
export type DemoMoonTalkIncomingEvent = Readonly<{
  id: string;
  tokenKey: string;
  contextKey: string;
  createdAt: number;
  source: "manual-demo";
}>;

function knownPublicToken(token: Identity) {
  return (
    publicKeys.has(tokenChainKey(token)) ||
    (getTokenChain(token) !== undefined &&
      /^demo-market-[1-9]\d*$/.test(token.id) &&
      Boolean(sampleTokenMovement(token)))
  );
}

function knownDiscussionToken(token: Identity) {
  return (
    knownPublicToken(token) ||
    (token.chain === "assetchain" &&
      /^demo-launch-[\w-]+$/.test(token.id) &&
      token.demoDetails?.source === "demo-launch" &&
      token.demoDetails.checkpointId === token.id)
  );
}

export function canUseDemoDiscussion({
  account,
  source,
  authenticated,
}: Session) {
  return source === "demo" && authenticated && isDemoWalletAccount(account);
}

export function demoTokenComments(
  token: Identity,
): readonly DemoTokenComment[] | undefined {
  if (!knownDiscussionToken(token)) return;
  if (!publicKeys.has(tokenChainKey(token))) return Object.freeze([]);
  const key = tokenChainKey(token);
  const firstId = `${key}:sample:1`;
  return Object.freeze(
    [
      {
        id: firstId,
        author: demoTokenActorAddress(key, 20),
        message: `${token.symbol} has the kind of artwork that makes you stop scrolling. Keeping an eye on this crew.`,
        ageSeconds: 2_520,
        likes: 12,
      },
      {
        id: `${key}:sample:2`,
        author: demoTokenActorAddress(key, 21),
        message:
          "The community is half the fun. What part of the project would you like to see next?",
        ageSeconds: 1_740,
        likes: 7,
      },
      {
        id: `${key}:sample:3`,
        author: demoTokenActorAddress(key, 22),
        message:
          "More updates from the creator would be great. Here for the conversation.",
        parentId: firstId,
        ageSeconds: 1_080,
        likes: 4,
      },
    ].map((comment) =>
      Object.freeze({ ...comment, tokenKey: key, likedBy: Object.freeze([]) }),
    ),
  );
}

export function demoCommentError(message: string) {
  if (typeof message !== "string" || !message.trim())
    return "Write a comment to continue.";
  if (message.length > DEMO_COMMENT_MAX_LENGTH)
    return `Keep your comment within ${DEMO_COMMENT_MAX_LENGTH} characters.`;
}

/** A fictional public sender must still meet MoonTalk's exact current entry value. */
export function demoMoonTalkIncomingAuthor(
  token: Token,
  pool?: MarketPool,
  ledger?: DemoHolderSnapshot,
): string | undefined {
  if (!knownDiscussionToken(token)) return;
  const holders = getDemoHolderGraph(token, pool, ledger);
  const price = demoTokenDetails(token, pool)?.priceUsdExact;
  const priceUnits = price && bridgeAmountToUnits(price, 18);
  if (!holders || !priceUnits) return;
  return holders.nodes.find((node) => {
    if (node.role !== "wallet") return false;
    const quantity = bridgeAmountToUnits(node.quantity, 18);
    return (
      quantity !== undefined &&
      quantity * priceUnits >= BigInt("1000000000000000000000000000000000000")
    );
  })?.address;
}

export function createDemoIncomingComment(
  token: Token,
  comments: readonly DemoTokenComment[],
  event: DemoMoonTalkIncomingEvent,
  pool?: MarketPool,
  ledger?: DemoHolderSnapshot,
): readonly DemoTokenComment[] | undefined {
  const key = tokenChainKey(token);
  if (
    !knownDiscussionToken(token) ||
    event.source !== "manual-demo" ||
    event.tokenKey !== key ||
    !event.contextKey ||
    event.contextKey.length > 1024 ||
    !event.id.startsWith(`manual-demo:${event.contextKey}:`) ||
    event.id.length > 2048 ||
    !Number.isSafeInteger(event.createdAt) ||
    event.createdAt < 0 ||
    event.createdAt > 8_640_000_000_000_000 ||
    comments.some((comment) => comment.tokenKey !== key)
  )
    return;
  if (comments.some((comment) => comment.id === event.id)) return comments;
  if (comments.length >= DEMO_COMMENT_LIMIT) return;
  const author = demoMoonTalkIncomingAuthor(token, pool, ledger);
  if (!author) return;
  return Object.freeze([
    Object.freeze({
      id: event.id,
      tokenKey: key,
      author,
      message: `Hello ${token.symbol} crew! This is a sample MoonTalk message added from Demo settings.`,
      createdAt: event.createdAt,
      ageSeconds: 0,
      likes: 0,
      likedBy: Object.freeze([]),
    }),
    ...comments,
  ]);
}

export function addDemoTokenComment({
  token,
  comments,
  message,
  parentId,
  now,
  serial,
  qualification,
  ...session
}: MoonTalkContext & {
  comments: readonly DemoTokenComment[];
  message: string;
  parentId?: string;
  now: number;
  serial: number;
  qualification?: MoonTalkQualification;
}): readonly DemoTokenComment[] {
  if (!canUseDemoDiscussion(session))
    throw new Error("Verify the sample wallet to comment.");
  const policy = moonTalkPolicy({ ...session, token }, qualification);
  if (!policy.canPost)
    throw new Error(
      policy.reason === "insufficient"
        ? "Hold at least $1 of this token to post in MoonTalk."
        : "Current token holdings could not be verified.",
    );
  const key = tokenChainKey(token);
  if (
    !knownDiscussionToken(token) ||
    comments.some((comment) => comment.tokenKey !== key)
  )
    throw new Error("This conversation is unavailable.");
  const error = demoCommentError(message);
  if (error) throw new Error(error);
  if (comments.length >= DEMO_COMMENT_LIMIT)
    throw new Error("This preview has reached its comment limit.");
  if (
    !Number.isSafeInteger(now) ||
    now < 0 ||
    now > 8_640_000_000_000_000 ||
    !Number.isSafeInteger(serial) ||
    serial < 0
  )
    throw new Error("This comment could not be added.");
  if (
    parentId &&
    !comments.some((comment) => comment.id === parentId && !comment.parentId)
  )
    throw new Error("Choose an existing conversation to reply to.");
  const id = `${key}:local:${now}:${serial}`;
  if (comments.some((comment) => comment.id === id))
    throw new Error("This comment has already been added.");
  return Object.freeze([
    Object.freeze({
      id,
      tokenKey: key,
      author: session.account as string,
      message: message.trim(),
      parentId,
      createdAt: now,
      ageSeconds: 0,
      likes: 0,
      likedBy: Object.freeze([]),
    }),
    ...comments,
  ]);
}

export function toggleDemoCommentLike(
  token: Identity,
  comments: readonly DemoTokenComment[],
  id: string,
  session: Session,
) {
  if (!canUseDemoDiscussion(session))
    throw new Error("Verify the sample wallet to like comments.");
  if (
    !knownDiscussionToken(token) ||
    comments.some((comment) => comment.tokenKey !== tokenChainKey(token))
  )
    throw new Error("This conversation is unavailable.");
  const account = session.account?.toLowerCase() as string;
  return Object.freeze(
    comments.map((comment) => {
      if (comment.id !== id) return comment;
      const liked = comment.likedBy.includes(account);
      return Object.freeze({
        ...comment,
        likes: comment.likes + (liked ? -1 : 1),
        likedBy: Object.freeze(
          liked
            ? comment.likedBy.filter((address) => address !== account)
            : [...comment.likedBy, account],
        ),
      });
    }),
  );
}

export function demoCommentAge(
  comment: Pick<DemoTokenComment, "ageSeconds" | "createdAt">,
  now: number,
  t?: TimeLabelTranslator,
  locale: Locale = "en",
) {
  const seconds =
    comment.createdAt === undefined
      ? comment.ageSeconds
      : Math.max(0, Math.floor((now - comment.createdAt) / 1_000));
  return tradeAgeLabel(seconds, t, locale);
}

export function demoTokenHolders(
  token: Identity & Pick<Token, "bonded" | "marketCap" | "marketPreview">,
  pool?: MarketPool,
  ledger?: DemoHolderSnapshot,
) {
  const data = getDemoHolderGraph(token, pool, ledger);
  if (!data) return;
  return Object.freeze({
    totalSupply: data.totalSupply,
    totalHolders: data.nodes.length,
    totalWalletCount: data.totalWalletCount,
    shownPercent: data.coverage.knownSupplyPercent,
    rows: Object.freeze(
      data.nodes.map((row) =>
        Object.freeze({
          address: row.address,
          quantity: row.quantity,
          percentage: row.percentage,
          creator: row.creator,
          kind:
            row.role === "wallet"
              ? row.creator
                ? ("dev" as const)
                : undefined
              : row.role,
          role:
            row.role === "wallet"
              ? row.creator
                ? "Dev wallet"
                : undefined
              : row.role === "pool"
                ? "Liquidity pool"
                : "Bonding curve",
        }),
      ),
    ),
  });
}

export function demoTokenHoldersCount(
  token: Identity & Pick<Token, "bonded" | "marketCap" | "marketPreview">,
  pool?: MarketPool,
  ledger?: DemoHolderSnapshot,
) {
  return demoTokenHolders(token, pool, ledger)?.totalHolders;
}

/** Known top wallet allocation only; curve and liquidity reserves are not wallets. */
export function demoTokenTop10Allocation(
  token: Identity & Pick<Token, "bonded" | "marketCap" | "marketPreview">,
  pool?: MarketPool,
  ledger?: DemoHolderSnapshot,
): number | undefined {
  const data = demoTokenHolders(token, pool, ledger);
  if (!data) return;
  const supply = bridgeAmountToUnits(data.totalSupply, 18);
  if (!supply) return;
  const units = data.rows
    .filter((row) => row.kind !== "curve" && row.kind !== "pool")
    .slice(0, 10)
    .reduce(
      (sum, row) => sum + (bridgeAmountToUnits(row.quantity, 18) ?? BigInt(0)),
      BigInt(0),
    );
  return (
    Number((units * BigInt(1_000_000) + supply / BigInt(2)) / supply) / 10_000
  );
}
