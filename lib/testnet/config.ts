/** Public identity constraints; missing configuration never selects another environment. */
export const TESTNET_CHAIN_IDS = Object.freeze({
  assetchain: 42421,
  bnb: 97,
} as const);
type Chain = keyof typeof TESTNET_CHAIN_IDS;
export const LEGACY_TESTNET_CONTRACT_VERSION = "v0.0.9";

/** Verified Testnet deployments for the protected curve calls. */
export const TESTNET_PROTECTED_DEPLOYMENTS = Object.freeze({
  assetchain: Object.freeze({
    chainId: TESTNET_CHAIN_IDS.assetchain,
    factory: "0xCEEBA77dC07a1FF3ccFefd9B0d188b5451a65901",
    implementation: "0x655f4cf82dbae8244e444accd213a406494c177c",
    tokenImplementation: "0xa9c009c1e66197bb167497e2915959190d80cff0",
    payment: "0xec848af125c0c72fe7c1a01dc1257b2ff0dd1245",
    positionManager: "0x7ea8e1240762ac24a599ab4ed86e39f989bc78a9",
  }),
  bnb: Object.freeze({
    chainId: TESTNET_CHAIN_IDS.bnb,
    factory: "0x17B14CE574A387221A5260A0C82Cd198Fb95aAb7",
    implementation: "0x4537cfc3c6531f785cad04bdfcdfeef2cfd58805",
    tokenImplementation: "0x6b17b2b678e7935b740e203fc8a3344e36f320c4",
    payment: "0x0a0412476ad5959eb22d6a432fc60717c409fa28",
    positionManager: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
  }),
});

type Environment = Readonly<Record<string, string | undefined>>;
export type TestnetNetworkConfiguration = Readonly<{
  apiChain: "ASSETCHAIN" | "BSC";
  chainId: 42421 | 97;
  chainName: string;
  nativeName: string;
  nativeSymbol: string;
  nativeDecimals: number;
  rpc: string;
  explorer: string;
  factory: string;
  implementation: string;
  payment: string;
  tokenImplementation: string;
  oracle: string;
  dexFactory: string;
  positionManager: string;
  swapRouter: string;
  quoter: string;
  bridgedXrwa: string;
  configurationError?: string;
}>;
type LegacyTestnetFactoryProfile = TestnetNetworkConfiguration &
  Readonly<{
    profileId: "legacy-v0.0.9";
    contractVersion: typeof LEGACY_TESTNET_CONTRACT_VERSION;
    status: "active";
  }>;
type ProtectedTestnetFactoryProfile = TestnetNetworkConfiguration &
  Readonly<{
    profileId: "protected-v1";
    contractVersion?: undefined;
    status: "active";
  }>;
export type ActiveTestnetFactoryProfile =
  | LegacyTestnetFactoryProfile
  | ProtectedTestnetFactoryProfile;
function https(value: string | undefined, originOnly = false) {
  if (!value?.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.hash)
      return "";
    if (originOnly && (url.pathname !== "/" || url.search)) return "";
    return originOnly ? url.origin : url.href.replace(/\/$/, "");
  } catch {
    return "";
  }
}
function address(value: string | undefined) {
  const text = value?.trim() ?? "";
  return /^0x[\da-f]{40}$/i.test(text) && !/^0x0{40}$/i.test(text) ? text : "";
}
function label(value: string | undefined, maximum = 64) {
  const text = value?.trim() ?? "";
  return text.length <= maximum &&
    !Array.from(text).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
    ? text
    : "";
}
/** Pure parser: browser values are public deployment metadata, never credentials. */
export function parseTestnetNetworkConfiguration(
  chain: Chain,
  env: Environment,
): LegacyTestnetFactoryProfile {
  const prefix =
    "NEXT_PUBLIC_MOONPIE_" +
    (chain === "assetchain" ? "ASSET" : "BSC") +
    "_TESTNET_";
  const read = (key: string) => env[prefix + key];
  const chainId = TESTNET_CHAIN_IDS[chain];
  const result = {
    profileId: "legacy-v0.0.9" as const,
    contractVersion: LEGACY_TESTNET_CONTRACT_VERSION,
    status: "active" as const,
    apiChain:
      chain === "assetchain" ? ("ASSETCHAIN" as const) : ("BSC" as const),
    chainId,
    chainName: label(read("NETWORK_NAME")),
    nativeName: label(read("NATIVE_NAME")),
    nativeSymbol: label(read("NATIVE_SYMBOL"), 11),
    nativeDecimals: read("NATIVE_DECIMALS") === "18" ? 18 : 0,
    rpc: https(read("RPC_URL")),
    explorer: https(read("EXPLORER_URL"), true),
    factory: address(read("FACTORY")),
    implementation: address(read("EXCHANGE_IMPLEMENTATION")),
    payment: address(read("PAYMENT_TOKEN")),
    tokenImplementation: address(read("TOKEN_IMPLEMENTATION")),
    oracle: address(read("ORACLE")),
    dexFactory: address(read("DEX_FACTORY")),
    positionManager: address(read("POSITION_MANAGER")),
    swapRouter: address(read("SWAP_ROUTER")),
    quoter: address(read("QUOTER")),
    bridgedXrwa: address(read("BRIDGED_XRWA_TOKEN")),
  } satisfies Omit<LegacyTestnetFactoryProfile, "configurationError">;
  const required = [
    result.chainName,
    result.nativeName,
    result.nativeSymbol,
    result.nativeDecimals,
    result.rpc,
    result.explorer,
    result.factory,
    result.implementation,
    result.payment,
  ];
  if (chain === "assetchain")
    required.push(
      result.tokenImplementation,
      result.oracle,
      result.dexFactory,
      result.positionManager,
    );
  const invalidOptional =
    read("BRIDGED_XRWA_TOKEN")?.trim() && !result.bridgedXrwa;
  const usesProtectedDeployment = Object.values(
    TESTNET_PROTECTED_DEPLOYMENTS,
  ).some(
    (candidate) =>
      result.factory.toLowerCase() === candidate.factory.toLowerCase() ||
      result.implementation.toLowerCase() === candidate.implementation,
  );
  const valid =
    read("CHAIN_ID") === String(chainId) &&
    required.every(Boolean) &&
    !invalidOptional &&
    !usesProtectedDeployment;
  return Object.freeze({
    ...result,
    ...(!valid
      ? {
          configurationError:
            "The " +
            (chain === "assetchain" ? "Asset Chain" : "BNB Chain") +
            " testnet configuration is unavailable. Check .env.local.",
        }
      : {}),
  });
}
// Explicit static accesses are required for Next.js to inline public browser values.
const publicEnvironment: Environment = {
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_CHAIN_ID:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_CHAIN_ID,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_NETWORK_NAME:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_NETWORK_NAME,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_RPC_URL:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_RPC_URL,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_EXPLORER_URL:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_EXPLORER_URL,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_NATIVE_NAME:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_NATIVE_NAME,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_NATIVE_SYMBOL:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_NATIVE_SYMBOL,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_NATIVE_DECIMALS:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_NATIVE_DECIMALS,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_FACTORY:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_FACTORY,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_PAYMENT_TOKEN:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_PAYMENT_TOKEN,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_EXCHANGE_IMPLEMENTATION:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_EXCHANGE_IMPLEMENTATION,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_TOKEN_IMPLEMENTATION:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_TOKEN_IMPLEMENTATION,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_ORACLE:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_ORACLE,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_DEX_FACTORY:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_DEX_FACTORY,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_POSITION_MANAGER:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_POSITION_MANAGER,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_BRIDGED_XRWA_TOKEN:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_BRIDGED_XRWA_TOKEN,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_SWAP_ROUTER:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_SWAP_ROUTER,
  NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_QUOTER:
    process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_QUOTER,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_CHAIN_ID:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_CHAIN_ID,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_NETWORK_NAME:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_NETWORK_NAME,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_RPC_URL:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_RPC_URL,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_EXPLORER_URL:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_EXPLORER_URL,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_NATIVE_NAME:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_NATIVE_NAME,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_NATIVE_SYMBOL:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_NATIVE_SYMBOL,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_NATIVE_DECIMALS:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_NATIVE_DECIMALS,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_FACTORY:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_FACTORY,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_PAYMENT_TOKEN:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_PAYMENT_TOKEN,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_EXCHANGE_IMPLEMENTATION:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_EXCHANGE_IMPLEMENTATION,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_SWAP_ROUTER:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_SWAP_ROUTER,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_QUOTER:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_QUOTER,
  NEXT_PUBLIC_MOONPIE_BSC_TESTNET_DEX_FACTORY:
    process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_DEX_FACTORY,
};
export const TESTNET_MARKETS = Object.freeze({
  assetchain: parseTestnetNetworkConfiguration("assetchain", publicEnvironment),
  bnb: parseTestnetNetworkConfiguration("bnb", publicEnvironment),
});
export function requireTestnetNetwork(
  chain: Chain,
): LegacyTestnetFactoryProfile {
  const config = TESTNET_MARKETS[chain];
  if (!config || config.configurationError)
    throw Error(config?.configurationError ?? "Unsupported testnet.");
  return config;
}

const protectedDeploymentEnvironment = {
  assetchain: {
    factory: process.env.NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_PROTECTED_FACTORY,
    implementation:
      process.env
        .NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_PROTECTED_EXCHANGE_IMPLEMENTATION,
    tokenImplementation:
      process.env
        .NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_PROTECTED_TOKEN_IMPLEMENTATION,
  },
  bnb: {
    factory: process.env.NEXT_PUBLIC_MOONPIE_BSC_TESTNET_PROTECTED_FACTORY,
    implementation:
      process.env
        .NEXT_PUBLIC_MOONPIE_BSC_TESTNET_PROTECTED_EXCHANGE_IMPLEMENTATION,
    tokenImplementation:
      process.env
        .NEXT_PUBLIC_MOONPIE_BSC_TESTNET_PROTECTED_TOKEN_IMPLEMENTATION,
  },
} as const;

function protectedTestnetProfile(
  chain: Chain,
): ProtectedTestnetFactoryProfile | undefined {
  const legacy = requireTestnetNetwork(chain);
  const deployment = TESTNET_PROTECTED_DEPLOYMENTS[chain];
  const settings = protectedDeploymentEnvironment[chain];
  const { factory, implementation, tokenImplementation } = settings;
  if (
    address(factory).toLowerCase() !== deployment.factory.toLowerCase() ||
    address(implementation).toLowerCase() !== deployment.implementation ||
    address(tokenImplementation).toLowerCase() !==
      deployment.tokenImplementation ||
    legacy.payment.toLowerCase() !== deployment.payment
  )
    return undefined;
  return Object.freeze({
    ...legacy,
    ...deployment,
    profileId: "protected-v1",
    contractVersion: undefined,
  });
}

export function testnetFactoryProfiles(
  chain: Chain,
): readonly ActiveTestnetFactoryProfile[] {
  const legacy = requireTestnetNetwork(chain);
  const protectedProfile = protectedTestnetProfile(chain);
  return protectedProfile ? [legacy, protectedProfile] : [legacy];
}

export function requireTestnetCreationProfile(
  chain: Chain,
): ProtectedTestnetFactoryProfile {
  const profile = protectedTestnetProfile(chain);
  if (!profile) throw Error("The protected testnet factory is not configured.");
  return profile;
}

export class TestnetFactoryProfileMismatchError extends Error {
  constructor() {
    super("The original testnet factory is unavailable.");
  }
}

/** Resolve active execution only, optionally bound to the original receipt factory. */
export function requireTestnetFactoryProfile(
  chain: Chain,
  expectedFactory?: string,
): ActiveTestnetFactoryProfile {
  if (expectedFactory === undefined) return requireTestnetNetwork(chain);
  const profile = testnetFactoryProfiles(chain).find(
    ({ factory }) => factory.toLowerCase() === expectedFactory.toLowerCase(),
  );
  if (!profile) throw new TestnetFactoryProfileMismatchError();
  return profile;
}

/** The token provider supplies the factory after verifying the market onchain. */
export function supportsProtectedTestnetCurve(
  chain: Chain | undefined,
  factory?: string,
) {
  if (!chain || !factory) return false;
  try {
    return (
      requireTestnetFactoryProfile(chain, factory).profileId === "protected-v1"
    );
  } catch {
    return false;
  }
}

function configuredTestnetOrigin(value: string | undefined) {
  const configured = value?.trim();
  const secureOrigin = https(configured, true);
  if (secureOrigin) return secureOrigin;
  // The isolated Testnet API can use loopback HTTP on the development machine.
  if (
    !process.env.NETLIFY &&
    configured &&
    /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/?$/.test(configured)
  ) {
    try {
      return new URL(configured).origin;
    } catch {
      // Invalid ports are rejected by URL.
    }
  }
  return "";
}

/** Server-only env value: never a public host, request-supplied origin or production fallback. */
export const TESTNET_API_ORIGIN =
  typeof window === "undefined"
    ? configuredTestnetOrigin(process.env.MOONPIE_TESTNET_API_ORIGIN)
    : "";
export function requireTestnetApiOrigin() {
  if (typeof window !== "undefined" || !TESTNET_API_ORIGIN)
    throw Error("The testnet data service is not configured.");
  return TESTNET_API_ORIGIN;
}

/** Public indexed reads can use a separate service from wallet and metadata writes. */
export function requireTestnetIndexerOrigin() {
  if (typeof window !== "undefined")
    throw Error("The testnet indexer is not configured.");
  const configured = process.env.MOONPIE_TESTNET_INDEXER_ORIGIN?.trim();
  if (!configured) return requireTestnetApiOrigin();

  const origin = configuredTestnetOrigin(configured);
  if (origin) return origin;
  throw Error("The testnet indexer is not configured.");
}
