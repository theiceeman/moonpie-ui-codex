import {
  DEMO_WALLET_ACCOUNTS,
  type DemoWallet,
  isDemoWallet,
} from "./demo-wallet-identities.ts";

export const DEMO_SESSION_STORAGE_KEY = "moonpie:launchpad-demo-session:v1";
export const DEMO_SESSION_CHANGED_EVENT =
  "moonpie:launchpad-demo-session-change";
/** Illustrative browser-local demo policy; the live service owns its own policy. */
export const DEMO_SESSION_TTL = 7 * 24 * 60 * 60 * 1000;
export type DemoSessionWallet = DemoWallet;
export type DemoSessionNetwork = "assetchain" | "bnb" | "unsupported";
export type DemoVerification = Readonly<{
  source: "demo";
  wallet: DemoSessionWallet;
  account: string;
  issuedAt: number;
  expiresAt: number;
}>;
export type DemoSavedConnection = Readonly<{
  wallet: DemoSessionWallet;
  network: DemoSessionNetwork;
}>;

export function isDemoSessionWallet(
  value: unknown,
): value is DemoSessionWallet {
  return isDemoWallet(value);
}

export function isDemoSessionNetwork(
  value: unknown,
): value is DemoSessionNetwork {
  return value === "assetchain" || value === "bnb" || value === "unsupported";
}

export function validDemoVerification(
  value: unknown,
  wallet: DemoSessionWallet,
  now: number,
): value is DemoVerification {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<DemoVerification>;
  return (
    Number.isSafeInteger(now) &&
    record.source === "demo" &&
    record.wallet === wallet &&
    record.account === DEMO_WALLET_ACCOUNTS[wallet] &&
    typeof record.issuedAt === "number" &&
    Number.isSafeInteger(record.issuedAt) &&
    record.issuedAt >= 0 &&
    record.issuedAt <= now &&
    record.expiresAt === record.issuedAt + DEMO_SESSION_TTL &&
    record.expiresAt > now
  );
}

export function createDemoVerification(
  wallet: DemoSessionWallet,
  now: number,
): DemoVerification {
  if (
    !isDemoSessionWallet(wallet) ||
    !Number.isSafeInteger(now) ||
    now < 0 ||
    !Number.isSafeInteger(now + DEMO_SESSION_TTL)
  )
    throw new Error("Invalid sample verification context.");
  return Object.freeze({
    source: "demo",
    wallet,
    account: DEMO_WALLET_ACCOUNTS[wallet],
    issuedAt: now,
    expiresAt: now + DEMO_SESSION_TTL,
  });
}

/** Local sample state is never a signed session or an actual-wallet permission. */
export function demoSessionAuthenticated({
  source,
  account,
  connection,
  verification,
  now,
  expectedAccount,
  expectedNetwork,
}: {
  source: "demo" | "wallet" | "public";
  account?: string;
  connection?: DemoSavedConnection;
  verification?: DemoVerification;
  now: number /** Optional transaction/review binding; verification itself remains reusable. */;
  expectedAccount?: string;
  expectedNetwork?: string;
}): boolean {
  return (
    source === "demo" &&
    (expectedAccount === undefined ||
      Boolean(
        connection &&
          typeof expectedAccount === "string" &&
          expectedAccount.toLowerCase() ===
            DEMO_WALLET_ACCOUNTS[connection.wallet],
      )) &&
    (expectedNetwork === undefined ||
      connection?.network === expectedNetwork) &&
    Boolean(
      connection && account === DEMO_WALLET_ACCOUNTS[connection.wallet],
    ) &&
    Boolean(
      connection && validDemoVerification(verification, connection.wallet, now),
    )
  );
}
