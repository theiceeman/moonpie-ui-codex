"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FloatingDemoButton } from "@/features/demo/floating-demo-button";
import {
  markOperationUnknown,
  readSubmittedOperations,
  recordReceiptObservation,
  type SubmittedOperation,
} from "@/lib/execution-context";
import {
  ASSET_TESTNET_NETWORK,
  assetTestnetTransactionUrl,
  inspectSubmittedReceipt,
} from "@/lib/testnet/launchpad-execution";
import {
  createLaunchpadReadonlyRpc,
  formatTestnetUnits,
  LAUNCHPAD_TESTNET,
} from "@/lib/testnet/launchpad-rpc";
import styles from "../demo/launchpad-demo.module.css";
import { useExecutionEnvironment } from "./launchpad-execution-boundary";
import { useLaunchpadExecution } from "./launchpad-execution-provider";
import { TestnetTradeRecovery } from "./testnet-trade-recovery";

const modes = [
  { value: "testnet", label: "Testnet" },
  { value: "mainnet", label: "Mainnet" },
  { value: "demo", label: "Demo" },
];
export function ExecutionEnvironmentSelect() {
  const { t: tr } = useLocale();
  const environment = useExecutionEnvironment();
  return (
    <div className={styles.section}>
      <label htmlFor="launchpad-execution-environment">
        {tr("Execution environment")}
      </label>
      <Select
        items={modes.map((item) => ({ ...item, label: tr(item.label) }))}
        onValueChange={environment.setMode}
        value={environment.mode}
      >
        <SelectTrigger
          aria-label={tr("Execution environment")}
          className={styles.select}
          id="launchpad-execution-environment"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {modes.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {tr(item.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {environment.storageError && (
        <output className={styles.hint}>
          {tr("Your environment preference could not be saved.")}
        </output>
      )}
    </div>
  );
}

function storage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
export function LaunchpadTestingControls() {
  const { t: tr } = useLocale();
  const { mode } = useExecutionEnvironment();
  const execution = useLaunchpadExecution();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [journal, setJournal] = useState<{
    key: string;
    operations: readonly SubmittedOperation[];
    message?: string;
  }>({ key: "", operations: [] });
  const [checking, setChecking] = useState<string>();
  const [receiptMessage, setReceiptMessage] = useState("");
  const request = useRef<AbortController | undefined>(undefined);
  const { context, contextKey } = execution;
  useEffect(() => {
    request.current?.abort();
    setChecking(undefined);
    setReceiptMessage("");
    if (!context) {
      setJournal({ key: "", operations: [] });
      return;
    }
    const result = readSubmittedOperations(storage(), context);
    setJournal({
      key: contextKey,
      operations: result.status === "ok" ? (result.value ?? []) : [],
      message:
        result.status === "ok" || result.status === "empty"
          ? undefined
          : "Stored transaction recovery is unavailable. Keep any submitted hash for manual verification.",
    });
    return () => request.current?.abort();
  }, [context, contextKey]);
  async function verify(operation: SubmittedOperation) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setChecking(operation.hash);
    const result = await inspectSubmittedReceipt(operation, {
      rpc: createLaunchpadReadonlyRpc({ signal: controller.signal }),
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    setChecking(undefined);
    setReceiptMessage(
      result.status === "confirmed"
        ? "Receipt confirmed. Check the token's indexed state separately."
        : result.status === "reverted"
          ? "The transaction reverted."
          : result.status === "pending"
            ? "The transaction is pending confirmation."
            : "The transaction receipt could not be verified. Try again.",
    );
    const saved =
      result.receipt &&
      (result.status === "confirmed" || result.status === "reverted")
        ? recordReceiptObservation(
            storage(),
            operation.context,
            operation.hash,
            result.receipt,
          )
        : result.status === "unknown"
          ? markOperationUnknown(storage(), operation.context, operation.hash)
          : undefined;
    if (saved && saved.status !== "ok")
      setReceiptMessage(
        "The receipt was checked, but the browser could not save the observation.",
      );
  }
  const observed = execution.deployment.value;
  const factoryExplorer =
    ASSET_TESTNET_NETWORK.blockExplorerUrls[0] &&
    /^0x[\da-f]{40}$/i.test(LAUNCHPAD_TESTNET.factory)
      ? `${ASSET_TESTNET_NETWORK.blockExplorerUrls[0]}/address/${LAUNCHPAD_TESTNET.factory}`
      : undefined;
  const balance =
    execution.balances.status === "ready"
      ? execution.balances.value
      : undefined;
  return (
    <>
      <FloatingDemoButton
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={tr("Testing settings")}
        label={mode === "testnet" ? "Testnet" : "Mainnet"}
        onClick={() => setOpen(true)}
        ref={trigger}
        title="Testing settings"
      />
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent
          className={styles.dialog}
          finalFocus={trigger}
          mobileSheet
        >
          <div className={styles.header}>
            <div>
              <DialogTitle>{tr("Testing settings")}</DialogTitle>
              <DialogDescription>
                {tr(mode === "testnet" ? "Testnet" : "Mainnet")}
              </DialogDescription>
            </div>
            <DialogClose render={<OverlayCloseButton />} />
          </div>
          <div className={styles.body}>
            <ExecutionEnvironmentSelect />
            {mode === "testnet" ? <TestnetTradeRecovery /> : null}
            {mode === "mainnet" ? (
              <p className={styles.description}>
                {tr("Mainnet execution is disabled.")}
              </p>
            ) : (
              <>
                <details className={styles.details}>
                  <summary>{tr("Connection details")}</summary>
                  <div className={styles.detailsBody}>
                    <p>Asset Chain testnet · 42421</p>
                    <p>
                      {tr("Factory")}:{" "}
                      {factoryExplorer ? (
                        <a
                          href={factoryExplorer}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          {LAUNCHPAD_TESTNET.factory.slice(0, 8)}…
                          {LAUNCHPAD_TESTNET.factory.slice(-4)} ↗
                        </a>
                      ) : (
                        "—"
                      )}
                    </p>
                    <p>
                      {tr("Payment token")}:{" "}
                      {observed
                        ? `${observed.paymentName} · ${observed.paymentSymbol} · ${observed.paymentDecimals}`
                        : "—"}
                    </p>
                    {execution.deployment.status === "loading" && (
                      <output>
                        {tr(
                          "Checking chain, deployed code and factory getters…",
                        )}
                      </output>
                    )}
                    {execution.deployment.message && (
                      <output>{tr(execution.deployment.message)}</output>
                    )}
                    {observed && (
                      <p>
                        {tr("Observed block")}:{" "}
                        {observed.blockNumber.toString()}
                      </p>
                    )}
                    <Button
                      disabled={execution.deployment.status === "loading"}
                      onClick={execution.refresh}
                      size="sm"
                      variant="secondary"
                    >
                      {tr("Refresh testnet deployment")}
                    </Button>
                    {balance && (
                      <p>
                        {tr("Balance")}:{" "}
                        {formatTestnetUnits(
                          balance.paymentRaw,
                          balance.paymentDecimals,
                        )}{" "}
                        {balance.paymentSymbol}
                      </p>
                    )}
                    {execution.balances.message && (
                      <p>{tr(execution.balances.message)}</p>
                    )}
                  </div>
                </details>
                <details className={styles.details}>
                  <summary>{tr("Transaction recovery")}</summary>
                  <div className={styles.detailsBody}>
                    {journal.key !== contextKey || !context ? (
                      <p>
                        {tr(
                          "Reconnect the original wallet on Asset Chain testnet to recover its submitted transactions.",
                        )}
                      </p>
                    ) : journal.operations.length === 0 ? (
                      <p>{tr("No submitted transactions for this wallet.")}</p>
                    ) : (
                      journal.operations.map((operation) => (
                        <div key={operation.hash}>
                          <a
                            href={assetTestnetTransactionUrl(operation.hash)}
                            rel="noopener noreferrer"
                            target="_blank"
                          >
                            {operation.hash.slice(0, 10)}…
                            {operation.hash.slice(-6)} ↗
                          </a>
                          <Button
                            disabled={Boolean(checking)}
                            onClick={() => verify(operation)}
                            size="sm"
                            variant="secondary"
                          >
                            {tr("Verify receipt")}
                          </Button>
                        </div>
                      ))
                    )}
                    {journal.message && <p>{tr(journal.message)}</p>}
                    {receiptMessage && <output>{tr(receiptMessage)}</output>}
                  </div>
                </details>
              </>
            )}
          </div>
          <div className={styles.footer}>
            <DialogClose render={<Button />}>{tr("Done")}</DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
