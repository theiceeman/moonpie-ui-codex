import type { TokenChain, TokenChainFilter } from "./token-chains.ts";

// Public discovery's named chains are mainnets. Keep these address destinations
// independent from a wallet's current network and transaction receipt settings.
// Verified against https://docs.assetchain.org/tools/rpc and
// https://docs.bnbchain.org/bnb-smart-chain/developers/wallet-configuration/.
const mainnetExplorerOrigins: Readonly<Record<TokenChain, string>> =
  Object.freeze({
    assetchain: "https://scan.assetchain.org",
    bnb: "https://bscscan.com",
  });

/** A selected-mainnet address link; All never silently chooses an explorer. */
export function profileWalletExplorerHref({
  address,
  chain,
}: {
  address?: string;
  chain: TokenChainFilter;
}): string | undefined {
  if (
    typeof address !== "string" ||
    !/^0x[0-9a-fA-F]{40}$/.test(address) ||
    (chain !== "assetchain" && chain !== "bnb")
  )
    return undefined;
  return `${mainnetExplorerOrigins[chain]}/address/${address}`;
}
