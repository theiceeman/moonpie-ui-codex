"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  consumeDemoTradeAllowance,
  demoTradeNeedsApproval,
  grantDemoTradeAllowance,
  revokeDemoTradeAllowances,
} from "@/lib/demo-trade-allowance";
import {
  DEMO_WALLET_ACCOUNTS,
  type DemoWallet,
} from "@/lib/demo-wallet-identities";
import {
  createDemoVerification,
  DEMO_SESSION_CHANGED_EVENT,
  DEMO_SESSION_STORAGE_KEY,
  type DemoSavedConnection,
  type DemoSessionNetwork,
  demoSessionAuthenticated,
  validDemoVerification,
} from "@/lib/launchpad-demo-session";
import { type DemoTradeQuote, demoTradeQuoteProblem } from "@/lib/trade-demo";
import {
  type DemoSessionSnapshot,
  EMPTY_DEMO_SESSION,
  parseDemoSessionSnapshot,
  serializeDemoSessionSnapshot,
} from "./demo-session-storage";

export type DemoAllowanceScenario = "automatic" | "approved";

/** Browser-local sample simulation only; actual wallets never use this authorization. */
export function useDemoWalletSession(actualAccount: string | undefined) {
  const [snapshot, setSnapshot] = useState(EMPTY_DEMO_SESSION);
  const current = useRef(snapshot);
  const actual = useRef(actualAccount);
  actual.current = actualAccount;
  const [allowanceScenario, setAllowanceScenario] =
    useState<DemoAllowanceScenario>("automatic");
  const scenario = useRef(allowanceScenario);
  scenario.current = allowanceScenario;

  const commit = useCallback((next: DemoSessionSnapshot) => {
    current.current = next;
    setSnapshot(next);
    try {
      window.localStorage.setItem(
        DEMO_SESSION_STORAGE_KEY,
        serializeDemoSessionSnapshot(next),
      );
    } catch {
      // Blocked storage retains a usable mounted demo, without a persistence claim.
    }
    window.dispatchEvent(new Event(DEMO_SESSION_CHANGED_EVENT));
  }, []);

  useEffect(() => {
    const restore = () => {
      let next = EMPTY_DEMO_SESSION;
      try {
        next = parseDemoSessionSnapshot(
          window.localStorage.getItem(DEMO_SESSION_STORAGE_KEY),
          Date.now(),
        );
      } catch {}
      current.current = next;
      setSnapshot(next);
    };
    const external = (event: StorageEvent) => {
      if (event.key === DEMO_SESSION_STORAGE_KEY || event.key === null)
        restore();
    };
    restore();
    window.addEventListener("storage", external);
    return () => window.removeEventListener("storage", external);
  }, []);

  useEffect(() => {
    const expire = () => {
      const value = current.current;
      const valid = value.verifications.filter((entry) =>
        validDemoVerification(entry, entry.wallet, Date.now()),
      );
      if (valid.length !== value.verifications.length)
        commit({ ...value, verifications: valid });
    };
    const nextExpiry = Math.min(
      ...snapshot.verifications.map((entry) => entry.expiresAt),
    );
    const timer = Number.isFinite(nextExpiry)
      ? window.setTimeout(expire, Math.max(0, nextExpiry - Date.now()))
      : undefined;
    window.addEventListener("focus", expire);
    document.addEventListener("visibilitychange", expire);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("focus", expire);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [snapshot.verifications, commit]);

  const isAuthenticated = useCallback(
    (expectedAccount?: string, expectedNetwork?: string) => {
      const value = current.current;
      const connection = value.connection;
      return demoSessionAuthenticated({
        source: actual.current ? "wallet" : connection ? "demo" : "public",
        account:
          actual.current ??
          (connection && DEMO_WALLET_ACCOUNTS[connection.wallet]),
        connection,
        verification: value.verifications.find(
          (entry) => entry.wallet === connection?.wallet,
        ),
        now: Date.now(),
        expectedAccount,
        expectedNetwork,
      });
    },
    [],
  );

  const connect = useCallback(
    (connection: DemoSavedConnection) => {
      if (actual.current) return;
      commit({ ...current.current, connection });
    },
    [commit],
  );
  const disconnect = useCallback(() => {
    const value = current.current;
    commit({
      ...value,
      connection: undefined,
      verifications: value.verifications.filter(
        (entry) => entry.wallet !== value.connection?.wallet,
      ),
    });
  }, [commit]);
  const setAuthenticated = useCallback(
    (verified: boolean) => {
      const value = current.current;
      const connection = value.connection;
      if (actual.current || !connection) return;
      const remaining = value.verifications.filter(
        (entry) => entry.wallet !== connection.wallet,
      );
      const existing = value.verifications.find(
        (entry) => entry.wallet === connection.wallet,
      );
      // Reusing an active session never slides its original expiration forward.
      const verification = verified
        ? existing &&
          validDemoVerification(existing, connection.wallet, Date.now())
          ? existing
          : createDemoVerification(connection.wallet, Date.now())
        : undefined;
      commit({
        ...value,
        verifications: verification ? [...remaining, verification] : remaining,
      });
    },
    [commit],
  );

  const allowanceContext = useCallback(
    (quote: DemoTradeQuote) => {
      const connection = current.current.connection;
      if (
        !connection ||
        !isAuthenticated() ||
        connection.network !== quote.network ||
        quote.account.toLowerCase() !==
          DEMO_WALLET_ACCOUNTS[connection.wallet] ||
        demoTradeQuoteProblem(quote, quote, quote.createdAt)
      )
        return;
      return {
        source: "demo" as const,
        wallet: connection.wallet,
        request: quote,
      };
    },
    [isAuthenticated],
  );

  const prepareTradeAllowance = useCallback(
    (quote: DemoTradeQuote) => {
      const context = allowanceContext(quote);
      if (!context) return true;
      if (scenario.current === "approved") {
        const allowances = grantDemoTradeAllowance(
          current.current.allowances,
          context,
        );
        scenario.current = "automatic";
        setAllowanceScenario("automatic");
        if (allowances) commit({ ...current.current, allowances });
      }
      return demoTradeNeedsApproval(current.current.allowances, context);
    },
    [allowanceContext, commit],
  );
  const hasTradeAllowance = useCallback(
    (quote: DemoTradeQuote) => {
      const context = allowanceContext(quote);
      return Boolean(
        context && !demoTradeNeedsApproval(current.current.allowances, context),
      );
    },
    [allowanceContext],
  );
  const approveTradeAllowance = useCallback(
    (quote: DemoTradeQuote) => {
      const context = allowanceContext(quote);
      if (!context || demoTradeQuoteProblem(quote, quote, Date.now()))
        return false;
      const allowances = grantDemoTradeAllowance(
        current.current.allowances,
        context,
      );
      if (!allowances) return false;
      commit({ ...current.current, allowances });
      return true;
    },
    [allowanceContext, commit],
  );
  const settleWithAllowance = useCallback(
    (quote: DemoTradeQuote, settle: () => boolean) => {
      const context = allowanceContext(quote);
      if (!context) return false;
      const value = current.current;
      const allowances = consumeDemoTradeAllowance(value.allowances, context);
      if (!allowances || !settle()) return false;
      commit({ ...value, allowances });
      return true;
    },
    [allowanceContext, commit],
  );
  const revokeTradeAllowances = useCallback(() => {
    const value = current.current;
    if (actual.current || !value.connection) return;
    commit({
      ...value,
      allowances: revokeDemoTradeAllowances(
        value.allowances,
        value.connection.wallet,
      ),
    });
    scenario.current = "automatic";
    setAllowanceScenario("automatic");
  }, [commit]);
  const reset = useCallback(() => {
    commit(EMPTY_DEMO_SESSION);
    scenario.current = "automatic";
    setAllowanceScenario("automatic");
  }, [commit]);
  const selectWallet = useCallback(
    (wallet: DemoWallet) => {
      const connection = current.current.connection;
      if (connection)
        commit({ ...current.current, connection: { ...connection, wallet } });
    },
    [commit],
  );
  const setNetwork = useCallback(
    (network: DemoSessionNetwork) => {
      const connection = current.current.connection;
      if (connection)
        commit({ ...current.current, connection: { ...connection, network } });
    },
    [commit],
  );

  return {
    connection: snapshot.connection,
    authenticated:
      !actualAccount &&
      Boolean(
        snapshot.connection &&
          snapshot.verifications.some(
            (entry) => entry.wallet === snapshot.connection?.wallet,
          ),
      ),
    isAuthenticated,
    setAuthenticated,
    connect,
    disconnect,
    selectWallet,
    setNetwork,
    reset,
    allowanceScenario,
    setAllowanceScenario,
    prepareTradeAllowance,
    hasTradeAllowance,
    approveTradeAllowance,
    settleWithAllowance,
    revokeTradeAllowances,
  };
}
