import {
  PROFILE_AVATAR_MAX_BYTES,
  PROFILE_AVATAR_TYPES,
} from "../profile-identity.ts";
import { tokenImageSchema } from "../validations/token-schema.ts";

/** Public Cloudinary settings for the Testnet browser uploader. */
export const TESTNET_IMAGE_UPLOAD = Object.freeze({
  cloud: process.env.NEXT_PUBLIC_MOONPIE_TESTNET_CLOUDINARY_CLOUD_NAME ?? "",
  preset:
    process.env.NEXT_PUBLIC_MOONPIE_TESTNET_CLOUDINARY_UPLOAD_PRESET ?? "",
});

function parseTestnetTokenImageUrl(
  value: unknown,
  clouds: readonly string[],
): string | undefined {
  if (typeof value !== "string" || value.length > 255) return;
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      url.hostname === "res.cloudinary.com" &&
      !url.port &&
      clouds.some(
        (cloud) =>
          /^[a-z\d_-]{1,80}$/i.test(cloud) &&
          url.pathname.startsWith(`/${cloud}/image/upload/`),
      ) &&
      !url.username &&
      !url.password &&
      url.href.length <= 255
    )
      return url.href;
  } catch {
    // Reject malformed hosted image URLs.
  }
}

export function parseSavedTestnetTokenImageUrl(
  value: unknown,
): string | undefined {
  // Launch receipts saved before the uploader migration keep their original art.
  return parseTestnetTokenImageUrl(value, [
    TESTNET_IMAGE_UPLOAD.cloud,
    "dhacpzea6",
  ]);
}

export function parseUploadedTestnetProfilePhotoUrl(value: unknown) {
  const cloud = TESTNET_IMAGE_UPLOAD.cloud;
  const url = parseTestnetTokenImageUrl(value, [cloud]);
  if (!url) return;
  const prefix = `/${cloud}/image/upload/`;
  if (/^(?:v\d+\/)?avatar\//.test(new URL(url).pathname.slice(prefix.length)))
    return url;
}

type UploadOptions = {
  isCurrent: () => boolean;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
};

export async function uploadTestnetTokenImage(
  file: File,
  options: UploadOptions,
) {
  tokenImageSchema.parse(file);
  return uploadTestnetImage(file, options, "token");
}

export async function uploadTestnetProfilePhoto(
  file: File,
  options: UploadOptions,
) {
  if (
    file.size <= 0 ||
    file.size > PROFILE_AVATAR_MAX_BYTES ||
    !PROFILE_AVATAR_TYPES.some((type) => type === file.type)
  )
    throw Error("Choose a JPEG, PNG or WebP image up to 2 MB.");
  return uploadTestnetImage(file, options, "avatar");
}

async function uploadTestnetImage(
  file: File,
  options: UploadOptions,
  kind: "token" | "avatar",
): Promise<string> {
  const isAvatar = kind === "avatar";
  const changed = isAvatar
    ? "Your wallet or profile changed. Try saving again."
    : "Your wallet or launch details changed. Review again.";
  options.signal?.throwIfAborted();
  if (!options.isCurrent()) throw Error(changed);
  if (
    !/^[a-z\d_-]{1,80}$/i.test(TESTNET_IMAGE_UPLOAD.cloud) ||
    !/^[a-z\d_-]{1,80}$/i.test(TESTNET_IMAGE_UPLOAD.preset)
  )
    throw Error(
      isAvatar
        ? "The profile photo uploader is not configured."
        : "The token image uploader is not configured.",
    );
  const form = new FormData();
  form.append("file", file);
  form.append("upload_preset", TESTNET_IMAGE_UPLOAD.preset);
  form.append(
    "public_id",
    `${kind}/${kind}-image-${crypto.randomUUID().replaceAll("-", "")}moon`,
  );
  const signal = AbortSignal.any([
    AbortSignal.timeout(45_000),
    ...(options.signal ? [options.signal] : []),
  ]);
  const response = await (options.fetcher ?? fetch)(
    `https://api.cloudinary.com/v1_1/${TESTNET_IMAGE_UPLOAD.cloud}/image/upload`,
    {
      method: "POST",
      body: form,
      signal,
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    },
  );
  if (!response.ok)
    throw Error(
      isAvatar
        ? "Your profile photo could not be uploaded. Try again."
        : "Your token image could not be uploaded. Try again.",
    );
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw Error("The image service returned an invalid URL.");
  }
  const value =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as { secure_url?: unknown })
      : {};
  signal.throwIfAborted();
  if (!options.isCurrent()) throw Error(changed);
  const url = isAvatar
    ? parseUploadedTestnetProfilePhotoUrl(value.secure_url)
    : parseTestnetTokenImageUrl(value.secure_url, [TESTNET_IMAGE_UPLOAD.cloud]);
  if (!url) throw Error("The image service returned an invalid URL.");
  return url;
}
