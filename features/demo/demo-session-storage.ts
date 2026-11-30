import {
  type DemoTradeAllowance,
  parseDemoTradeAllowances,
} from "../../lib/demo-trade-allowance.ts";
import {
  type DemoSavedConnection,
  type DemoVerification,
  isDemoSessionNetwork,
  isDemoSessionWallet,
  validDemoVerification,
} from "../../lib/launchpad-demo-session.ts";

export type DemoSessionSnapshot = Readonly<{
  version: 1;
  source: "demo";
  connection?: DemoSavedConnection;
  verifications: readonly DemoVerification[];
  allowances: readonly DemoTradeAllowance[];
}>;
export const EMPTY_DEMO_SESSION: DemoSessionSnapshot = Object.freeze({
  version: 1,
  source: "demo",
  connection: undefined,
  verifications: Object.freeze([]),
  allowances: Object.freeze([]),
});

export function parseDemoSessionSnapshot(
  stored: string | null,
  now: number,
): DemoSessionSnapshot {
  if (!stored || stored.length > 150_000) return EMPTY_DEMO_SESSION;
  try {
    const record = JSON.parse(stored);
    if (
      !record ||
      typeof record !== "object" ||
      Array.isArray(record) ||
      record.version !== 1 ||
      record.source !== "demo"
    )
      return EMPTY_DEMO_SESSION;
    const saved = record.connection;
    const connection: DemoSavedConnection | undefined =
      saved &&
      typeof saved === "object" &&
      !Array.isArray(saved) &&
      isDemoSessionWallet(saved.wallet) &&
      isDemoSessionNetwork(saved.network)
        ? Object.freeze({ wallet: saved.wallet, network: saved.network })
        : undefined;
    const verifications: DemoVerification[] = [];
    if (
      Array.isArray(record.verifications) &&
      record.verifications.length <= 3
    ) {
      const seen = new Set<string>();
      for (const entry of record.verifications) {
        if (
          entry &&
          isDemoSessionWallet(entry.wallet) &&
          !seen.has(entry.wallet) &&
          validDemoVerification(entry, entry.wallet, now)
        ) {
          seen.add(entry.wallet);
          verifications.push(
            Object.freeze({
              source: "demo",
              wallet: entry.wallet,
              account: entry.account,
              issuedAt: entry.issuedAt,
              expiresAt: entry.expiresAt,
            }),
          );
        }
      }
    }
    return Object.freeze({
      version: 1,
      source: "demo",
      connection,
      verifications: Object.freeze(verifications),
      allowances: parseDemoTradeAllowances(record.allowances),
    });
  } catch {
    return EMPTY_DEMO_SESSION;
  }
}

export function serializeDemoSessionSnapshot(snapshot: DemoSessionSnapshot) {
  return JSON.stringify(snapshot);
}
