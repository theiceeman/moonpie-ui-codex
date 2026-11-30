import { tokenImageSchema } from "../../lib/validations/token-schema.ts";

export type LaunchClipboardImage =
  | Readonly<{ kind: "none" }>
  | Readonly<{ kind: "invalid"; message: string }>
  | Readonly<{ kind: "image"; file: File }>;

/** Inspect the user's paste event only; never reads the clipboard outside that gesture. */
export function launchClipboardImage(
  data: Pick<DataTransfer, "items" | "files"> | null,
): LaunchClipboardImage {
  if (!data) return { kind: "none" };
  const images = Array.from(data.items ?? [])
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null);
  const files = images.length
    ? images
    : Array.from(data.files ?? []).filter((file) =>
        file.type.startsWith("image/"),
      );
  if (!files.length) return { kind: "none" };
  if (files.length > 1)
    return { kind: "invalid", message: "Paste one image at a time." };
  const result = tokenImageSchema.safeParse(files[0]);
  return result.success
    ? { kind: "image", file: result.data }
    : {
        kind: "invalid",
        message: result.error.issues[0]?.message ?? "An image is required",
      };
}
