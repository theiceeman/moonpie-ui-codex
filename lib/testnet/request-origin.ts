/** Next's internal URL can use the upstream port; the gateway preserves the public Host. */
export function hasMatchingRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const source = new URL(origin);
    if (
      !/^https?:$/.test(source.protocol) ||
      source.username ||
      source.password ||
      source.pathname !== "/" ||
      source.search ||
      source.hash
    )
      return false;
    const destination = new URL(request.url);
    const publicHost = request.headers.get("host") ?? destination.host;
    const forwardedProtocol = request.headers.get("x-forwarded-proto");
    const protocol =
      forwardedProtocol === "http" || forwardedProtocol === "https"
        ? `${forwardedProtocol}:`
        : destination.protocol;
    return (
      source.protocol === protocol &&
      source.host.toLowerCase() === publicHost.toLowerCase()
    );
  } catch {
    return false;
  }
}
