import { TESTNET_MARKETS } from "../testnet/config.ts";

import {
  chainIdFromHex,
  type EthereumProvider,
  firstAccount,
} from "./provider.ts";

export type WalletNetwork = Readonly<{
  id: number;
  chainId: string;
  chainName: string;
  nativeCurrency: Readonly<{ name: string; symbol: string; decimals: number }>;
  rpcUrls: readonly string[];
  blockExplorerUrls: readonly string[];
  configurationError?: string;
}>;

export type WalletConnectionStep =
  | "requesting-accounts"
  | "switching-network"
  | "adding-network"
  | "checking-connection";

// Official network metadata; this is wallet configuration, not a deployment gate.
// https://docs.assetchain.org/tools/rpc
// https://docs.bnbchain.org/bnb-smart-chain/developers/wallet-configuration/
function configuredNetwork(chain: "assetchain" | "bnb"): WalletNetwork {
  const config = TESTNET_MARKETS[chain];
  return Object.freeze({
    id: config.chainId,
    chainId: `0x${config.chainId.toString(16)}`,
    chainName: config.chainName,
    nativeCurrency: Object.freeze({
      name: config.nativeName,
      symbol: config.nativeSymbol,
      decimals: config.nativeDecimals,
    }),
    rpcUrls: Object.freeze(config.rpc ? [config.rpc] : []),
    blockExplorerUrls: Object.freeze(config.explorer ? [config.explorer] : []),
    ...(config.configurationError
      ? { configurationError: config.configurationError }
      : {}),
  });
}
const ASSET_TESTNET = configuredNetwork("assetchain");
const BNB_TESTNET = configuredNetwork("bnb");

/** All-networks discovery uses Asset Chain as the Launchpad connection default. */
export function testnetWalletNetwork(chain: "all" | "assetchain" | "bnb") {
  return chain === "bnb" ? BNB_TESTNET : ASSET_TESTNET;
}

export class WalletConnectionError extends Error {
  readonly code:
    | "stale"
    | "wrong-chain"
    | "wrong-account"
    | "no-account"
    | "unconfigured";
  constructor(code: WalletConnectionError["code"], message: string) {
    super(message);
    this.name = "WalletConnectionError";
    this.code = code;
  }
}

function assertCurrent(isCurrent?: () => boolean) {
  if (isCurrent && !isCurrent())
    throw new WalletConnectionError("stale", "wallet-request-cancelled");
}
function requestCode(error: unknown): number | undefined {
  try {
    if (error && typeof error === "object" && "code" in error)
      return typeof error.code === "number" ? error.code : undefined;
  } catch {}
  return undefined;
}

/** Only call after an explicit Connect/Switch action; wallet approval is required. */
export async function connectSelectedWallet({
  provider,
  network,
  isCurrent,
  onStep,
}: {
  provider: EthereumProvider;
  network?: WalletNetwork;
  isCurrent?: () => boolean;
  onStep?: (step: WalletConnectionStep) => void;
}): Promise<{ address: string; chainId: number }> {
  assertCurrent(isCurrent);
  if (network?.configurationError)
    throw new WalletConnectionError("unconfigured", network.configurationError);
  onStep?.("requesting-accounts");
  const account = firstAccount(
    await provider.request({ method: "eth_requestAccounts" }),
  );
  assertCurrent(isCurrent);
  if (!account)
    throw new WalletConnectionError("no-account", "wallet-no-account");
  onStep?.("checking-connection");
  let chainId = chainIdFromHex(
    await provider.request({ method: "eth_chainId" }),
  );
  assertCurrent(isCurrent);
  if (network && chainId !== network.id) {
    onStep?.("switching-network");
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: network.chainId }],
      });
    } catch (error) {
      assertCurrent(isCurrent);
      // A rejection or provider failure must never cause an add-network request.
      if (requestCode(error) !== 4902) throw error;
      const {
        id: _id,
        configurationError: _configurationError,
        ...parameters
      } = network;
      onStep?.("adding-network");
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [parameters],
      });
      assertCurrent(isCurrent);
      // Adding a chain need not select it (EIP-3085); explicitly switch afterwards.
      onStep?.("switching-network");
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: network.chainId }],
      });
    }
    assertCurrent(isCurrent);
    onStep?.("checking-connection");
    chainId = chainIdFromHex(await provider.request({ method: "eth_chainId" }));
    assertCurrent(isCurrent);
    if (chainId !== network.id)
      throw new WalletConnectionError(
        "wrong-chain",
        "Your wallet has not switched to the selected testnet.",
      );
  }
  if (!chainId)
    throw new WalletConnectionError(
      "wrong-chain",
      "Your wallet did not return a valid network.",
    );
  const finalAccount = firstAccount(
    await provider.request({ method: "eth_accounts" }),
  );
  assertCurrent(isCurrent);
  if (!finalAccount || finalAccount.toLowerCase() !== account.toLowerCase())
    throw new WalletConnectionError(
      "wrong-account",
      "The selected wallet account changed. Connect and review again.",
    );
  // Reading accounts may race a chainChanged event; verify once more before commit.
  const finalChain = chainIdFromHex(
    await provider.request({ method: "eth_chainId" }),
  );
  assertCurrent(isCurrent);
  if (finalChain !== chainId || (network && finalChain !== network.id))
    throw new WalletConnectionError(
      "wrong-chain",
      "The wallet network changed. Connect and review again.",
    );
  return { address: finalAccount, chainId: finalChain };
}
