import { validAccount } from "./wallet/provider.ts";

export type ProfileIdentity = Readonly<{
  displayName?: string;
  avatar?: string;
  bio?: string;
}>;

export const PROFILE_DISPLAY_NAME_MAX_LENGTH = 15;
export const PROFILE_AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const PROFILE_AVATAR_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
const maxAvatarCharacters = 24 + 4 * Math.ceil(PROFILE_AVATAR_MAX_BYTES / 3);
const allowedFields = new Set(["displayName", "avatar", "bio"]);

export function hasControlCharacters(text: string, multiline: boolean) {
  return Array.from(text).some((character) => {
    const code = character.charCodeAt(0);
    return (
      code === 127 ||
      (code < 32 && !(multiline && (code === 9 || code === 10 || code === 13)))
    );
  });
}

export function profileIdentityKey(address: string) {
  return validAccount(address)
    ? `MoonPie-profile-identity:v1:${address.toLowerCase()}`
    : undefined;
}

/** Only bounded, raster-image data URLs may become a persisted avatar. */
export function isProfileAvatar(value: unknown): value is string {
  if (typeof value !== "string" || value.length > maxAvatarCharacters)
    return false;
  const match = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(value);
  if (!match) return false;
  const encoded = value.slice(match[0].length);
  if (
    !encoded ||
    encoded.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
  )
    return false;
  const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
  const bytes = (encoded.length / 4) * 3 - padding;
  if (bytes <= 0 || bytes > PROFILE_AVATAR_MAX_BYTES) return false;
  try {
    const header = atob(encoded.slice(0, 24));
    if (match[1] === "image/png") return header.startsWith("\x89PNG\r\n\x1a\n");
    if (match[1] === "image/jpeg") return header.startsWith("\xff\xd8\xff");
    return header.startsWith("RIFF") && header.slice(8, 12) === "WEBP";
  } catch {
    return false;
  }
}

function identityFields(
  value: unknown,
  allowLegacyName = false,
): ProfileIdentity | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !allowedFields.has(key)))
    return undefined;
  const result: { displayName?: string; avatar?: string; bio?: string } = {};
  for (const [key, max] of [
    ["displayName", allowLegacyName ? 40 : PROFILE_DISPLAY_NAME_MAX_LENGTH],
    ["bio", 160],
  ] as const) {
    const text = fields[key];
    if (text === undefined) continue;
    if (
      typeof text !== "string" ||
      text.length > max ||
      hasControlCharacters(text, key === "bio")
    )
      return undefined;
    let normalized = text.trim();
    if (
      key === "displayName" &&
      normalized.length > PROFILE_DISPLAY_NAME_MAX_LENGTH
    ) {
      normalized = normalized.slice(0, PROFILE_DISPLAY_NAME_MAX_LENGTH);
      // A migrated emoji must not end with half of a UTF-16 surrogate pair.
      const last = normalized.charCodeAt(normalized.length - 1);
      if (last >= 0xd800 && last <= 0xdbff)
        normalized = normalized.slice(0, -1);
    }
    if (normalized) result[key] = normalized;
  }
  if (fields.avatar !== undefined) {
    if (!isProfileAvatar(fields.avatar)) return undefined;
    result.avatar = fields.avatar;
  }
  return Object.freeze(result);
}

/** Untrusted browser storage never supplies account, wallet or execution state. */
export function parseStoredProfileIdentity(
  raw: string | null,
  address: string,
): ProfileIdentity | undefined {
  if (
    !profileIdentityKey(address) ||
    !raw ||
    raw.length > maxAvatarCharacters + 2048
  )
    return undefined;
  try {
    const record = JSON.parse(raw);
    if (
      !record ||
      typeof record !== "object" ||
      Array.isArray(record) ||
      record.version !== 1 ||
      !validAccount(record.address) ||
      record.address.toLowerCase() !== address.toLowerCase() ||
      Object.keys(record).some(
        (key) =>
          key !== "version" && key !== "address" && !allowedFields.has(key),
      )
    )
      return undefined;
    // Earlier v1 editors allowed 40 units. Read those bounded names at the new
    // limit without discarding a valid avatar/bio; the next explicit save persists it.
    return identityFields(
      {
        displayName: record.displayName,
        avatar: record.avatar,
        bio: record.bio,
      },
      true,
    );
  } catch {
    return undefined;
  }
}

/** Project editable identity only; callers cannot persist other account state. */
export function serializeProfileIdentity(
  address: string,
  identity: ProfileIdentity,
): string | undefined {
  if (!profileIdentityKey(address) || !identity || typeof identity !== "object")
    return undefined;
  const fields = identityFields({
    displayName: identity.displayName,
    avatar: identity.avatar,
    bio: identity.bio,
  });
  return fields
    ? JSON.stringify({ version: 1, address: address.toLowerCase(), ...fields })
    : undefined;
}
