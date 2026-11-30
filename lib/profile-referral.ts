import { isDemoWalletAccount } from "./demo-wallet-identities.ts";

/** An illustrative preview code, never a service-issued referral entitlement. */
export const DEMO_PROFILE_REFERRAL_CODE = "MOONPIEDEMO";

/** V1 shares the app home URL with a ref query, never a wallet/profile path. */
export function profileReferralUrl(origin: string, code: string) {
  if (
    typeof origin !== "string" ||
    origin.length > 2048 ||
    typeof code !== "string" ||
    !code ||
    code.length > 256 ||
    code.trim() !== code ||
    [...code].some((character) => {
      const unit = character.charCodeAt(0);
      return unit < 0x20 || unit === 0x7f;
    })
  )
    return undefined;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return undefined;
  }
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (origin !== url.origin && origin !== `${url.origin}/`)
  )
    return undefined;
  url.searchParams.set("ref", code);
  return url.href;
}

/** Real/public profiles need their own trusted issued code; never use an address. */
export function demoProfileReferral({
  account,
  source,
  origin,
}: {
  account?: string;
  source: "demo" | "wallet" | "public";
  origin: string;
}): Readonly<{ code: string; url: string }> | undefined {
  if (
    source !== "demo" ||
    typeof account !== "string" ||
    !isDemoWalletAccount(account)
  )
    return undefined;
  const url = profileReferralUrl(origin, DEMO_PROFILE_REFERRAL_CODE);
  return url
    ? Object.freeze({ code: DEMO_PROFILE_REFERRAL_CODE, url })
    : undefined;
}
