const keyHeader = "X-MoonPie-Preview-Key";

/** Only explicit Testnet backend calls use this transport. Wallet and RPC fetches stay separate. */
export async function fetchTestnetBackend(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
) {
  if (typeof window !== "undefined")
    throw Error("The Testnet backend is server-only.");

  const previewOrigin = process.env.MOONPIE_TESTNET_PREVIEW_ORIGIN?.trim();
  if (!previewOrigin) return fetcher(url, init);

  const endpoint = new URL(previewOrigin);
  const target = new URL(url);
  const key = process.env.MOONPIE_TESTNET_PREVIEW_KEY;
  if (
    endpoint.protocol !== "https:" ||
    endpoint.href !== `${endpoint.origin}/` ||
    target.origin !== endpoint.origin ||
    target.username ||
    target.password ||
    !target.pathname.startsWith("/api/") ||
    !key ||
    !/^[\da-f]{64}$/.test(key)
  )
    throw Error("The protected Testnet backend is not configured.");

  const headers = new Headers(init.headers);
  headers.set(keyHeader, key);
  if (endpoint.hostname.endsWith(".ngrok-free.dev"))
    headers.set("ngrok-skip-browser-warning", "1");
  const response = await fetcher(url, {
    ...init,
    headers,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
  // Transport authentication must never be interpreted as an expired wallet session.
  if (response.headers.get("X-MoonPie-Preview-Denied") === "1")
    throw Error("The protected Testnet backend is unavailable.");
  return response;
}
