"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  DEFAULT_EXECUTION_MODE,
  EXECUTION_MODE_STORAGE_KEY,
  type ExecutionMode,
  getStoredExecutionMode,
  parseExecutionMode,
  saveExecutionMode,
} from "@/lib/execution-context";

type EnvironmentState = {
  mode: ExecutionMode;
  hydrated: boolean;
  storageError: boolean;
  setMode: (value: string | null) => void;
};
const EnvironmentContext = createContext<EnvironmentState>({
  mode: DEFAULT_EXECUTION_MODE,
  hydrated: false,
  storageError: false,
  setMode: () => {},
});
export function useExecutionEnvironment() {
  return useContext(EnvironmentContext);
}
export function useExecutionMode() {
  return useExecutionEnvironment().mode;
}

/** The environment changes adapters and authority, never the product's route/layout. */
export function LaunchpadExecutionBoundary({
  children,
}: {
  children: ReactNode;
}) {
  const [mode, updateMode] = useState<ExecutionMode>(DEFAULT_EXECUTION_MODE);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    try {
      updateMode(getStoredExecutionMode(window.localStorage));
    } catch {
      setStorageError(true);
    }
    setHydrated(true);
    const sync = (event: StorageEvent) => {
      if (event.key === EXECUTION_MODE_STORAGE_KEY)
        updateMode(parseExecutionMode(event.newValue));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function setMode(value: string | null) {
    const next = parseExecutionMode(value);
    updateMode(next);
    try {
      setStorageError(
        saveExecutionMode(window.localStorage, next).status !== "ok",
      );
    } catch {
      setStorageError(true);
    }
  }
  return (
    <EnvironmentContext.Provider
      value={{ mode, hydrated, storageError, setMode }}
    >
      {children}
    </EnvironmentContext.Provider>
  );
}
