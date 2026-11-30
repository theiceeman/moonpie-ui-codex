import type { ExecutionMode } from "../../lib/execution-context.ts";

/** Public editable drafts are separate from any reviewed or submitted authority. */
export function launchExecutionDraftScope(input: {
  mode: ExecutionMode;
  chain: string;
  chainId?: number;
  providerId?: string;
  account?: string;
  deployment?: string;
}) {
  if (input.mode === "demo") return undefined;
  return JSON.stringify([
    input.mode,
    input.chain,
    input.chainId ?? "disconnected",
    input.providerId ?? "unselected",
    input.account?.toLowerCase() ?? "disconnected",
    input.deployment?.toLowerCase() ?? "unconfigured",
  ]);
}

export function launchExecutionNotice(mode: ExecutionMode, _chain: string) {
  if (mode === "mainnet") return "Mainnet execution is disabled.";
  return undefined;
}

/** Only the previous anonymous Testnet form can follow a newly connected wallet. */
export function launchDraftSourceOnConnect(
  previous: string | undefined,
  current: Parameters<typeof launchExecutionDraftScope>[0],
) {
  if (current.mode !== "testnet" || !current.account) return;
  const anonymous = launchExecutionDraftScope({
    mode: current.mode,
    chain: current.chain,
    deployment: current.deployment,
  });
  if (previous === anonymous) return anonymous;
}
