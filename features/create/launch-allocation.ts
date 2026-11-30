import { DEMO_LAUNCH_SUPPLY } from "../../lib/launch-estimate-demo.ts";

/** A share of the fixed supply, independent of a payment quote or token price. */
export function launchAllocationQuantity(
  percentage: string | undefined,
): string | undefined {
  if (!percentage || !["10", "20", "30", "40", "50"].includes(percentage))
    return undefined;
  return (
    (BigInt(DEMO_LAUNCH_SUPPLY) * BigInt(percentage)) /
    BigInt(100)
  ).toString();
}
