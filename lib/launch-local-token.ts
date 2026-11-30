import type { Token } from "../constants/types.ts";
import { type DemoLaunchResult, isCompletedDemoLaunch } from "./launch-demo.ts";
import {
  type LaunchFormValues,
  launchFormSchema,
} from "./validations/token-schema.ts";

export function createDemoLaunchToken(
  details: LaunchFormValues,
  result: DemoLaunchResult,
  image: string,
): Token {
  if (
    !isCompletedDemoLaunch(result, {
      chain: result.deployment.chain,
      details,
      account: result.deployment.account,
    }) ||
    !image.startsWith("blob:")
  )
    throw new Error("Only completed local launches can be added to Explore.");
  const parsed = launchFormSchema.parse(details);
  return Object.freeze({
    id: result.deployment.id,
    chain: result.deployment.chain,
    name: parsed.name,
    symbol: parsed.symbol,
    description: parsed.description ?? "",
    owner: result.deployment.account,
    image,
    marketCap: 0,
    bonded: 0,
    verified: false,
    featured: false,
    createdAt: new Date(result.completedAt).toISOString(),
    demoDetails: Object.freeze({
      source: "demo-launch",
      checkpointId: result.deployment.id,
      mode: parsed.mode,
      creatorAllocationPercent:
        parsed.mode === "structured" ? Number(parsed.percentage) : 0,
      socialLinks: Object.freeze({ ...parsed.socialLinks }),
    }),
  });
}
