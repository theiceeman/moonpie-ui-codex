import type {
  RewardClaimHistory,
  RewardReferralRow,
} from "../creator-reward.ts";
import type { EthereumProvider } from "../wallet/provider.ts";
import { validateAssetsWallet } from "./wallet-assets.ts";

export type RewardResourceState = "ready" | "error";
export type WalletRewardAccount = Readonly<{
  source: "wallet";
  account: string;
  revision: number;
  referralCode?: string;
  totalReferrals?: number;
  totalValidReferrals?: number;
  referralsTradingVolume?: string;
  allTime: Readonly<{
    totalRevenue?: string;
    tradingRevenue?: string;
    referralRevenue?: string;
  }>;
  current: Readonly<{ tradingRevenue?: string; referralRevenue?: string }>;
  totalRevenueClaimed?: string;
  currentClaimableRevenue?: string;
  referrals: readonly RewardReferralRow[];
  claimHistory: readonly RewardClaimHistory[];
}>;
export type TestnetRewardAccountSnapshot = Readonly<{
  environment: "testnet";
  scope: "programme";
  denomination: "unknown";
  observedAt: string;
  account: WalletRewardAccount;
  statusState: RewardResourceState;
  revenueState: RewardResourceState;
  referralsState: RewardResourceState;
  claimsState: RewardResourceState;
  referralsComplete: boolean;
}>;
export type RewardWalletScope = Readonly<{
  mode: "testnet";
  account: string;
  chainId: 42421 | 97;
  provider: EthereumProvider;
}>;
export type RewardWalletSession = Readonly<{
  scope: RewardWalletScope;
  token: string;
  expiresAt: number;
}>;
export type RewardVerificationStep = "confirming" | "verifying";
export class RewardSessionError extends Error {
  readonly code: "changed" | "rejected" | "expired" | "service" | "invalid";
  constructor(code: RewardSessionError["code"]) {
    super(
      code === "changed"
        ? "The selected wallet changed. Verify your current wallet again."
        : code === "rejected"
          ? "The wallet verification request was declined."
          : code === "expired"
            ? "Your wallet session expired. Verify your wallet again."
            : "Wallet verification could not be completed. Try again.",
    );
    this.name = "RewardSessionError";
    this.code = code;
  }
}
export function sameRewardWalletScope(
  left: RewardWalletScope | undefined,
  right: RewardWalletScope | undefined,
) {
  return (
    !!left &&
    !!right &&
    left.mode === right.mode &&
    left.chainId === right.chainId &&
    left.provider === right.provider &&
    left.account.toLowerCase() === right.account.toLowerCase()
  );
}
export function rewardSessionCurrent(
  session: RewardWalletSession | undefined,
  scope: RewardWalletScope | undefined,
  now = Date.now(),
) {
  return (
    !!session &&
    sameRewardWalletScope(session.scope, scope) &&
    session.expiresAt > now
  );
}
export const rewardSignInMessage = (nonce: string) =>
  `Signing into MoonPie: ${nonce}`;
export function testnetReferralIntent(value: unknown) {
  return typeof value === "string" &&
    /^[a-z\d]{3,24}$/i.test(value) &&
    value.toUpperCase() !== "MOONPIEDEMO"
    ? value
    : undefined;
}
function messageHex(message: string) {
  return `0x${Array.from(new TextEncoder().encode(message), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
function current(
  scope: RewardWalletScope,
  getScope: () => RewardWalletScope | undefined,
  signal: AbortSignal,
) {
  if (signal.aborted || !sameRewardWalletScope(scope, getScope()))
    throw new RewardSessionError("changed");
}
async function validate(
  scope: RewardWalletScope,
  getScope: () => RewardWalletScope | undefined,
  signal: AbortSignal,
) {
  current(scope, getScope, signal);
  try {
    await validateAssetsWallet(
      scope.provider,
      scope.account,
      scope.chainId,
      signal,
    );
  } catch {
    throw new RewardSessionError("changed");
  }
  current(scope, getScope, signal);
}
export async function rewardClientRequest(
  path: "session" | "account" | "referral-code",
  options: RequestInit,
  fetcher: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const response = await fetcher(`/api/launchpad/testnet/rewards/${path}`, {
    ...options,
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(15_000)])
      : AbortSignal.timeout(15_000),
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
  if (!response.ok)
    throw new RewardSessionError(
      response.status === 401 ? "expired" : "service",
    );
  const value: unknown = await response.json();
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new RewardSessionError("invalid");
  return value as Record<string, unknown>;
}
/** Shared by real account actions such as MoonTalk; it never signs or changes wallets. */
export async function runRewardWalletAction<T>(
  session: RewardWalletSession,
  getScope: () => RewardWalletScope | undefined,
  signal: AbortSignal,
  action: (session: RewardWalletSession, signal: AbortSignal) => Promise<T>,
) {
  if (!rewardSessionCurrent(session, getScope()))
    throw new RewardSessionError("expired");
  await validate(session.scope, getScope, signal);
  const value = await action(session, signal);
  await validate(session.scope, getScope, signal);
  if (!rewardSessionCurrent(session, getScope()))
    throw new RewardSessionError("expired");
  return value;
}
/** Called only by the existing Verify wallet action. No signature is requested by a read or render. */
export async function verifyRewardWallet(
  scope: RewardWalletScope,
  getScope: () => RewardWalletScope | undefined,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
  referredByCode?: string,
  onStep?: (step: RewardVerificationStep) => void,
): Promise<RewardWalletSession> {
  await validate(scope, getScope, signal);
  const nonceResponse = await rewardClientRequest(
    "session",
    {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "nonce",
        account: scope.account,
        chainId: scope.chainId,
      }),
    },
    fetcher,
  );
  const nonce = nonceResponse.nonce;
  if (typeof nonce !== "string" || !/^[\da-z-]{8,128}$/i.test(nonce))
    throw new RewardSessionError("invalid");
  await validate(scope, getScope, signal);
  let signature: unknown;
  try {
    onStep?.("confirming");
    signature = await scope.provider.request({
      method: "personal_sign",
      params: [messageHex(rewardSignInMessage(nonce)), scope.account],
    });
  } catch (error) {
    current(scope, getScope, signal);
    throw new RewardSessionError(
      (error as { code?: number })?.code === 4001 ? "rejected" : "service",
    );
  }
  await validate(scope, getScope, signal);
  if (typeof signature !== "string" || !/^0x[\da-f]{130}$/i.test(signature))
    throw new RewardSessionError("invalid");
  onStep?.("verifying");
  const verified = await rewardClientRequest(
    "session",
    {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "verify",
        account: scope.account,
        chainId: scope.chainId,
        signature,
        ...(testnetReferralIntent(referredByCode) ? { referredByCode } : {}),
      }),
    },
    fetcher,
  );
  await validate(scope, getScope, signal);
  if (
    typeof verified.token !== "string" ||
    !/^[\x21-\x7e]{1,4096}$/.test(verified.token) ||
    typeof verified.account !== "string" ||
    verified.account.toLowerCase() !== scope.account.toLowerCase() ||
    typeof verified.expiresAt !== "number" ||
    verified.expiresAt <= Date.now() ||
    verified.expiresAt > Date.now() + 3 * 86_400_000
  )
    throw new RewardSessionError("invalid");
  return { scope, token: verified.token, expiresAt: verified.expiresAt };
}
export async function readRewardWalletAccount(
  session: RewardWalletSession,
  getScope: () => RewardWalletScope | undefined,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<TestnetRewardAccountSnapshot> {
  if (!rewardSessionCurrent(session, getScope()))
    throw new RewardSessionError("expired");
  await validate(session.scope, getScope, signal);
  const value = await rewardClientRequest(
    "account",
    {
      method: "GET",
      signal,
      headers: {
        Authorization: `Bearer ${session.token}`,
        "X-MoonPie-Account": session.scope.account,
      },
    },
    fetcher,
  );
  await validate(session.scope, getScope, signal);
  const account = value.account as WalletRewardAccount | undefined;
  if (
    value.environment !== "testnet" ||
    value.scope !== "programme" ||
    value.denomination !== "unknown" ||
    account?.source !== "wallet" ||
    account.account?.toLowerCase() !== session.scope.account.toLowerCase() ||
    !Array.isArray(account.referrals) ||
    !Array.isArray(account.claimHistory) ||
    ![
      value.statusState,
      value.revenueState,
      value.referralsState,
      value.claimsState,
    ].every((state) => state === "ready" || state === "error")
  )
    throw new RewardSessionError("invalid");
  return value as unknown as TestnetRewardAccountSnapshot;
}
export async function updateRewardReferralCode(
  session: RewardWalletSession,
  code: string,
  getScope: () => RewardWalletScope | undefined,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  if (!/^[a-z\d]{3,24}$/i.test(code)) throw new RewardSessionError("invalid");
  if (!rewardSessionCurrent(session, getScope()))
    throw new RewardSessionError("expired");
  await validate(session.scope, getScope, signal);
  const response = await rewardClientRequest(
    "referral-code",
    {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({
        account: session.scope.account,
        referralCode: code,
      }),
    },
    fetcher,
  );
  await validate(session.scope, getScope, signal);
  if (
    response.referralCode !== code ||
    typeof response.account !== "string" ||
    response.account.toLowerCase() !== session.scope.account.toLowerCase()
  )
    throw new RewardSessionError("invalid");
  return code;
}
