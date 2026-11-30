"use client";

import { useEffect, useState } from "react";
import { withDefaultProfileName } from "@/lib/profile-default-name";
import {
  type ProfileIdentity,
  parseStoredProfileIdentity,
  profileIdentityKey,
  serializeProfileIdentity,
} from "@/lib/profile-identity";

const identityChanged = "MoonPie-profile-identity-change";
export type ProfileIdentitySource = "demo" | "wallet" | "public";

/** Only demo identities read the local edit cache; wallets get a stable display fallback. */
export function readProfileIdentity(
  address: string,
  source: ProfileIdentitySource,
) {
  if (source !== "demo")
    return source === "wallet" ? withDefaultProfileName(address) : undefined;
  const key = profileIdentityKey(address);
  if (!key) return undefined;
  if (typeof window === "undefined") return withDefaultProfileName(address);
  try {
    return withDefaultProfileName(
      address,
      parseStoredProfileIdentity(window.localStorage.getItem(key), address),
    );
  } catch {
    return withDefaultProfileName(address);
  }
}

/** Publish only after the browser accepted the persisted record. */
export function saveProfileIdentity(
  address: string,
  identity: ProfileIdentity,
  source: ProfileIdentitySource,
) {
  if (source !== "demo")
    throw new Error("Profile saving requires a verified account session.");
  const key = profileIdentityKey(address);
  const raw = serializeProfileIdentity(address, identity);
  if (!key || !raw)
    throw new Error("These profile details could not be saved.");
  window.localStorage.setItem(key, raw);
  window.dispatchEvent(new CustomEvent(identityChanged, { detail: key }));
}

export function useProfileIdentity(
  address: string,
  source: ProfileIdentitySource,
): ProfileIdentity | undefined {
  const key = source === "demo" ? profileIdentityKey(address) : undefined;
  const [snapshot, setSnapshot] = useState<{
    key?: string;
    identity?: ProfileIdentity;
  }>({});
  useEffect(() => {
    // Public holder/trader rows have no browser-local identity to subscribe to.
    if (!key) return;
    const refresh = () => {
      const identity = key ? readProfileIdentity(address, source) : undefined;
      setSnapshot((current) =>
        current.key === key &&
        current.identity?.displayName === identity?.displayName &&
        current.identity?.avatar === identity?.avatar &&
        current.identity?.bio === identity?.bio
          ? current
          : { key, identity },
      );
    };
    const external = (event: StorageEvent) => {
      if (event.key === key || event.key === null) refresh();
    };
    const local = (event: Event) => {
      if ((event as CustomEvent<string>).detail === key) refresh();
    };
    refresh();
    window.addEventListener("storage", external);
    window.addEventListener(identityChanged, local);
    return () => {
      window.removeEventListener("storage", external);
      window.removeEventListener(identityChanged, local);
    };
  }, [address, key, source]);
  // Changing the address must never render the previous account's local identity.
  if (!key)
    return source === "wallet" ? withDefaultProfileName(address) : undefined;
  return snapshot.key === key
    ? snapshot.identity
    : withDefaultProfileName(address);
}
