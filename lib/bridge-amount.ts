/** Decimal strings stay in integer units; never round a user's bridge balance up. */
export function bridgeAmountToUnits(
  value: string,
  decimals: number,
): bigint | undefined {
  if (
    typeof value !== "string" ||
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > 255 ||
    value.length > 512
  )
    return undefined;
  if (!/^\d+(?:\.\d+)?$/.test(value)) return undefined;
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals) return undefined;
  return BigInt(whole + fraction.padEnd(decimals, "0"));
}

/** Exact token units for data boundaries, without grouping or quantity rounding. */
export function bridgeAmountFromUnits(units: bigint, decimals: number): string {
  if (
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > 255 ||
    units < BigInt(0)
  ) {
    throw new RangeError("Invalid bridge token units.");
  }
  const digits = units.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return digits;
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

/** Floor a whole percentage in the asset's own units, preserving unknown input. */
export function bridgeAmountPercentage(
  value: string,
  percent: number,
  decimals: number,
): string | undefined {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) return;
  const units = bridgeAmountToUnits(value, decimals);
  if (units === undefined) return;
  return bridgeAmountFromUnits(
    (units * BigInt(percent)) / BigInt(100),
    decimals,
  );
}

export function formatBridgeBalance(value: string): string {
  const [whole, fraction = ""] = value.split(".");
  const trimmed = fraction.replace(/0+$/, "");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return trimmed ? `${grouped}.${trimmed}` : grouped;
}

export function bridgeAmountError(
  amount: string,
  balance: string,
  decimals: number,
): string | undefined {
  if (!amount) return "Enter an amount.";
  const units = bridgeAmountToUnits(amount, decimals);
  if (units === undefined) return `Use up to ${decimals} decimal places.`;
  if (units === BigInt(0)) return "Enter an amount greater than zero.";
  const available = bridgeAmountToUnits(balance, decimals);
  if (available === undefined) return "This balance could not be verified.";
  if (units > available) return "Amount exceeds the available balance.";
  return undefined;
}
