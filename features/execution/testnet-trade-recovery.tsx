"use client";

import { ArrowRightUp } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import { useWallet } from "@/features/wallet/wallet-provider";
import { TESTNET_MARKETS } from "@/lib/testnet/config";
import {
  type GraduatedTradeSubmission,
  inspectGraduatedTradeSubmission,
} from "@/lib/testnet/graduated-trade";
import {
  inspectLegacyTradeSubmission,
  type LegacyTradeSubmission,
} from "@/lib/testnet/legacy-trade";
import {
  isTestnetTradeSubmission,
  readTestnetTradeJournal,
} from "@/lib/testnet/trade-journal";
import styles from "../demo/launchpad-demo.module.css";
import { useExecutionMode } from "./launchpad-execution-boundary";

type Submission = LegacyTradeSubmission | GraduatedTradeSubmission;
function journalStorage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
const recordKey = (record: Submission) =>
  `${record.context.chainId}:${record.context.account.toLowerCase()}:${record.hash.toLowerCase()}:${record.action}`;
const statusMessage = {
  confirmed: "Receipt confirmed. Check the token's indexed state separately.",
  reverted: "The transaction reverted.",
  pending: "The transaction is pending confirmation.",
  unknown: "The transaction receipt could not be verified. Try again.",
} as const;

/** Read-only recovery for both Testnets; current wallet changes never redirect a submitted hash. */
export function TestnetTradeRecovery() {
  const { t: tr } = useLocale();
  const mode = useExecutionMode();
  const { address: account } = useWallet();
  const [journal, setJournal] = useState<{
    records: Submission[];
    unavailable: boolean;
  }>({ records: [], unavailable: false });
  const [checking, setChecking] = useState<string>();
  const [observations, setObservations] = useState<Record<string, string>>({});
  const activeRead = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    if (mode !== "testnet") return;
    const load = () => {
      const merged = readTestnetTradeJournal(journalStorage());
      const records = merged.records.filter(isTestnetTradeSubmission);
      setJournal({
        records,
        unavailable:
          merged.unavailable || records.length !== merged.records.length,
      });
    };
    load();
    window.addEventListener("storage", load);
    window.addEventListener("focus", load);
    window.addEventListener("moonpie:testnet-trade-recorded", load);
    return () => {
      window.removeEventListener("storage", load);
      window.removeEventListener("focus", load);
      window.removeEventListener("moonpie:testnet-trade-recorded", load);
    };
  }, [mode]);
  // A read belongs to this visible account, but its RPC context belongs to the original submission.
  // biome-ignore lint/correctness/useExhaustiveDependencies: Account changes cancel the previous visible recovery read.
  useEffect(() => {
    setChecking(undefined);
    return () => activeRead.current?.abort();
  }, [account, mode]);

  async function verify(submission: Submission) {
    activeRead.current?.abort();
    const controller = new AbortController();
    activeRead.current = controller;
    const key = recordKey(submission);
    setChecking(key);
    const options = { signal: controller.signal };
    const result =
      "route" in submission && submission.route === "graduated"
        ? await inspectGraduatedTradeSubmission(submission, options)
        : await inspectLegacyTradeSubmission(submission, options);
    if (controller.signal.aborted) return;
    setObservations((previous) => ({
      ...previous,
      [key]: statusMessage[result.status],
    }));
    setChecking(undefined);
  }

  if (mode !== "testnet") return null;
  const records = journal.records
    .filter(
      (record) =>
        !account ||
        record.context.account.toLowerCase() === account.toLowerCase(),
    )
    .sort((a, b) => b.submittedAt - a.submittedAt)
    .slice(0, 10);
  return (
    <details className={styles.details}>
      <summary>{tr("Transaction recovery")}</summary>
      <div className={styles.detailsBody}>
        {records.length === 0 && !journal.unavailable && (
          <p>{tr("No submitted transactions for this wallet.")}</p>
        )}
        {records.map((record) => {
          const key = recordKey(record);
          const config = TESTNET_MARKETS[record.context.chain];
          const explorer = config.explorer
            ? `${config.explorer.replace(/\/$/, "")}/tx/${record.hash}`
            : undefined;
          return (
            <div className={styles.detailsBody} key={key}>
              <span>
                {record.context.chain === "bnb" ? "BNB Chain" : "Asset Chain"}
                {" · "}
                {tr(
                  record.action === "approve"
                    ? "Approve"
                    : record.action === "buy"
                      ? "Buy"
                      : "Sell",
                )}
              </span>
              <a href={explorer} rel="noopener noreferrer" target="_blank">
                {record.hash.slice(0, 10)}…{record.hash.slice(-6)}{" "}
                <ArrowRightUp aria-hidden="true" size={14} />
              </a>
              <Button
                disabled={Boolean(checking)}
                onClick={() => void verify(record)}
                size="sm"
                variant="secondary"
              >
                {tr("Verify receipt")}
              </Button>
              {observations[key] && <output>{tr(observations[key])}</output>}
            </div>
          );
        })}
        {journal.unavailable && (
          <p>
            {tr(
              "Stored transaction recovery is unavailable. Keep any submitted hash for manual verification.",
            )}
          </p>
        )}
      </div>
    </details>
  );
}
