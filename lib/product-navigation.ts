export function isCrossProductPath(pathname: string): boolean {
  return /^\/(?:swap|bridge)(?:[/?#]|$)/.test(pathname);
}

/** Other products own their own Next router and require a complete document hop. */
export function crossProductHref(
  destination: string,
  workspaceUrl = process.env.NEXT_PUBLIC_WORKSPACE_URL,
): string | undefined {
  if (!isCrossProductPath(destination)) return;
  if (!workspaceUrl) return destination;
  try {
    const workspace = new URL(workspaceUrl);
    if (
      !/^https?:$/.test(workspace.protocol) ||
      workspace.username ||
      workspace.password
    )
      return destination;
    return new URL(destination, workspace.origin).href;
  } catch {
    return destination;
  }
}
