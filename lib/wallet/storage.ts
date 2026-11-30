import { WALLET_OPTIONS, type WalletId } from "./provider.ts";

export type WalletPreferenceStorage = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

/** A saved wallet choice grants no account or financial permission. */
export function readWalletPreference(
  storage: WalletPreferenceStorage | undefined,
  key: string,
): WalletId | undefined {
  try {
    const value = storage?.getItem(key);
    return WALLET_OPTIONS.find((item) => item.id === value)?.id;
  } catch {
    return undefined;
  }
}

/** Persistence failure must not turn an accepted wallet connection into rejection. */
export function saveWalletPreference(
  storage: WalletPreferenceStorage | undefined,
  key: string,
  value?: WalletId,
): boolean {
  if (!storage) return false;
  try {
    if (value) storage.setItem(key, value);
    else storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
