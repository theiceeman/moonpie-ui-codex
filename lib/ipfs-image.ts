/** Recover the same legacy artwork through Pinata's public gateway. */
export function legacyIpfsImageFallback(source?: string): string | undefined {
  if (!source) return;
  try {
    const url = new URL(source);
    if (
      url.origin !== "https://green-keen-scallop-730.mypinata.cloud" ||
      url.username ||
      url.password
    )
      return;
    const path =
      /^\/ipfs\/(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,120})$/.exec(
        url.pathname,
      );
    if (path) return `https://gateway.pinata.cloud/ipfs/${path[1]}`;
  } catch {
    // The normal image source can be a relative URL or a local preview.
  }
}
