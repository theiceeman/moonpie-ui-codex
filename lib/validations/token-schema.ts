import { z } from "zod";

export const MAX_TOKEN_IMAGE_BYTES = 10 * 1024 * 1024;
export const TOKEN_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/jpg",
  "image/gif",
  "image/svg+xml",
];

export const TOKEN_IMAGE_ACCEPT = TOKEN_IMAGE_TYPES.join(",");
export type InitialBuyUnit = "payment" | "token";
export const tokenImageSchema = z
  .instanceof(File, { message: "An image is required" })
  .refine((file) => file.size > 0, "Choose an image that is not empty")
  .refine(
    (file) => file.size <= MAX_TOKEN_IMAGE_BYTES,
    "Image must be 10 MB or smaller",
  )
  .refine(
    (file) => TOKEN_IMAGE_TYPES.includes(file.type),
    "Choose a JPG, PNG, SVG, or GIF image",
  );

function validUrl(value: string | undefined, hosts?: string[]) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      Boolean(url.hostname.includes(".")) &&
      (!hosts ||
        (hosts.includes(url.hostname.replace(/^www\./, "")) &&
          url.pathname !== "/"))
    );
  } catch {
    return false;
  }
}

const socialLinksSchema = z.object({
  discord: z
    .string()
    .trim()
    .optional()
    .refine(
      (value) => validUrl(value, ["discord.gg", "discord.com"]),
      "Enter a valid Discord URL",
    ),
  telegram: z
    .string()
    .trim()
    .optional()
    .refine(
      (value) => validUrl(value, ["t.me"]),
      "Enter a valid Telegram URL, such as https://t.me/your-channel",
    ),
  twitter: z
    .string()
    .trim()
    .optional()
    .refine(
      (value) => validUrl(value, ["x.com", "twitter.com"]),
      "Enter a valid X or Twitter profile URL",
    ),
  website: z
    .string()
    .trim()
    .optional()
    .refine(
      (value) => validUrl(value),
      "Enter a valid http:// or https:// website URL",
    ),
});

const tokenSchema = z.object({
  description: z.string().trim().optional(),
  image: tokenImageSchema,
  name: z
    .string()
    .trim()
    .min(1, "Token name is required")
    .max(30, "Token name cannot exceed 30 characters")
    .regex(
      /^[a-zA-Z0-9\s]+$/,
      "Use letters, numbers, and spaces for the token name",
    ),
  socialLinks: socialLinksSchema,
  symbol: z
    .string()
    .trim()
    .min(1, "Ticker is required")
    .max(10, "Ticker cannot exceed 10 characters")
    .regex(/^[a-zA-Z0-9]+$/, "Use letters and numbers for the ticker"),
});

/** Shared identity gate before optional purchase/allocation and wallet steps. */
export const tokenIdentitySchema = tokenSchema.pick({
  name: true,
  symbol: true,
  image: true,
});

export const quickLaunchSchema = tokenSchema.extend({
  mode: z.literal("quick"),
  // Existing drafts omit this field and retain payment-denominated semantics.
  initialBuyUnit: z.enum(["payment", "token"]).optional(),
  liquidityAmount: z
    .string()
    .trim()
    .optional()
    .refine(
      (value) => !value || /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value),
      "Enter a non-negative amount, such as 0 or 0.5",
    ),
});
const supplyAllocationSchema = z.enum(["10", "20", "30", "40", "50"], {
  error: "Choose a supply allocation.",
});
export const structuredLaunchSchema = tokenSchema.extend({
  mode: z.literal("structured"),
  // Keep a blank editable state while final values require an explicit choice.
  percentage: z
    .union([z.literal(""), supplyAllocationSchema])
    .pipe(supplyAllocationSchema),
});
export const launchFormSchema = z.discriminatedUnion("mode", [
  quickLaunchSchema,
  structuredLaunchSchema,
]);
export type LaunchFormInput = z.input<typeof launchFormSchema>;
export type LaunchFormValues = z.output<typeof launchFormSchema>;
export type QuickLaunchInput = z.infer<typeof quickLaunchSchema>;
export type StructuredLaunchInput = z.infer<typeof structuredLaunchSchema>;
export type TokenInput = z.infer<typeof tokenSchema>;
