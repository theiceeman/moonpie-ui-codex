import {
  hasControlCharacters,
  PROFILE_DISPLAY_NAME_MAX_LENGTH,
  type ProfileIdentity,
} from "../profile-identity.ts";
import { validAccount } from "../wallet/provider.ts";
import { fetchTestnetBackend } from "./backend-fetch.ts";
import { requireTestnetApiOrigin } from "./config.ts";
import {
  parseSavedTestnetTokenImageUrl,
  parseUploadedTestnetProfilePhotoUrl,
} from "./launch-image.ts";
import {
  parseRewardBearer,
  parseRewardIdentity,
} from "./reward-account-api.ts";

export class TestnetProfileApiError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("The Testnet profile service could not complete this request.");
    this.status = status;
  }
}

const object = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

function accountAddress(value: unknown): string {
  if (!validAccount(value) || /^0x0{40}$/.test(value))
    throw new TestnetProfileApiError(400);
  return value.toLowerCase();
}

function cleanText(value: unknown, max: number) {
  if (typeof value !== "string" || hasControlCharacters(value, false)) return;
  const clean = value.trim();
  return clean.length <= max ? clean : undefined;
}

function readProfile(row: unknown, account: string): ProfileIdentity {
  const fields = object(row);
  const wallet = fields?.wallet_address ?? fields?.walletAddress;
  if (!fields || !validAccount(wallet) || wallet.toLowerCase() !== account)
    throw new TestnetProfileApiError(502);
  return {
    displayName: cleanText(fields.username, 40) || undefined,
    bio: cleanText(fields.bio, 255) || undefined,
    avatar: parseSavedTestnetTokenImageUrl(
      fields.profile_image ?? fields.profileImage,
    ),
  };
}

export function testnetProfileSaveEnabled() {
  return process.env.MOONPIE_TESTNET_PROFILE_SAVE_ENABLED === "true";
}

async function service(
  path: string,
  init: RequestInit,
  fetcher: typeof fetch,
  missingStatus = 503,
) {
  const response = await fetchTestnetBackend(
    fetcher,
    `${requireTestnetApiOrigin()}/api/${path}`,
    {
      ...init,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    },
  );
  if (!response.ok) {
    const status = response.status;
    if (status === 401 || status === 403 || status === 409 || status === 422)
      throw new TestnetProfileApiError(status === 403 ? 401 : status);
    throw new TestnetProfileApiError(
      status === 404 || status === 405 ? missingStatus : 503,
    );
  }
  const payload = object(await response.json());
  if (payload?.error !== false) throw new TestnetProfileApiError(502);
  return payload;
}

function profileSignal(signal: AbortSignal) {
  return AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
}

export async function readPublicTestnetProfile(
  address: unknown,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  const account = accountAddress(address);
  const { result } = await service(
    `user/auth/${account}`,
    { signal: profileSignal(signal) },
    fetcher,
  );
  if (!Array.isArray(result) || result.length > 1)
    throw new TestnetProfileApiError(502);
  return {
    profile: result.length ? readProfile(result[0], account) : {},
    canSave: testnetProfileSaveEnabled(),
  };
}

export async function saveOwnTestnetProfile(
  value: unknown,
  authorization: string | null,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  if (!testnetProfileSaveEnabled()) throw new TestnetProfileApiError(501);
  const body = object(value);
  if (
    !body ||
    Object.keys(body).some(
      (key) => !["account", "displayName", "avatar"].includes(key),
    )
  )
    throw new TestnetProfileApiError(400);
  const account = accountAddress(body.account);
  const changes: { username?: string | null; profileImage?: string | null } =
    {};
  if ("displayName" in body) {
    const username = cleanText(
      body.displayName,
      PROFILE_DISPLAY_NAME_MAX_LENGTH,
    );
    if (username === undefined) throw new TestnetProfileApiError(400);
    changes.username = username || null;
  }
  if ("avatar" in body) {
    if (body.avatar === null) {
      changes.profileImage = null;
    } else {
      const url = parseUploadedTestnetProfilePhotoUrl(body.avatar);
      if (!url) throw new TestnetProfileApiError(400);
      changes.profileImage = url;
    }
  }
  if (!Object.keys(changes).length) throw new TestnetProfileApiError(400);

  const headers = {
    Authorization: parseRewardBearer(authorization),
    "Content-Type": "application/json",
  };
  const budget = profileSignal(signal);
  parseRewardIdentity(
    await service("user/me", { headers, signal: budget }, fetcher),
    account,
  );
  const { result } = await service(
    "user/me",
    { method: "PATCH", headers, signal: budget, body: JSON.stringify(changes) },
    fetcher,
    501,
  );
  return { profile: readProfile(result, account), canSave: true };
}
