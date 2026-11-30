export type BridgeNetworkId =
  | "ethereum"
  | "base"
  | "arbitrum"
  | "bnb"
  | "bitlayer"
  | "assetchain";

export type BridgeNetwork = {
  id: BridgeNetworkId;
  name: string;
  icon: string;
};

export type BridgeSource = BridgeNetwork & { tokens: readonly string[] };

/** Documentation-supported routes. Quotes and execution require the bridge service. */
export const BRIDGE_SOURCES: readonly BridgeSource[] = [
  {
    id: "ethereum",
    name: "Ethereum",
    icon: "/assets/bridge/networks/ethereum.svg",
    tokens: ["USDC", "USDT", "WETH", "WBTC"],
  },
  {
    id: "base",
    name: "Base",
    icon: "/assets/bridge/networks/base.svg",
    tokens: ["USDC"],
  },
  {
    id: "arbitrum",
    name: "Arbitrum",
    icon: "/assets/bridge/networks/arbitrum.svg",
    tokens: ["USDT", "xRWA"],
  },
  {
    id: "bnb",
    name: "BNB Chain",
    icon: "/assets/bridge/networks/bnb.svg",
    tokens: ["USDT"],
  },
  {
    id: "bitlayer",
    name: "Bitlayer",
    icon: "/assets/bridge/networks/bitlayer.svg",
    tokens: ["BTC"],
  },
];

export const BRIDGE_DESTINATION: BridgeNetwork = {
  id: "assetchain",
  name: "Asset Chain",
  icon: "/assets/bridge/networks/assetchain.svg",
};

export const BRIDGE_NETWORKS: readonly BridgeNetwork[] = [
  ...BRIDGE_SOURCES,
  BRIDGE_DESTINATION,
];
