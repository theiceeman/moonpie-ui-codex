import { TESTNET_MARKETS } from "./testnet/config.ts";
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

/** An explicitly selected environment's address link; All never chooses one implicitly. */
export function profileWalletExplorerHref({
  address,
  chain,
  testnet = false,
}: {
  address?: string;
  chain: TokenChainFilter;
  testnet?: boolean;
}): string | undefined {
  if (
    typeof address !== "string" ||
    !/^0x[0-9a-fA-F]{40}$/.test(address) ||
    (chain !== "assetchain" && chain !== "bnb")
  )
    return undefined;
  const origin = testnet
    ? TESTNET_MARKETS[chain].explorer
    : mainnetExplorerOrigins[chain];
  return origin ? `${origin}/address/${address}` : undefined;
}
