export const testnetTradePriceImpactWarningPct = 5;

export function classifyTestnetTradeRpcError(error: Record<string, unknown>) {
  const message = typeof error.message === "string" ? error.message : "";
  if (
    error.code === -32005 ||
    error.code === -32002 ||
    /rate limit|too many requests|timed? out|timeout|temporarily unavailable|header not found|block not found|missing trie node/i.test(
      message,
    )
  )
    return "unavailable";
  if (error.code === 3 || /\brevert(?:ed)?\b/i.test(message)) return "rejected";
  return "invalid";
}

/** Retry transient transport failures on read-only trade RPC calls. */
export async function fetchTestnetTradeRpc(
  fetcher: typeof fetch,
  rpc: string,
  body: string,
  signal: AbortSignal | undefined,
  timeout: number,
) {
  const bounded = AbortSignal.any([
    AbortSignal.timeout(timeout),
    ...(signal ? [signal] : []),
  ]);
  bounded.throwIfAborted();
  const request = () =>
    fetcher(rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: bounded,
    });
  try {
    const response = await request();
    if (
      response.status !== 408 &&
      response.status !== 429 &&
      response.status < 500
    )
      return response;
    void response.body?.cancel().catch(() => {});
  } catch (error) {
    if (!(error instanceof TypeError) || bounded.aborted) throw error;
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 250));
  bounded.throwIfAborted();
  return request();
}
