"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useExecutionEnvironment } from "@/features/execution/launchpad-execution-boundary";
import type { ProfileIdentity } from "@/lib/profile-identity";
import {
  readTestnetProfile,
  type TestnetProfileRecord,
} from "@/lib/testnet/profile-client";
import { validAccount } from "@/lib/wallet/provider";

type Snapshot = Readonly<{
  status: "loading" | "ready" | "error";
  record?: TestnetProfileRecord;
}>;
type Entry = {
  listeners: Set<() => void>;
  snapshot: Snapshot;
  request?: AbortController;
};
const pending: Snapshot = { status: "loading" };
const entries = new Map<string, Entry>();

function update(entry: Entry, snapshot: Snapshot) {
  entry.snapshot = snapshot;
  for (const listener of entry.listeners) listener();
}

function load(address: string, entry: Entry) {
  if (entry.request) return;
  const request = new AbortController();
  entry.request = request;
  if (entry.snapshot.status !== "ready")
    update(entry, { status: "loading", record: entry.snapshot.record });
  void readTestnetProfile(address, request.signal)
    .then((record) => {
      if (entry.request === request) update(entry, { status: "ready", record });
    })
    .catch(() => {
      if (entry.request === request)
        update(entry, { status: "error", record: entry.snapshot.record });
    })
    .finally(() => {
      if (entry.request === request) entry.request = undefined;
    });
}

function revalidateProfiles() {
  for (const [address, entry] of entries) load(address, entry);
}

export function publishTestnetProfile(
  address: string,
  profile: ProfileIdentity,
) {
  const entry = entries.get(address.toLowerCase());
  if (!entry) return;
  entry.request?.abort();
  entry.request = undefined;
  update(entry, { status: "ready", record: { profile, canSave: true } });
}

export function useTestnetProfile(address: string, enabled: boolean) {
  const { mode, hydrated } = useExecutionEnvironment();
  const key =
    enabled && hydrated && mode === "testnet" && validAccount(address)
      ? address.toLowerCase()
      : undefined;
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!key) return () => {};
      let entry = entries.get(key);
      if (!entry) {
        entry = { listeners: new Set(), snapshot: pending };
        if (!entries.size) window.addEventListener("focus", revalidateProfiles);
        entries.set(key, entry);
      }
      const active = entry;
      active.listeners.add(listener);
      if (active.snapshot.status === "loading") load(key, active);
      return () => {
        active.listeners.delete(listener);
        if (active.listeners.size) return;
        active.request?.abort();
        active.request = undefined;
        entries.delete(key);
        if (!entries.size)
          window.removeEventListener("focus", revalidateProfiles);
      };
    },
    [key],
  );
  const read = useCallback(
    () => (key ? entries.get(key)?.snapshot : undefined) ?? pending,
    [key],
  );
  const snapshot = useSyncExternalStore(subscribe, read, () => pending);
  const refresh = useCallback(() => {
    const entry = key ? entries.get(key) : undefined;
    if (key && entry) load(key, entry);
  }, [key]);
  return { ...snapshot, refresh };
}
