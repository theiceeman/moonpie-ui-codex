import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const mergeClasses = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "ui-caption",
            "ui-body",
            "ui-control",
            "ui-control-lg",
            "ui-tab",
            "ui-title",
          ],
        },
      ],

      "font-weight": [{ font: ["control", "cta"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return mergeClasses(clsx(inputs));
}

export function formatAddress(address: string, charLength = 4) {
  if (!address) return "";
  const prefix = address.substring(0, charLength); // Take first 6 characters
  const suffix = address.substring(address.length - charLength); // Take last 4 characters
  return `${prefix}...${suffix}`; // Combine with ellipsis in the middle
}

export function formatPrice(
  price: number | string,
  opts: Intl.NumberFormatOptions = {},
) {
  return new Intl.NumberFormat("en-US", {
    currency: opts.currency ?? "USD",
    notation: opts.notation ?? "compact",
    style: opts.style ?? "currency",
    ...opts,
  }).format(Number(price));
}

export function formatNumber(
  number: number | string,
  opts: Intl.NumberFormatOptions = {},
) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: opts.maximumFractionDigits ?? 1,
    minimumFractionDigits: opts.minimumFractionDigits ?? 0,
    notation: opts.notation ?? "standard",
    ...opts,
  }).format(Number(number));
}

export function shortenHash(hash: string, charLength = 8) {
  if (!hash) return "—";
  return `${hash.slice(0, charLength)}…${hash.slice(-charLength)}`;
}
