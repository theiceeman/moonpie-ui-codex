import { accountDisplay } from "./account-display.ts";
import {
  defaultProfileName,
  defaultPublicCreatorName,
} from "./profile-default-name.ts";

/** Presentation only: never changes the raw copy/route identity or saves a name. */
export function creatorPresentation({
  address,
  source,
  trustedDisplayName,
}: {
  address: string;
  source: "demo" | "public" | "wallet";
  trustedDisplayName?: string;
}) {
  const fallback =
    source === "public"
      ? defaultPublicCreatorName(address)
      : defaultProfileName(address);
  return accountDisplay(address, trustedDisplayName?.trim() || fallback);
}
