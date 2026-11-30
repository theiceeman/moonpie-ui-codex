import type { Token, TokenChain } from "../../constants/types.ts";
import { requireTestnetCreationProfile } from "./config.ts";
import { parseSavedTestnetTokenImageUrl } from "./launch-image.ts";
import {
  type TestnetLaunchSubmission,
  testnetLaunchIntentKey,
} from "./launchpad-create.ts";

export type SavedTestnetLaunch = Readonly<{
  submission: TestnetLaunchSubmission;
  logoUrl?: string;
  metadataAttempted?: boolean;
  metadataQueued?: boolean;
  metadataSaved?: boolean;
  tokenAddress?: string;
}>;
type StorageLike = Pick<Storage, "getItem" | "setItem">;
export const TESTNET_LAUNCH_JOURNAL_KEY =
  "moonpie:launchpad:testnet:launches:v1";
const limit = 20;
const maxStorageLength = 524_288;
const address = (value: unknown): value is string =>
  typeof value === "string" &&
  /^0x[\da-f]{40}$/i.test(value) &&
  !/^0x0{40}$/i.test(value);
const transactionHash = (value: unknown): value is string =>
  typeof value === "string" &&
  /^0x[\da-f]{64}$/i.test(value) &&
  !/^0x0{64}$/i.test(value);
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function valid(value: unknown): value is SavedTestnetLaunch {
  const row = object(object(value).submission),
    context = object(row.context);
  const expectedCreate =
    context.chain === "assetchain" ? "0x0f4e2456" : "0x5c797310";
  return (
    row.mode === "testnet" &&
    row.route === "launch" &&
    (row.action === "approve" || row.action === "create") &&
    transactionHash(row.hash) &&
    ((context.chain === "assetchain" && context.chainId === 42421) ||
      (context.chain === "bnb" && context.chainId === 97)) &&
    address(context.account) &&
    (context.providerId === undefined ||
      (typeof context.providerId === "string" &&
        context.providerId.length <= 128)) &&
    testnetLaunchIntentKey(
      context as unknown as TestnetLaunchSubmission["context"],
    ) !== undefined &&
    address(row.to) &&
    address(row.factory) &&
    address(row.paymentToken) &&
    address(row.implementation) &&
    address(row.tokenImplementation) &&
    typeof row.data === "string" &&
    row.data.length <= 8192 &&
    /^0x(?:[\da-f]{2})+$/i.test(row.data) &&
    row.data
      .toLowerCase()
      .startsWith(row.action === "approve" ? "0x095ea7b3" : expectedCreate) &&
    row.to.toLowerCase() ===
      (row.action === "approve"
        ? row.paymentToken
        : row.factory
      ).toLowerCase() &&
    typeof row.paymentRequiredRaw === "string" &&
    /^\d{1,78}$/.test(row.paymentRequiredRaw) &&
    BigInt(row.paymentRequiredRaw) < BigInt(1) << BigInt(256) &&
    typeof row.submittedAt === "number" &&
    Number.isSafeInteger(row.submittedAt) &&
    row.submittedAt > 0
  );
}
function id(row: SavedTestnetLaunch) {
  return `${row.submission.context.chainId}:${row.submission.hash.toLowerCase()}`;
}
function snapshot(value: SavedTestnetLaunch): SavedTestnetLaunch {
  const row = value.submission,
    input = row.context;
  const context = Object.freeze({
    chain: input.chain,
    chainId: input.chainId,
    account: input.account,
    ...(input.providerId !== undefined ? { providerId: input.providerId } : {}),
    name: input.name,
    symbol: input.symbol,
    initialPurchaseAmount: input.initialPurchaseAmount,
    ...(input.initialPurchaseUnit !== undefined
      ? { initialPurchaseUnit: input.initialPurchaseUnit }
      : {}),
    teamAllocation: input.teamAllocation,
    ...(input.draftKey !== undefined ? { draftKey: input.draftKey } : {}),
  });
  const submission = Object.freeze({
    mode: "testnet" as const,
    route: "launch" as const,
    action: row.action,
    hash: row.hash,
    context,
    to: row.to,
    data: row.data,
    factory: row.factory,
    paymentToken: row.paymentToken,
    paymentRequiredRaw: row.paymentRequiredRaw,
    implementation: row.implementation,
    tokenImplementation: row.tokenImplementation,
    submittedAt: row.submittedAt,
  });
  let logoUrl: string | undefined;
  if (typeof value.logoUrl === "string" && value.logoUrl.length <= 255) {
    try {
      const url = new URL(value.logoUrl);
      if (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        url.href.length <= 255
      )
        logoUrl = url.href;
    } catch {
      /* A damaged optional image must not lose the transaction hash. */
    }
  }
  return Object.freeze({
    submission,
    ...(logoUrl ? { logoUrl } : {}),
    ...(typeof value.metadataAttempted === "boolean"
      ? { metadataAttempted: value.metadataAttempted }
      : {}),
    ...(row.action === "create" && address(value.tokenAddress)
      ? {
          tokenAddress: value.tokenAddress.toLowerCase(),
          ...(typeof value.metadataQueued === "boolean"
            ? { metadataQueued: value.metadataQueued }
            : {}),
          ...(value.metadataSaved === true ? { metadataSaved: true } : {}),
        }
      : {}),
  });
}
function merge(...sources: readonly (readonly SavedTestnetLaunch[])[]) {
  const rows = new Map<string, SavedTestnetLaunch>();
  for (const source of sources)
    for (const row of source) {
      const key = id(row),
        prior = rows.get(key);
      rows.delete(key);
      rows.set(
        key,
        snapshot({
          ...row,
          logoUrl: row.logoUrl ?? prior?.logoUrl,
          tokenAddress: row.tokenAddress ?? prior?.tokenAddress,
          metadataQueued: row.metadataQueued ?? prior?.metadataQueued,
          metadataSaved: row.metadataSaved || prior?.metadataSaved,
        }),
      );
    }
  // Retention follows journal updates, not untrusted storage timestamps.
  return [...rows.values()].slice(-limit);
}
function browserStorage(): StorageLike | undefined {
  if (typeof window === "undefined") return;
  return window.localStorage;
}
/** Recovery hints carry public identifiers and immutable launch context only. */
export function createTestnetLaunchJournal(
  storageGetter: () => StorageLike | undefined = browserStorage,
) {
  let memory: SavedTestnetLaunch[] = [];
  // Once a mutation cannot persist, stale storage must not resurrect a deleted row.
  // All known records remain in bounded session memory until a later write succeeds.
  let diverged = false;
  const storage = () => {
    try {
      return storageGetter();
    } catch {
      return undefined;
    }
  };
  const read = (store: StorageLike | undefined) => {
    if (!store || diverged) return [];
    try {
      const raw = store.getItem(TESTNET_LAUNCH_JOURNAL_KEY) ?? "[]";
      if (raw.length > maxStorageLength) return [];
      const value: unknown = JSON.parse(raw);
      return Array.isArray(value) ? value.slice(-limit).filter(valid) : [];
    } catch {
      return [];
    }
  };
  const persist = (store: StorageLike | undefined) => {
    try {
      if (!store) throw Error("Storage unavailable");
      store.setItem(TESTNET_LAUNCH_JOURNAL_KEY, JSON.stringify(memory));
      diverged = false;
      return { persistent: true };
    } catch {
      diverged = true;
      return { persistent: false };
    }
  };
  return Object.freeze({
    retain(value: SavedTestnetLaunch): { persistent: boolean } {
      if (!valid(value)) return { persistent: false };
      // Save the returned hash before touching a storage getter that can throw.
      memory = merge(memory, [value]);
      const store = storage();
      memory = merge(read(store), memory);
      return persist(store);
    },
    restore(intentKey: string): SavedTestnetLaunch | undefined {
      if (!intentKey) return;
      memory = merge(read(storage()), memory);
      return memory.findLast(
        (row) =>
          !row.metadataSaved &&
          testnetLaunchIntentKey(row.submission.context) === intentKey,
      );
    },
    restoreByToken(
      chain: TokenChain,
      tokenAddress: string,
    ): SavedTestnetLaunch | undefined {
      if (!address(tokenAddress)) return;
      memory = merge(read(storage()), memory);
      return memory.findLast(
        (row) =>
          row.submission.context.chain === chain &&
          row.tokenAddress === tokenAddress.toLowerCase(),
      );
    },
    listLookupHints(chain: TokenChain) {
      let factory: string;
      try {
        factory = requireTestnetCreationProfile(chain).factory.toLowerCase();
      } catch {
        return [];
      }
      memory = merge(read(storage()), memory);
      const seen = new Set<string>();
      return [...memory]
        .reverse()
        .flatMap(({ submission, tokenAddress }) => {
          if (
            !tokenAddress ||
            submission.action !== "create" ||
            submission.context.chain !== chain ||
            submission.factory.toLowerCase() !== factory ||
            seen.has(tokenAddress)
          )
            return [];
          seen.add(tokenAddress);
          return [
            {
              tokenAddress,
              hash: submission.hash.toLowerCase(),
              owner: submission.context.account.toLowerCase(),
              factory,
            },
          ];
        })
        .slice(0, 4);
    },
    withImage(token: Token): Token {
      const scope = token.testnet;
      if (
        token.image ||
        !scope?.factory ||
        !scope.launchHash ||
        !token.contractAddress ||
        !token.chain
      )
        return token;
      memory = merge(read(storage()), memory);
      const saved = memory.findLast(({ submission, tokenAddress }) => {
        const { context } = submission;
        return (
          submission.action === "create" &&
          context.chain === token.chain &&
          context.chainId === scope.chainId &&
          submission.hash.toLowerCase() === scope.launchHash?.toLowerCase() &&
          submission.factory.toLowerCase() === scope.factory?.toLowerCase() &&
          submission.paymentToken.toLowerCase() ===
            scope.paymentToken.toLowerCase() &&
          context.account.toLowerCase() === token.owner.toLowerCase() &&
          context.name === token.name &&
          context.symbol === token.symbol &&
          (!tokenAddress ||
            tokenAddress === token.contractAddress?.toLowerCase())
        );
      });
      // A verified receipt can restore this browser's artwork before indexing.
      const image = parseSavedTestnetTokenImageUrl(saved?.logoUrl);
      return image ? { ...token, image } : token;
    },
    discard(hash: string): { persistent: boolean } {
      if (!transactionHash(hash)) return { persistent: false };
      const store = storage();
      memory = merge(read(store), memory).filter(
        (row) => row.submission.hash.toLowerCase() !== hash.toLowerCase(),
      );
      return persist(store);
    },
  });
}
const journal = createTestnetLaunchJournal();
export const retainTestnetLaunch = journal.retain;
export const restoreTestnetLaunch = journal.restore;
export const restoreTestnetLaunchByToken = journal.restoreByToken;
export const listTestnetLaunchLookupHints = journal.listLookupHints;
export const withTestnetLaunchImage = journal.withImage;
export const discardTestnetLaunch = journal.discard;
