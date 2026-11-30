"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type TokenChainFilter,
  tokenChainSelectionFromQuery,
} from "@/lib/token-chains";
import {
  CHAIN_SELECTION_STORAGE_KEY,
  resolveInitialChainSelection,
  serializeChainSelection,
} from "./chain-selection-storage";

type ChainSelection = {
  chain: TokenChainFilter;
  hydrated: boolean;
  setChain: (chain: TokenChainFilter) => void;
};

const ChainSelectionContext = createContext<ChainSelection | null>(null);

const subscribeToHydration = () => () => {};
const clientHydrationSnapshot = () => true;
const serverHydrationSnapshot = () => false;

/** Public discovery scope, independent of the connected wallet's network. */
export function ChainSelectionProvider({ children }: { children: ReactNode }) {
  const [chain, setChainState] = useState<TokenChainFilter>("all");
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const apply = (stored: string | null) => {
      setChainState(
        resolveInitialChainSelection(
          stored,
          new URLSearchParams(window.location.search).get("chain"),
        ),
      );
    };
    try {
      apply(localStorage.getItem(CHAIN_SELECTION_STORAGE_KEY));
    } catch {
      // Explicit URL choices and current-tab controls also work without storage.
      apply(null);
    }
    setHydrated(true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === CHAIN_SELECTION_STORAGE_KEY || event.key === null)
        apply(event.key === null ? null : event.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setChain = useCallback((next: TokenChainFilter) => {
    if (tokenChainSelectionFromQuery(next) === undefined) return;
    setChainState(next);
    try {
      localStorage.setItem(
        CHAIN_SELECTION_STORAGE_KEY,
        serializeChainSelection(next),
      );
    } catch {
      // Public selection still applies in this tab when persistence is blocked.
    }
  }, []);
  const value = useMemo(
    () => ({ chain, hydrated, setChain }),
    [chain, hydrated, setChain],
  );
  return (
    <ChainSelectionContext.Provider value={value}>
      {children}
    </ChainSelectionContext.Provider>
  );
}

export function useChainSelection(): ChainSelection {
  const selection = useContext(ChainSelectionContext);
  const consumerHydrated = useSyncExternalStore(
    subscribeToHydration,
    clientHydrationSnapshot,
    serverHydrationSnapshot,
  );
  if (!selection)
    throw new Error("useChainSelection requires ChainSelectionProvider");
  // A provider can restore storage before a delayed Suspense child hydrates.
  // Each consumer must first reproduce the server default, then read live state.
  return consumerHydrated
    ? selection
    : { ...selection, chain: "all", hydrated: false };
}
