"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useWallet } from "@/features/wallet/wallet-provider";
import { TESTNET_CHAIN_IDS } from "@/lib/testnet/config";
import {
  inspectTestnetRewardClaim,
  parseTestnetRewardClaimSubmission,
  readTestnetRewardClaim,
  submitTestnetRewardClaim,
  TestnetRewardClaimError,
  type TestnetRewardClaimReceipt,
  type TestnetRewardClaimReview,
  type TestnetRewardClaimSubmission,
} from "@/lib/testnet/reward-claim";

const pending = new Map<string, TestnetRewardClaimSubmission>();
const key = (account: string) => `moonpie:testnet:reward-claim:${account}`;
function readPending(account: string) {
  if (pending.has(account)) return pending.get(account);
  try {
    const text = localStorage.getItem(key(account));
    const record =
      text && text.length <= 256
        ? parseTestnetRewardClaimSubmission(JSON.parse(text))
        : undefined;
    if (record?.account === account) return record;
  } catch {
    // A browser without storage can still recover within this session.
  }
}
function remember(record: TestnetRewardClaimSubmission) {
  pending.set(record.account, record);
  try {
    localStorage.setItem(key(record.account), JSON.stringify(record));
  } catch {}
}
function forget(record: TestnetRewardClaimSubmission) {
  if (readPending(record.account)?.hash !== record.hash) return;
  pending.delete(record.account);
  try {
    localStorage.removeItem(key(record.account));
  } catch {}
}

export function useTestnetRewardClaim(onSettled: () => void) {
  const mode = useExecutionMode();
  const { address, chainId, provider } = useWallet();
  const scope = useMemo(
    () =>
      mode === "testnet" &&
      provider &&
      address &&
      chainId === TESTNET_CHAIN_IDS.assetchain
        ? { account: address.toLowerCase(), provider }
        : undefined,
    [mode, provider, address, chainId],
  );
  const latest = useRef(scope);
  latest.current = scope;
  useEffect(() => {
    latest.current = scope;
    return () => {
      if (latest.current === scope) latest.current = undefined;
    };
  }, [scope]);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);
  const [view, setView] = useState<{
    scope: typeof scope;
    status: "loading" | "ready" | "error";
    review?: TestnetRewardClaimReview;
  }>();
  const [operation, setOperation] = useState<{
    scope: typeof scope;
    record?: TestnetRewardClaimSubmission;
    status: TestnetRewardClaimReceipt["status"] | "wallet" | "error" | "idle";
    receipt?: TestnetRewardClaimReceipt;
    error?: string;
  }>();
  useEffect(() => {
    if (!scope) return;
    const record = readPending(scope.account);
    setOperation({ scope, record, status: record ? "pending" : "idle" });
  }, [scope]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Refresh cancels and re-observes the same scope.
  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    setView({ scope, status: "loading" });
    readTestnetRewardClaim(scope.account, { signal: controller.signal }).then(
      (review) => {
        if (!controller.signal.aborted)
          setView({ scope, status: "ready", review });
      },
      () => {
        if (!controller.signal.aborted) setView({ scope, status: "error" });
      },
    );
    return () => controller.abort();
  }, [scope, revision]);

  const current = operation?.scope === scope ? operation : undefined;
  const watched =
    current?.status === "pending" || current?.status === "unknown"
      ? current.record
      : undefined;
  useEffect(() => {
    if (!scope || !watched) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function check(record: TestnetRewardClaimSubmission) {
      const receipt = await inspectTestnetRewardClaim(record, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setOperation({ scope, status: receipt.status, record, receipt });
      if (receipt.status === "pending" || receipt.status === "unknown") {
        timer = setTimeout(() => void check(record), 4_000);
      } else {
        forget(record);
        setRevision((value) => value + 1);
        settled.current();
      }
    }
    void check(watched);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [scope, watched]);

  const status =
    mode !== "testnet"
      ? "unavailable"
      : !address
        ? "disconnected"
        : !scope
          ? "wrong-chain"
          : view?.scope === scope
            ? view.status
            : "loading";
  const review = view?.scope === scope ? view?.review : undefined;
  return {
    mode,
    scope,
    status,
    review,
    operation: current,
    watching: Boolean(watched),
    canReview:
      status === "ready" &&
      !!current &&
      current.status !== "wallet" &&
      !watched &&
      Boolean(review?.amounts.some(({ raw }) => raw > BigInt(0))),
    refresh,
    clearResult: () => {
      if (current && current.status !== "wallet" && !watched)
        setOperation({ scope, status: "idle" });
    },
    submit: async (review: TestnetRewardClaimReview) => {
      if (
        !scope ||
        current?.status === "wallet" ||
        latest.current !== scope ||
        review.account !== scope.account ||
        readPending(scope.account)
      )
        return;
      setOperation({ scope, status: "wallet" });
      try {
        const record = await submitTestnetRewardClaim(review, {
          provider: scope.provider,
          mode: () => (latest.current === scope ? "testnet" : "demo"),
          isCurrent: () => latest.current === scope,
        });
        remember(record);
        if (latest.current === scope)
          setOperation({ scope, record, status: "pending" });
      } catch (error) {
        if (latest.current !== scope) return;
        setOperation({
          scope,
          status: "error",
          error:
            error instanceof TestnetRewardClaimError
              ? error.message
              : "Your claim couldn’t be submitted. Try again.",
        });
        if (
          error instanceof TestnetRewardClaimError &&
          error.code === "changed"
        )
          refresh();
      }
    },
  };
}

export type TestnetRewardClaim = ReturnType<typeof useTestnetRewardClaim>;
