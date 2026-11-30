import type { ProfileIdentity } from "../profile-identity.ts";
import { validAccount } from "../wallet/provider.ts";
import { parseSavedTestnetTokenImageUrl } from "./launch-image.ts";

const path = "/api/launchpad/testnet/profile";

export type TestnetProfileRecord = Readonly<{
  profile: ProfileIdentity;
  canSave: boolean;
}>;

export class TestnetProfileError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("The Testnet profile request failed.");
    this.status = status;
  }
}

async function requestProfile(
  url: string,
  options: RequestInit & { signal: AbortSignal },
  fetcher: typeof fetch,
): Promise<TestnetProfileRecord> {
  const response = await fetcher(url, {
    ...options,
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(15_000)]),
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
  if (!response.ok) throw new TestnetProfileError(response.status);
  const value = (await response.json()) as {
    profile?: unknown;
    canSave?: unknown;
  } | null;
  const profile = value?.profile;
  if (!profile || typeof profile !== "object" || Array.isArray(profile))
    throw new TestnetProfileError(502);
  const fields = profile as Record<string, unknown>;
  return {
    profile: {
      displayName:
        typeof fields.displayName === "string" ? fields.displayName : undefined,
      avatar: parseSavedTestnetTokenImageUrl(fields.avatar),
      bio: typeof fields.bio === "string" ? fields.bio : undefined,
    },
    canSave: value?.canSave === true,
  };
}

export function readTestnetProfile(
  address: string,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  if (!validAccount(address)) throw new TestnetProfileError(400);
  const query = new URLSearchParams({ address: address.toLowerCase() });
  return requestProfile(`${path}?${query}`, { signal }, fetcher);
}

export type TestnetProfileChanges = Readonly<{
  displayName?: string;
  avatar?: string | null;
}>;

export async function updateTestnetProfile(
  address: string,
  token: string,
  changes: TestnetProfileChanges,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  if (!validAccount(address)) throw new TestnetProfileError(400);
  const result = await requestProfile(
    path,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        account: address.toLowerCase(),
        displayName: changes.displayName,
        avatar: changes.avatar,
      }),
      signal,
    },
    fetcher,
  );
  return result.profile;
}
