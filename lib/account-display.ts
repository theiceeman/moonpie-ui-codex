import { creatorHref } from "./record-identity.ts";

/** Display names must come from a trusted caller; a wallet brand is never a name. */
export function accountDisplay(address: string, displayName?: string) {
  const name = displayName?.trim() || undefined;
  const shortAddress = `${address.slice(0, 6)}…${address.slice(-4)}`;
  return {
    address,
    shortAddress,
    displayName: name,
    label: name ?? shortAddress,
    avatarSeed: address.toLowerCase(),
    profileHref: `${creatorHref(address)}?preview=local`,
  };
}
