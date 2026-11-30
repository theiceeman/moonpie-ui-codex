import type { ProfileIdentity } from "./profile-identity.ts";
import { validAccount } from "./wallet/provider.ts";

// Short Moon Peeps/lunar names. Keep this ordering and hash stable for each wallet.
export const PROFILE_DEFAULT_NAME_CATALOG = Object.freeze([
  "MoonPeep",
  "MoonCad",
  "PieApe",
  "MoonFren",
  "MoonChad",
  "MoonPepe",
  "LunDegen",
  "LunaApe",
  "Degen",
  "Moony",
  "PieGM",
  "Lunar",
  "MoonMax",
  "MoonWoj",
  "PieBull",
  "PieBear",
] as const);

/** Stable across clients and address casing; this is not a unique account handle. */
export function defaultProfileName(address: string): string | undefined {
  if (!validAccount(address)) return undefined;
  return nameFromSeed(address);
}

/** Undefined leaves storage alone. An empty string removes a saved custom name. */
export function profileDisplayNameChange(
  address: string,
  input: string,
  savedName?: string,
): string | undefined {
  const next = input.trim();
  const saved = savedName?.trim();
  if (saved) return next === saved ? undefined : next;
  return !next || next === defaultProfileName(address) ? undefined : next;
}

/** Legacy public fixture owners remain opaque identities, not validated wallets. */
export function defaultPublicCreatorName(address: string): string | undefined {
  if (!/^0x[\da-f]{8,40}$/i.test(address)) return undefined;
  return nameFromSeed(address);
}

function nameFromSeed(address: string): string {
  let seed = 2166136261;
  for (const character of address.toLowerCase())
    seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
  const name =
    PROFILE_DEFAULT_NAME_CATALOG[seed % PROFILE_DEFAULT_NAME_CATALOG.length];
  const digits = Math.min(3, 9 - name.length);
  const suffix =
    Math.floor(seed / PROFILE_DEFAULT_NAME_CATALOG.length) % 10 ** digits;
  return `${name}${String(suffix).padStart(digits, "0")}`;
}

/** Demo presentation fallback only; it neither registers nor persists a username. */
export function withDefaultProfileName(
  address: string,
  identity?: ProfileIdentity,
): ProfileIdentity | undefined {
  const fallback = defaultProfileName(address);
  if (!fallback) return undefined;
  return Object.freeze({
    ...identity,
    displayName: identity?.displayName?.trim() || fallback,
  });
}
