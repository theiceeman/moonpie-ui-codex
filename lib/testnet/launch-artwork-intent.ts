import type { TokenChain } from "../../constants/types.ts";
import { parseSavedTestnetTokenImageUrl } from "./launch-image.ts";
import { isTestnetLaunchCalldataSuffix } from "./launchpad-create.ts";
import { RewardSessionError } from "./reward-session.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash = /^0x[a-f0-9]{64}$/;
const address = /^0x[a-f0-9]{40}$/;
const storageKey = "moonpie:launchpad:testnet:artwork-intent:v1";

export type ArtworkIntentHint = {
  id: string;
  logoUrl?: string;
  walletAsked?: boolean;
  hash?: string;
};
const memory = new Map<string, ArtworkIntentHint>();
const storageFailures = new Set<string>();

function readStoredHints(): Map<string, ArtworkIntentHint> {
  const raw = localStorage.getItem(storageKey);
  if (!raw || raw.length >= 1_000_000) return new Map();
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value)) return new Map(value.slice(-20));
  } catch {}
  return new Map();
}

/** The browser keeps the recovery ID. The server owns artwork and attachment state. */
export function readArtworkIntentHint(
  key: string,
): ArtworkIntentHint | undefined {
  try {
    const hint = storageFailures.has(key)
      ? memory.get(key)
      : readStoredHints().get(key);
    if (hint && typeof hint.id === "string" && uuid.test(hint.id))
      return {
        id: hint.id,
        walletAsked: hint.walletAsked === true,
        logoUrl: parseSavedTestnetTokenImageUrl(hint.logoUrl),
        hash:
          typeof hint.hash === "string" && hash.test(hint.hash)
            ? hint.hash
            : undefined,
      };
  } catch {}
  return memory.get(key);
}

export function retainArtworkIntentHint(key: string, hint: ArtworkIntentHint) {
  memory.delete(key);
  memory.set(key, hint);
  if (memory.size > 20) {
    const oldest = memory.keys().next().value;
    if (oldest) {
      memory.delete(oldest);
      storageFailures.delete(oldest);
    }
  }
  try {
    const hints = readStoredHints();
    hints.delete(key);
    hints.set(key, hint);
    localStorage.setItem(storageKey, JSON.stringify([...hints].slice(-20)));
    storageFailures.delete(key);
  } catch {
    storageFailures.add(key);
  }
  return hint;
}

export function clearArtworkIntentHint(key: string) {
  memory.delete(key);
  try {
    const hints = readStoredHints();
    hints.delete(key);
    localStorage.setItem(storageKey, JSON.stringify([...hints]));
    storageFailures.delete(key);
  } catch {
    if (storageFailures.size >= 20) {
      const oldest = storageFailures.values().next().value;
      if (oldest) storageFailures.delete(oldest);
    }
    storageFailures.add(key);
  }
}

export type ArtworkIntentStatus =
  | { intentId: string; status: "prepared"; calldataSuffix: string }
  | { intentId: string; status: "submitted"; transactionHash: string }
  | {
      intentId: string;
      status: "expired" | "rejected";
      transactionHash?: string;
    }
  | {
      intentId: string;
      status: "applied";
      transactionHash: string;
      tokenAddress: string;
    };

type Prepare = {
  method: "POST";
  body: {
    requestId: string;
    factory: string;
    paymentToken: string;
    name: string;
    symbol: string;
    data: string;
    logoUrl: string;
    description?: string;
    socialLinks?: Record<string, string>;
  };
};
type Status = { method: "GET"; id: string };
type Attach = { method: "PUT"; id: string; body: { transactionHash: string } };

export async function requestArtworkIntent(
  chain: TokenChain,
  token: string,
  request: Prepare | Status | Attach,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<ArtworkIntentStatus> {
  const query = new URLSearchParams({
    chain: chain === "bnb" ? "BSC" : "ASSETCHAIN",
  });
  if (request.method !== "POST") query.set("id", request.id);
  const expectedId =
    request.method === "POST" ? request.body.requestId : request.id;
  const unavailable =
    "The saved launch artwork could not be verified. Try checking again.";
  let response: Response;
  try {
    response = await fetcher(`/api/launchpad/testnet/launch/intent?${query}`, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(request.method === "GET"
          ? {}
          : { "Content-Type": "application/json" }),
      },
      body: request.method === "GET" ? undefined : JSON.stringify(request.body),
      keepalive: request.method === "PUT",
      signal: AbortSignal.any([
        AbortSignal.timeout(12_000),
        ...(signal ? [signal] : []),
      ]),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
  } catch {
    signal?.throwIfAborted();
    throw Error(unavailable);
  }
  if (response.status === 401) throw new RewardSessionError("expired");
  if (!response.ok) throw Error(unavailable);
  const row = await response.json().catch(() => {
    throw Error(unavailable);
  });
  if (row?.intentId !== expectedId)
    throw Error("The saved artwork does not match this launch.");
  if (
    request.method !== "PUT" &&
    row.status === "prepared" &&
    isTestnetLaunchCalldataSuffix(row.calldataSuffix)
  )
    return {
      intentId: expectedId,
      status: "prepared",
      calldataSuffix: row.calldataSuffix,
    };
  if (
    (row.status === "expired" || row.status === "rejected") &&
    row.transactionHash === undefined
  )
    return { intentId: expectedId, status: row.status };
  if (
    typeof row.transactionHash === "string" &&
    hash.test(row.transactionHash)
  ) {
    if (
      request.method === "PUT" &&
      row.transactionHash !== request.body.transactionHash
    )
      throw Error("The saved artwork belongs to a different transaction.");
    if (
      row.status === "submitted" ||
      row.status === "rejected" ||
      row.status === "expired"
    )
      return {
        intentId: expectedId,
        status: row.status,
        transactionHash: row.transactionHash,
      };
    if (
      row.status === "applied" &&
      typeof row.tokenAddress === "string" &&
      address.test(row.tokenAddress)
    )
      return {
        intentId: expectedId,
        status: "applied",
        transactionHash: row.transactionHash,
        tokenAddress: row.tokenAddress,
      };
  }
  throw Error(unavailable);
}
