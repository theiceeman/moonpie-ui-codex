export type WalletId =
  | "metamask"
  | "brave"
  | "okx"
  | "trust"
  | "uniswap"
  | "rabby"
  | "coinbase"
  | "walletconnect";

export type EthereumProvider = {
  request: (args: {
    method: string;
    params?: unknown[] | object;
  }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    listener: (...args: unknown[]) => void,
  ) => void;
  providers?: EthereumProvider[];
  isMetaMask?: boolean;
  isBraveWallet?: boolean;
  isOkxWallet?: boolean;
  isOKXWallet?: boolean;
  isTrust?: boolean;
  isTrustWallet?: boolean;
  isUniswapWallet?: boolean;
  isRabby?: boolean;
  isCoinbaseWallet?: boolean;
};

export type AnnouncedProvider = {
  info: { name: string; rdns: string; icon?: string; uuid: string };
  provider: EthereumProvider;
};

export type WalletCandidate = {
  id: WalletId;
  provider: EthereumProvider;
  icon?: string;
};

export const WALLET_OPTIONS: {
  id: WalletId;
  name: string;
  recommended?: boolean;
  installUrl: string;
  icon: string;
}[] = [
  {
    id: "okx",
    name: "OKX Wallet",
    recommended: true,
    installUrl: "https://web3.okx.com/download",
    icon: "/assets/wallet/okx.svg",
  },
  {
    id: "metamask",
    name: "MetaMask",
    installUrl: "https://metamask.io/download/",
    icon: "/assets/wallet/metamask.svg",
  },
  {
    id: "brave",
    name: "Brave Wallet",
    installUrl: "https://brave.com/wallet/",
    icon: "/assets/wallet/brave.svg",
  },
  {
    id: "trust",
    name: "Trust Wallet",
    installUrl: "https://trustwallet.com/download",
    icon: "/assets/wallet/trust.svg",
  },
  {
    id: "uniswap",
    name: "Uniswap Wallet",
    installUrl: "https://wallet.uniswap.org/",
    icon: "/assets/wallet/uniswap.svg",
  },
  {
    id: "rabby",
    name: "Rabby Wallet",
    installUrl: "https://rabby.io/",
    icon: "/assets/wallet/rabby.svg",
  },
  {
    id: "coinbase",
    name: "Coinbase Wallet",
    installUrl: "https://www.coinbase.com/wallet/downloads",
    icon: "/assets/wallet/coinbase.svg",
  },
  {
    id: "walletconnect",
    name: "WalletConnect",
    installUrl: "https://walletconnect.com/",
    icon: "/assets/wallet/walletconnect.svg",
  },
];

export function identifyWallet(
  provider: EthereumProvider,
  info?: Pick<AnnouncedProvider["info"], "name" | "rdns">,
): WalletId | undefined {
  const rdns = typeof info?.rdns === "string" ? info.rdns.toLowerCase() : "";
  const name = typeof info?.name === "string" ? info.name.toLowerCase() : "";
  // Some injected wallets advertise isMetaMask for compatibility. Match their
  // own identity first, then use MetaMask's flag only as a legacy fallback.
  if (
    rdns.includes("trustwallet") ||
    name.includes("trust wallet") ||
    provider.isTrust ||
    provider.isTrustWallet
  )
    return "trust";
  if (
    rdns.includes("uniswap") ||
    name.includes("uniswap") ||
    provider.isUniswapWallet
  )
    return "uniswap";
  if (rdns.includes("rabby") || name.includes("rabby") || provider.isRabby)
    return "rabby";
  if (
    rdns.includes("coinbase") ||
    name.includes("coinbase") ||
    provider.isCoinbaseWallet
  )
    return "coinbase";
  if (
    rdns.includes("okx") ||
    name.includes("okx") ||
    provider.isOkxWallet ||
    provider.isOKXWallet
  )
    return "okx";
  if (
    rdns.includes("brave") ||
    name.includes("brave") ||
    provider.isBraveWallet
  )
    return "brave";
  if (
    rdns.includes("metamask") ||
    name.includes("metamask") ||
    provider.isMetaMask
  )
    return "metamask";
  return undefined;
}

export function validAccount(value: unknown): value is string {
  return typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
}

export function firstAccount(value: unknown): string | undefined {
  return Array.isArray(value) && validAccount(value[0]) ? value[0] : undefined;
}

export function chainIdFromHex(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value))
    return undefined;
  const chainId = Number.parseInt(value, 16);
  return Number.isSafeInteger(chainId) && chainId > 0 ? chainId : undefined;
}

export function walletErrorMessage(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : undefined;
  if (code === 4001) return "Connection was cancelled in your wallet.";
  if (code === 4100) return "This wallet has not authorized MoonPie.";
  if (code === 4900 || code === 4901)
    return "Your wallet is disconnected from the network.";
  if (code === "wrong-chain")
    return "Your wallet has not switched to the selected testnet.";
  if (code === "wrong-account")
    return "The selected wallet account changed. Connect and review again.";
  if (code === "walletconnect-unavailable")
    return "WalletConnect is not configured for this network.";
  return "The wallet could not connect. Check the wallet and try again.";
}
