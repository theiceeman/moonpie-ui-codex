import { PRODUCT_LINKS } from "../constants/links.ts";
import {
  type LaunchFormValues,
  launchFormSchema,
} from "./validations/token-schema.ts";

/** Public image already used by the existing sample token catalog. */
export const LAUNCH_SAMPLE_IMAGE_PATH =
  "/assets/tokens/e2b534a656a25e97e30d4325ef1a543773bfe0a6.jpg";

export function sampleLaunchDetails(
  image: File,
  mode: "quick" | "structured",
  nonce: number,
): LaunchFormValues {
  if (!Number.isSafeInteger(nonce) || nonce <= 0)
    throw new Error("Invalid sample request.");
  const suffix = nonce.toString(36).slice(-6).toUpperCase();
  return launchFormSchema.parse({
    mode,
    name: `MoonPie Sample ${suffix}`,
    symbol: `PIE${suffix}`,
    image,
    description: "A sample token for reviewing the MoonPie launch interface.",
    socialLinks: {
      telegram: PRODUCT_LINKS.telegram,
      twitter: "",
      website: "https://moonpie.fun",
    },
    ...(mode === "quick" ? { liquidityAmount: "1" } : { percentage: "10" }),
  });
}
