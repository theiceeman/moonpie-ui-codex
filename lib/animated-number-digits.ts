export type AnimatedNumberToken = Readonly<{
  key: string;
  text: string;
  digit: boolean;
}>;

type DigitOptions = { locale?: string };
type NumberSymbols = { decimal: string; group: string; zero: string };
const symbolsByLocale = new Map<string, NumberSymbols>();
const decimalDigit = /^\p{Decimal_Number}$/u;
const subscriptDigits = "₀₁₂₃₄₅₆₇₈₉";

function numberSymbols(locale = "en-US"): NumberSymbols {
  const cached = symbolsByLocale.get(locale);
  if (cached) return cached;
  let formatter: Intl.NumberFormat;
  try {
    formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  } catch {
    formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  }
  const parts = formatter.formatToParts(12345.6);
  const symbols = {
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
    group: parts.find((part) => part.type === "group")?.value ?? ",",
    zero: formatter.format(0),
  };
  if (symbolsByLocale.size >= 32)
    symbolsByLocale.delete(symbolsByLocale.keys().next().value as string);
  symbolsByLocale.set(locale, symbols);
  return symbols;
}

/**
 * Align actual formatted digits by place value, never by their string index.
 * Locale is explicit: an en-US comma is grouping, not an inferred decimal.
 */
export function tokenizeAnimatedNumber(
  value: string,
  options: DigitOptions = {},
): readonly AnimatedNumberToken[] {
  const symbols = numberSymbols(options.locale);
  const chars = Array.from(value);
  const tokens: AnimatedNumberToken[] = [];
  let segment = 0;
  let index = 0;
  const appendStatic = (text: string, key = `literal:${segment}`) => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && !last.digit && last.key === key) {
      tokens[tokens.length - 1] = { ...last, text: last.text + text };
    } else tokens.push({ key, text, digit: false });
  };
  while (index < chars.length) {
    if (!decimalDigit.test(chars[index])) {
      appendStatic(chars[index++]);
      continue;
    }
    const start = index;
    let decimalIndex = -1;
    while (index < chars.length) {
      const char = chars[index];
      if (decimalDigit.test(char)) {
        index++;
        continue;
      }
      const nextDigit = decimalDigit.test(chars[index + 1] ?? "");
      if (char === symbols.decimal && decimalIndex < 0 && nextDigit) {
        decimalIndex = index++;
        continue;
      }
      if (char === symbols.group && decimalIndex < 0 && nextDigit) {
        index++;
        continue;
      }
      break;
    }
    const end = index;
    const integers = chars
      .slice(start, decimalIndex < 0 ? end : decimalIndex)
      .filter((char) => decimalDigit.test(char)).length;

    // The visible zero-count notation 0.0₇245 represents fraction places 8–10,
    // not places 2–4. Its subscript count is metadata, not a moving digit.
    let subscriptEnd = end;
    let leadingZeros = "";
    if (
      decimalIndex === start + 1 &&
      chars[start] === symbols.zero &&
      end === decimalIndex + 2 &&
      chars[decimalIndex + 1] === symbols.zero
    ) {
      while (subscriptEnd < chars.length) {
        const digit = subscriptDigits.indexOf(chars[subscriptEnd]);
        if (digit < 0) break;
        leadingZeros += digit;
        subscriptEnd++;
      }
    }
    const tiny =
      leadingZeros.length > 0 &&
      BigInt(leadingZeros) > BigInt(0) &&
      decimalDigit.test(chars[subscriptEnd] ?? "");
    let tailEnd = subscriptEnd;
    if (tiny) while (decimalDigit.test(chars[tailEnd] ?? "")) tailEnd++;

    const after = chars.slice(tiny ? tailEnd : end).join("");
    const scale =
      /^\s*([KMBT])(?=$|[^\p{L}\p{N}])/iu.exec(after)?.[1].toUpperCase() ??
      "unit";
    const key = `number:${segment++}:${scale}`;
    let integer = integers - 1;
    let fraction = 1;
    for (let cursor = start; cursor < end; cursor++) {
      const char = chars[cursor];
      if (!decimalDigit.test(char)) {
        appendStatic(
          char,
          `${key}:${cursor === decimalIndex ? "decimal" : `group:${integer + 1}`}`,
        );
        continue;
      }
      tokens.push({
        key: `${key}:${decimalIndex >= 0 && cursor > decimalIndex ? `fraction:${fraction++}` : `integer:${integer--}`}`,
        text: char,
        digit: true,
      });
    }
    if (tiny) {
      appendStatic(
        chars.slice(end, subscriptEnd).join(""),
        `${key}:zero-count`,
      );
      let place = BigInt(leadingZeros) + BigInt(1);
      for (let cursor = subscriptEnd; cursor < tailEnd; cursor++) {
        tokens.push({
          key: `${key}:fraction:${place++}`,
          text: chars[cursor],
          digit: true,
        });
      }
      index = tailEnd;
    }
  }
  return Object.freeze(tokens.map((token) => Object.freeze(token)));
}
