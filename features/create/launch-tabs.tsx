"use client";

import {
  Bolt,
  CheckCircle,
  LayersMinimalistic,
} from "@solar-icons/react-perf/BoldDuotone";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { FadedDivider } from "@/components/ui/faded-divider";
import { FormSection } from "@/components/ui/form-section";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tab";
import { TabPanels } from "@/components/ui/tab-panels";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { TokenChainIcon } from "@/features/explore/token-chain-badge";
import {
  TOKEN_CHAIN_IDS,
  TOKEN_CHAINS,
  type TokenChain,
  tokenChainSelectionFromQuery,
} from "@/lib/token-chains";
import styles from "./create.module.css";
import LaunchForm from "./launch-form";
import {
  LAUNCH_MODE_STORAGE_KEY,
  type LaunchModeSelection,
  parseLaunchMode,
  serializeLaunchMode,
} from "./launch-mode-storage";

export function LaunchTabs() {
  const { t: tr } = useLocale();

  const [active, setActive] = useState<LaunchModeSelection>("quick-launch");
  const modeChosen = useRef(false);
  useEffect(() => {
    // Restore synchronously after hydration; an early user choice always wins.
    if (modeChosen.current) return;
    try {
      const saved = parseLaunchMode(
        localStorage.getItem(LAUNCH_MODE_STORAGE_KEY),
      );
      if (saved) setActive(saved);
    } catch {
      // The launch controls remain usable when browser storage is blocked.
    }
  }, []);
  const id = useId();
  const params = useSearchParams();
  const { chain: globalChain, hydrated, setChain } = useChainSelection();
  const query = tokenChainSelectionFromQuery(params.get("chain"));
  const chain: TokenChain =
    query && query !== "all"
      ? query
      : globalChain !== "all"
        ? globalChain
        : "assetchain";
  useEffect(() => {
    if (hydrated && query && query !== "all") setChain(query);
  }, [query, hydrated, setChain]);
  useEffect(() => {
    if (!hydrated || (query && query !== "all")) return;
    const current = new URLSearchParams(window.location.search);
    const currentQuery = tokenChainSelectionFromQuery(current.get("chain"));
    // Native history may already contain a radio selection before params rerender.
    if (currentQuery && currentQuery !== "all") return;
    const specificChain = globalChain === "all" ? "assetchain" : globalChain;
    if (globalChain === "all") setChain(specificChain);
    current.set("chain", specificChain);
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}?${current}${window.location.hash}`,
    );
  }, [query, globalChain, hydrated, setChain]);
  const selectChain = (value: TokenChain) => {
    setChain(value);
    const next = new URLSearchParams(window.location.search);
    next.set("chain", value);
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}?${next}${window.location.hash}`,
    );
  };
  return (
    <Tabs
      className={styles.workspace}
      onValueChange={(value) => {
        if (value === "quick-launch" || value === "structured-launch") {
          modeChosen.current = true;
          setActive(value);
          try {
            localStorage.setItem(
              LAUNCH_MODE_STORAGE_KEY,
              serializeLaunchMode(value),
            );
          } catch {
            // Keep the current choice in memory when persistence is unavailable.
          }
        }
      }}
      value={active}
    >
      <FormSection step="01" title={tr("Launch setup")}>
        <div className={styles.setupRow}>
          <div className={styles.setupGroup}>
            <p className={styles.setupLabel}>{tr("Choose your chain")}</p>
            <fieldset className={styles.chainOptions}>
              <legend className="sr-only">{tr("Launch blockchain")}</legend>
              {TOKEN_CHAIN_IDS.map((value) => (
                <label className={styles.chainOption} key={value}>
                  <input
                    aria-label={TOKEN_CHAINS[value].name}
                    checked={chain === value}
                    className="sr-only"
                    name={`${id}-launch-chain`}
                    onChange={() => selectChain(value)}
                    type="radio"
                    value={value}
                  />

                  <TokenChainIcon chain={value} size={28} />
                  <span className={styles.chainCopy}>
                    {TOKEN_CHAINS[value].name}
                  </span>
                  {chain === value && (
                    <CheckCircle
                      aria-hidden="true"
                      className={styles.chainCheck}
                      size={16}
                    />
                  )}
                </label>
              ))}
            </fieldset>
            <p className={styles.setupNote}>
              {tr("Your chain selection applies across MoonPie.")}
            </p>
          </div>
          <FadedDivider className={styles.setupDivider} />
          <div className={styles.setupGroup}>
            <p className={styles.setupLabel}>{tr("Launch type")}</p>
            <TabsList
              aria-label={tr("Launch type")}
              className={styles.modeList}
            >
              <TabsTrigger
                className={styles.modeOption}
                size="content"
                value="quick-launch"
                variant="choice"
              >
                <Bolt aria-hidden="true" size={18} />
                <span className={styles.modeCopy}>
                  <strong>{tr("Quick Launch")}</strong>
                  <small>{tr("Optional first buy.")}</small>
                </span>
                {active === "quick-launch" && (
                  <CheckCircle
                    aria-hidden="true"
                    className={styles.chainCheck}
                    size={16}
                  />
                )}
              </TabsTrigger>
              <TabsTrigger
                className={styles.modeOption}
                size="content"
                value="structured-launch"
                variant="choice"
              >
                <LayersMinimalistic aria-hidden="true" size={18} />
                <span className={styles.modeCopy}>
                  <strong>{tr("Structured Launch")}</strong>
                  <small>{tr("Set a team allocation.")}</small>
                </span>
                {active === "structured-launch" && (
                  <CheckCircle
                    aria-hidden="true"
                    className={styles.chainCheck}
                    size={16}
                  />
                )}
              </TabsTrigger>
            </TabsList>
          </div>
        </div>
      </FormSection>
      <TabPanels value={active}>
        <TabsContent keepMounted value="quick-launch">
          <LaunchForm
            active={active === "quick-launch"}
            chain={chain}
            mode="quick"
          />
        </TabsContent>
        <TabsContent keepMounted value="structured-launch">
          <LaunchForm
            active={active === "structured-launch"}
            chain={chain}
            mode="structured"
          />
        </TabsContent>
      </TabPanels>
    </Tabs>
  );
}
