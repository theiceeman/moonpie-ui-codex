import { TESTNET_MARKETS } from "./testnet/config.ts";

export type BridgeTransactionReference = {
  network: "assetchain";
  environment: "mainnet" | "testnet";
  hash: string;
};

export function formatBridgeRecipient(address?: string): string {
  return address && /^0x[\da-f]{40}$/i.test(address)
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : "Wallet not connected";
}

/** Never infer a transaction or explorer environment from a wallet address. */
export function bridgeReceiptUrl(
  reference?: BridgeTransactionReference,
): string | undefined {
  if (
    !reference ||
    reference.network !== "assetchain" ||
    !/^0x[\da-f]{64}$/i.test(reference.hash)
  )
    return;
  const origin =
    reference.environment === "mainnet"
      ? "https://scan.assetchain.org"
      : reference.environment === "testnet"
        ? TESTNET_MARKETS.assetchain.explorer
        : undefined;
  return origin ? `${origin}/tx/${reference.hash}` : undefined;
}
