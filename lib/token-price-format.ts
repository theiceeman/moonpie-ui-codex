type Decimal = Readonly<{
  negative: boolean;
  integer: string;
  fraction: string;
}>;

export type TokenPriceFormat = Readonly<{
  display: string;
  full: string;
  compact: boolean;
  leadingZeros?: number;
  accessible: string;
}>;

export type TokenPriceFormatOptions = Readonly<{
  currency?: string | null;
  locale?: string;
  maximumSignificantDigits?: number;
}>;

const maximumDigits = 2048;
const subscript = "₀₁₂₃₄₅₆₇₈₉";
const unavailable: TokenPriceFormat = Object.freeze({
  display: "—",
  full: "—",
  compact: false,
  accessible: "Price unavailable",
});

/** Expand bounded decimal/scientific input without converting exact strings to Number. */
function decimal(value: number | string | undefined): Decimal | undefined {
  if (typeof value === "number" && !Number.isFinite(value)) return;
  if (typeof value !== "number" && typeof value !== "string") return;
  const input = String(value).trim();
  if (!input || input.length > maximumDigits) return;
  const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i.exec(
    input,
  );
  if (!match) return;
  const exponent = match[5] === undefined ? 0 : Number(match[5]);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > maximumDigits)
    return;
  const whole = match[2] ?? "0";
  const digits = whole + (match[3] ?? match[4] ?? "");
  const point = whole.length + exponent;
  if (Math.max(point, digits.length - point) > maximumDigits) return;
  let integer: string;
  let fraction: string;
  if (point <= 0) {
    integer = "0";
    fraction = "0".repeat(-point) + digits;
  } else if (point >= digits.length) {
    integer = digits + "0".repeat(point - digits.length);
    fraction = "";
  } else {
    integer = digits.slice(0, point);
    fraction = digits.slice(point);
  }
  integer = integer.replace(/^0+(?=\d)/, "");
  return {
    negative: match[1] === "-" && /[1-9]/.test(integer + fraction),
    integer,
    fraction,
  };
}

function fromCoefficient(
  coefficient: string,
  scale: number,
  negative: boolean,
): Decimal {
  if (scale <= 0)
    return {
      integer: coefficient + "0".repeat(-scale),
      fraction: "",
      negative,
    };
  const digits = coefficient.padStart(scale + 1, "0");
  return {
    integer: digits.slice(0, -scale),
    fraction: digits.slice(-scale),
    negative,
  };
}

/** Display-only half-up rounding in integer decimal digits. */
function roundFraction(value: Decimal, places: number): Decimal {
  if (value.fraction.length <= places) return value;
  let coefficient = BigInt(value.integer + value.fraction.slice(0, places));
  if (value.fraction[places] >= "5") coefficient += BigInt(1);
  return fromCoefficient(coefficient.toString(), places, value.negative);
}

function roundSignificant(value: Decimal, significant: number): Decimal {
  const digits = (value.integer + value.fraction).replace(/^0+/, "");
  if (!digits || digits.length <= significant) return value;
  let coefficient = BigInt(digits.slice(0, significant));
  if (digits[significant] >= "5") coefficient += BigInt(1);
  return fromCoefficient(
    coefficient.toString(),
    value.fraction.length - (digits.length - significant),
    value.negative,
  );
}

function leadingZeros(value: Decimal) {
  return value.integer === "0" && /[1-9]/.test(value.fraction)
    ? (/^0*/.exec(value.fraction)?.[0].length ?? 0)
    : 0;
}

function createLocalized(locale: string | undefined, currency: string | null) {
  const options: Intl.NumberFormatOptions = {
    style: currency === null ? "decimal" : "currency",
    ...(currency === null ? {} : { currency }),
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  };
  let template: Intl.NumberFormat;
  try {
    template = new Intl.NumberFormat(locale ?? "en-US", options);
  } catch {
    try {
      template = new Intl.NumberFormat("en-US", options);
    } catch {
      return;
    }
  }
  const resolved = template.resolvedOptions().locale;
  const integer = new Intl.NumberFormat(resolved, {
    maximumFractionDigits: 0,
    useGrouping: true,
  });
  const digitFormatter = new Intl.NumberFormat(resolved, {
    useGrouping: false,
  });
  const digits = Array.from({ length: 10 }, (_, index) =>
    digitFormatter.format(index),
  );
  const decimalMark =
    template.formatToParts(1.1).find((part) => part.type === "decimal")
      ?.value ?? ".";
  const localDigits = (text: string) =>
    text.replace(/\d/g, (digit) => digits[Number(digit)]);
  const affix = (body: string, negative: boolean) =>
    template
      .formatToParts(negative ? -1.1 : 1.1)
      .map((part) =>
        part.type === "integer"
          ? body
          : ["decimal", "fraction", "group"].includes(part.type)
            ? ""
            : part.value,
      )
      .join("");
  const full = (value: Decimal, minimumFraction = 0, trim = false) => {
    const fraction = (
      trim ? value.fraction.replace(/0+$/, "") : value.fraction
    ).padEnd(minimumFraction, "0");
    return affix(
      integer.format(BigInt(value.integer)) +
        (fraction ? decimalMark + localDigits(fraction) : ""),
      value.negative,
    );
  };
  return { decimalMark, localDigits, affix, full };
}

// Cursor/axis updates reuse only locale configuration, never a price/result.
const configurations = new Map<string, ReturnType<typeof createLocalized>>();
function localized(locale: string | undefined, currency: string | null) {
  const key = JSON.stringify([locale ?? "en-US", currency]);
  const cached = configurations.get(key);
  if (cached) return cached;
  const next = createLocalized(locale, currency);
  if (!next) return;
  if (configurations.size >= 32) {
    const oldest = configurations.keys().next().value;
    if (oldest !== undefined) configurations.delete(oldest);
  }
  configurations.set(key, Object.freeze(next));
  return next;
}

/**
 * More than five leading decimal zeros use zero-count subscripts; full/accessibility text
 * retains the supplied decimal precision. This helper never changes trade values.
 */
export function formatTokenPrice(
  value: number | string | undefined,
  options: TokenPriceFormatOptions = {},
): TokenPriceFormat {
  const exact = decimal(value);
  if (!exact) return unavailable;
  const currency = options.currency === undefined ? "USD" : options.currency;
  const format = localized(options.locale, currency);
  if (!format) return unavailable;
  const explicitSignificant =
    Number.isInteger(options.maximumSignificantDigits) &&
    (options.maximumSignificantDigits ?? 0) >= 1 &&
    (options.maximumSignificantDigits ?? 0) <= 21;
  const significant = explicitSignificant
    ? (options.maximumSignificantDigits as number)
    : 5;
  const small = exact.integer === "0" && leadingZeros(exact) >= 2;
  const rounded =
    small || explicitSignificant
      ? roundSignificant(exact, significant)
      : roundFraction(exact, exact.integer === "0" ? 6 : 2);
  const zeros = leadingZeros(rounded);
  const full = format.full(exact, currency === null ? 0 : 2);
  if (zeros > 5) {
    const tail = rounded.fraction.slice(zeros).replace(/0+$/, "");
    const count = String(zeros).replace(
      /\d/g,
      (digit) => subscript[Number(digit)],
    );
    const body = `${format.localDigits("0")}${format.decimalMark}${format.localDigits("0")}${count}${format.localDigits(tail)}`;
    return Object.freeze({
      display: format.affix(body, rounded.negative),
      full,
      compact: true,
      leadingZeros: zeros,
      accessible: full,
    });
  }
  return Object.freeze({
    display: format.full(rounded, currency === null || small ? 0 : 2, true),
    full,
    compact: false,
    accessible: full,
  });
}
