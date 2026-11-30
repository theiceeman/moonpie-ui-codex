import { Tokens } from "../constants/index.ts";
import type { Token } from "../constants/types.ts";
import {
  createMarketPool,
  MARKET_SUPPLY_UNITS,
  MARKET_TOKEN_SUPPLY,
  type MarketPool,
  marketBaselineCap,
  marketPoolCap,
} from "../features/demo/market-economics-demo.ts";
import { sampleTokenMovement } from "../features/explore/token-history-demo.ts";
import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import { DEMO_TOKEN_SEEDS } from "./demo-token-seeds.ts";
import {
  DEMO_WALLET_ACCOUNTS,
  isDemoWalletAccount,
} from "./demo-wallet-identities.ts";
import { getTokenChain, tokenChainKey } from "./token-chains.ts";

export const DEMO_HOLDER_WALLET_COUNT = 80;
export const MAX_OBSERVED_HOLDER_TRANSFERS = 256;
const fixtureKeys = new Set(Tokens.map(tokenChainKey));
const addressPattern = /^0x[\da-f]{40}$/i;
// Canonical-fixture-owner seed policy: the final weighted wallet is an explicitly
// illustrative current creator holding. Its units and transfer evidence replace
// that same seed slot, never add supply or imply a launch allocation/on-chain fact.
// Malformed/unknown owners are not seeded as creators. Known sample-wallet
// holdings are allocated separately below from existing non-creator supply.
export const DEMO_HOLDER_CREATOR_SEED_SLOT = DEMO_HOLDER_WALLET_COUNT;
const fixtureCreators = new Map(
  Tokens.flatMap((token) => {
    const address = token.owner.toLowerCase();
    return addressPattern.test(address) &&
      address !== `0x${"0".repeat(40)}` &&
      !isDemoWalletAccount(address)
      ? [[tokenChainKey(token), address] as const]
      : [];
  }),
);
type HolderToken = Pick<
  Token,
  "id" | "chain" | "marketPreview" | "marketCap" | "bonded"
>;

export type DemoHolderNode = Readonly<{
  address: string;
  quantity: string;
  percentage: number;
  role: "wallet" | "curve" | "pool";
  /** Canonical fictional fixture creator; never an inferred wallet identity. */
  creator?: true;
}>;
export type DemoHolderTransfer = Readonly<{
  id: string;
  from: string;
  to: string;
  quantity: string;
  provenance: "seeded" | "observed";
  kind: "allocation" | "transfer" | "buy" | "sell";
  step?: number;
  createdAt?: number;
}>;
export type DemoHolderSnapshot = Readonly<{
  source: "demo";
  tokenKey: string;
  totalSupply: "1000000000";
  decimals: 18;
  revision: number;
  nodes: readonly DemoHolderNode[];
  transfers: readonly DemoHolderTransfer[];
  totalWalletCount: number;
  coverage: Readonly<{
    knownWalletCount: number;
    totalWalletCount: number;
    knownSupplyPercent: number;
    complete: boolean;
  }>;
  transferCoverage: Readonly<{
    seeded: boolean;
    observedCount: number;
    retainedObservedCount: number;
    observedFromStep?: number;
    observedThroughStep?: number;
    complete: boolean;
  }>;
}>;

/** Fictional stable actors; these are never identities discovered on a chain. */
export function demoTokenActorAddress(key: string, actor: number) {
  let seed = 2_166_136_261;
  for (const character of key)
    seed = Math.imul(seed ^ character.charCodeAt(0), 16_777_619) >>> 0;
  let words = "";
  for (let index = 0; index < 4; index++) {
    seed = Math.imul(seed ^ (actor * 17 + index), 16_777_619) >>> 0;
    words += seed.toString(16).padStart(8, "0");
  }
  return `0x0000${words}${actor.toString(16).padStart(4, "0")}`;
}

function approved(token: HolderToken) {
  return (
    fixtureKeys.has(tokenChainKey(token)) ||
    (getTokenChain(token) !== undefined &&
      /^demo-market-[1-9]\d*$/.test(token.id) &&
      Boolean(sampleTokenMovement(token)))
  );
}

function quantity(value: string) {
  return bridgeAmountToUnits(value, 18);
}

function share(units: bigint) {
  return (
    Number((units * BigInt(100_000_000)) / MARKET_SUPPLY_UNITS) / 1_000_000
  );
}

function actorIndex(key: string, address: string) {
  if (!addressPattern.test(address)) return;
  const sample = Object.values(DEMO_WALLET_ACCOUNTS).indexOf(
    address.toLowerCase(),
  );
  if (sample >= 0) return DEMO_HOLDER_WALLET_COUNT + 1 + sample;
  const creator = fixtureCreators.get(key);
  if (creator === address.toLowerCase()) return DEMO_HOLDER_CREATOR_SEED_SLOT;
  const index = Number.parseInt(address.slice(-4), 16);
  if (
    index > DEMO_HOLDER_WALLET_COUNT ||
    (creator && index === DEMO_HOLDER_CREATOR_SEED_SLOT) ||
    demoTokenActorAddress(key, index) !== address.toLowerCase()
  )
    return;
  return index;
}

function node(
  address: string,
  units: bigint,
  role: DemoHolderNode["role"],
  creator?: true,
) {
  return Object.freeze({
    address: address.toLowerCase(),
    quantity: bridgeAmountFromUnits(units, 18),
    percentage: share(units),
    role,
    ...(creator ? { creator } : {}),
  });
}

function seedWalletAddress(key: string, slot: number) {
  return slot === DEMO_HOLDER_CREATOR_SEED_SLOT
    ? (fixtureCreators.get(key) ?? demoTokenActorAddress(key, slot))
    : demoTokenActorAddress(key, slot);
}

function snapshot({
  tokenKey,
  nodes,
  transfers,
  revision,
}: {
  tokenKey: string;
  nodes: readonly DemoHolderNode[];
  transfers: readonly DemoHolderTransfer[];
  revision: number;
}): DemoHolderSnapshot {
  const sorted = [...nodes].filter(
    (row) => quantity(row.quantity) !== BigInt(0),
  );
  sorted.sort((left, right) => {
    const a = quantity(left.quantity) ?? BigInt(0);
    const b = quantity(right.quantity) ?? BigInt(0);
    return a === b ? left.address.localeCompare(right.address) : a > b ? -1 : 1;
  });
  const wallets = sorted.filter((row) => row.role === "wallet").length;
  const observed = transfers.filter(
    (transfer) => transfer.provenance === "observed",
  );
  return Object.freeze({
    source: "demo",
    tokenKey,
    totalSupply: MARKET_TOKEN_SUPPLY,
    decimals: 18,
    revision,
    nodes: Object.freeze(sorted),
    transfers: Object.freeze([...transfers]),
    totalWalletCount: wallets,
    coverage: Object.freeze({
      knownWalletCount: wallets,
      totalWalletCount: wallets,
      knownSupplyPercent: 100,
      complete: true,
    }),
    transferCoverage: Object.freeze({
      seeded: transfers.some((transfer) => transfer.provenance === "seeded"),
      observedCount: revision,
      retainedObservedCount: observed.length,
      observedFromStep: observed[0]?.step,
      observedThroughStep: observed.at(-1)?.step,
      complete: revision === observed.length,
    }),
  });
}

/** A full fictional opening allocation, not an inferred transfer history. */
export function createDemoHolderLedger(
  token: HolderToken,
  pool: MarketPool,
): DemoHolderSnapshot | undefined {
  if (!approved(token) || pool.trades !== 0) return;
  let reserve: bigint;
  try {
    reserve = BigInt(pool.tokenReserveUnits);
  } catch {
    return;
  }
  if (reserve <= BigInt(0) || reserve > MARKET_SUPPLY_UNITS) return;
  try {
    if (
      Math.abs(
        marketPoolCap(pool) -
          (token.marketPreview
            ? token.marketCap
            : marketBaselineCap(token.marketCap)),
      ) >= 0.02
    )
      return;
  } catch {
    return;
  }
  const key = tokenChainKey(token);
  const system = demoTokenActorAddress(key, 0);
  const nodes: DemoHolderNode[] = [
    node(system, reserve, pool.completed ? "pool" : "curve"),
  ];

  const transfers: DemoHolderTransfer[] = [];
  const remainder = MARKET_SUPPLY_UNITS - reserve;
  if (fixtureKeys.has(key) && remainder > BigInt(0)) {
    const weights = Array.from(
      { length: DEMO_HOLDER_WALLET_COUNT },
      (_, index) => BigInt(DEMO_HOLDER_WALLET_COUNT - index),
    );
    const totalWeight = weights.reduce(
      (sum, weight) => sum + weight,
      BigInt(0),
    );
    const amounts = weights.map((weight) => (remainder * weight) / totalWeight);
    let dust =
      remainder - amounts.reduce((sum, amount) => sum + amount, BigInt(0));
    for (let index = 0; dust > BigInt(0); index++, dust--) amounts[index]++;
    for (const [index, amount] of amounts.entries())
      nodes.push(
        node(
          seedWalletAddress(key, index + 1),
          amount,
          "wallet",
          index + 1 === DEMO_HOLDER_CREATOR_SEED_SLOT &&
            fixtureCreators.has(key)
            ? true
            : undefined,
        ),
      );
    // Eight explicit fictional allocation trees produce the opening balances.
    // They illustrate direct transfers, never an assertion of shared ownership.
    for (let start = 0; start < amounts.length; start += 10) {
      const hub = seedWalletAddress(key, start + 1);
      const group = amounts.slice(start, start + 10);
      transfers.push(
        Object.freeze({
          id: `${key}:seeded:allocation:${start}`,
          from: system,
          to: hub,
          quantity: bridgeAmountFromUnits(
            group.reduce((sum, value) => sum + value, BigInt(0)),
            18,
          ),
          provenance: "seeded",
          kind: "allocation",
        }),
      );
      for (let offset = 1; offset < group.length; offset++)
        transfers.push(
          Object.freeze({
            id: `${key}:seeded:transfer:${start + offset}`,
            from: hub,
            to: seedWalletAddress(key, start + offset + 1),
            quantity: bridgeAmountFromUnits(group[offset], 18),
            provenance: "seeded",
            kind: "transfer",
          }),
        );
    }
  } else if (remainder !== BigInt(0)) return;
  const sampleUnits = quantity(DEMO_TOKEN_SEEDS[key] ?? "0") ?? BigInt(0);
  if (
    sampleUnits > BigInt(0) &&
    nodes.some(
      (row) =>
        row.role === "wallet" &&
        !row.creator &&
        (quantity(row.quantity) ?? BigInt(0)) > sampleUnits * BigInt(3),
    )
  ) {
    const donorIndex = nodes.findIndex(
      (row) =>
        row.role === "wallet" &&
        !row.creator &&
        (quantity(row.quantity) ?? BigInt(0)) > sampleUnits * BigInt(3),
    );
    if (donorIndex < 0)
      throw new Error(
        "The sample wallet allocation exceeds the available seed supply.",
      );
    const donor = nodes[donorIndex];
    nodes[donorIndex] = node(
      donor.address,
      (quantity(donor.quantity) as bigint) - sampleUnits * BigInt(3),
      "wallet",
    );
    for (const address of Object.values(DEMO_WALLET_ACCOUNTS)) {
      nodes.push(node(address, sampleUnits, "wallet"));
      transfers.push(
        Object.freeze({
          id: `${key}:seeded:${address}`,
          from: donor.address,
          to: address,
          quantity: bridgeAmountFromUnits(sampleUnits, 18),
          provenance: "seeded",
          kind: "transfer",
        }),
      );
    }
  }
  return snapshot({ tokenKey: key, nodes, transfers, revision: 0 });
}

function validLedger(ledger: DemoHolderSnapshot) {
  if (
    ledger.source !== "demo" ||
    ledger.totalSupply !== MARKET_TOKEN_SUPPLY ||
    ledger.decimals !== 18 ||
    !Number.isSafeInteger(ledger.revision) ||
    ledger.revision < 0
  )
    return false;
  const addresses = new Set<string>();
  let total = BigInt(0);
  let systems = 0;
  let wallets = 0;
  for (const row of ledger.nodes) {
    const amount = quantity(row.quantity);
    const address = row.address.toLowerCase();
    if (
      !addressPattern.test(address) ||
      addresses.has(address) ||
      amount === undefined ||
      amount <= BigInt(0) ||
      !["wallet", "curve", "pool"].includes(row.role) ||
      row.creator !==
        (fixtureCreators.get(ledger.tokenKey) === address ? true : undefined) ||
      row.percentage !== share(amount) ||
      actorIndex(ledger.tokenKey, address) === undefined ||
      (row.role === "wallet") !== (actorIndex(ledger.tokenKey, address) !== 0)
    )
      return false;
    addresses.add(address);
    total += amount;
    if (row.role !== "wallet") systems++;
    else wallets++;
  }
  const ids = new Set<string>();
  let observed = 0;
  let seeded = 0;
  for (const transfer of ledger.transfers) {
    if (
      !transfer.id ||
      ids.has(transfer.id) ||
      !quantity(transfer.quantity) ||
      actorIndex(ledger.tokenKey, transfer.from) === undefined ||
      actorIndex(ledger.tokenKey, transfer.to) === undefined ||
      transfer.from === transfer.to
    )
      return false;
    ids.add(transfer.id);
    if (transfer.provenance === "observed") {
      observed++;
      if (
        !["buy", "sell"].includes(transfer.kind) ||
        !Number.isSafeInteger(transfer.step) ||
        (transfer.step ?? -1) < 0 ||
        !Number.isSafeInteger(transfer.createdAt) ||
        (transfer.createdAt ?? -1) < 0
      )
        return false;
    } else if (transfer.provenance === "seeded") {
      seeded++;
      if (
        !["allocation", "transfer"].includes(transfer.kind) ||
        transfer.step !== undefined ||
        transfer.createdAt !== undefined
      )
        return false;
    } else return false;
  }
  return (
    systems === 1 &&
    total === MARKET_SUPPLY_UNITS &&
    ledger.nodes.length <= DEMO_HOLDER_WALLET_COUNT + 4 &&
    seeded <= DEMO_HOLDER_WALLET_COUNT + 3 &&
    observed <= MAX_OBSERVED_HOLDER_TRANSFERS &&
    observed <= ledger.revision &&
    ledger.totalWalletCount === wallets &&
    ledger.coverage.knownWalletCount === wallets &&
    ledger.coverage.totalWalletCount === wallets &&
    ledger.coverage.complete &&
    ledger.coverage.knownSupplyPercent === 100 &&
    ledger.transferCoverage.observedCount === ledger.revision &&
    ledger.transferCoverage.retainedObservedCount === observed &&
    ledger.transferCoverage.seeded === seeded > 0 &&
    ledger.transferCoverage.complete === (observed === ledger.revision)
  );
}

/** Known snapshots only; missing observed history never becomes invented allocations. */
export function getDemoHolderGraph(
  token: HolderToken,
  pool?: MarketPool,
  ledger?: DemoHolderSnapshot,
): DemoHolderSnapshot | undefined {
  if (!approved(token)) return;
  if (ledger) {
    if (ledger.tokenKey !== tokenChainKey(token) || !validLedger(ledger))
      return;
    const system = ledger.nodes.find((row) => row.role !== "wallet");
    if (
      pool &&
      (quantity(system?.quantity ?? "")?.toString() !==
        pool.tokenReserveUnits ||
        pool.trades !== ledger.revision ||
        (system?.role === "pool") !== pool.completed)
    )
      return;
    return ledger;
  }
  return createDemoHolderLedger(
    token,
    pool ?? createMarketPool(token.marketCap, token.bonded),
  );
}

/** Apply a public or personal sample trade to the same exact reserve ledger. */
export function applyDemoHolderTrade(
  ledger: DemoHolderSnapshot,
  trade: {
    id: string;
    side: "buy" | "sell";
    actorAddress: string;
    quantity: string;
    step: number;
    createdAt: number;
    pool: MarketPool;
  },
): DemoHolderSnapshot {
  const amount = quantity(trade.quantity);
  const actor = trade.actorAddress.toLowerCase();
  const system = ledger.nodes.find((row) => row.role !== "wallet");
  if (
    !validLedger(ledger) ||
    !system ||
    !amount ||
    !actorIndex(ledger.tokenKey, actor) ||
    actor === fixtureCreators.get(ledger.tokenKey) ||
    actor === system.address ||
    !trade.id ||
    ledger.transfers.some((transfer) => transfer.id === trade.id) ||
    !Number.isSafeInteger(trade.step) ||
    trade.step < 0 ||
    !Number.isSafeInteger(trade.createdAt) ||
    trade.createdAt < 0 ||
    trade.pool.trades !== ledger.revision + 1 ||
    (trade.side !== "buy" && trade.side !== "sell")
  )
    throw new Error("The holder transfer context is invalid.");
  const wallet = ledger.nodes.find((row) => row.address === actor);
  const walletUnits = quantity(wallet?.quantity ?? "0") ?? BigInt(0);
  const poolUnits = quantity(system.quantity) as bigint;
  if ((trade.side === "buy" ? poolUnits : walletUnits) < amount)
    throw new Error("The holder cannot spend more tokens than it owns.");
  const nextPoolUnits =
    trade.side === "buy" ? poolUnits - amount : poolUnits + amount;
  if (
    nextPoolUnits.toString() !== trade.pool.tokenReserveUnits ||
    nextPoolUnits <= BigInt(0)
  )
    throw new Error("The holder transfer does not match the pool reserves.");
  const nextWalletUnits =
    trade.side === "buy" ? walletUnits + amount : walletUnits - amount;
  const nodes = ledger.nodes.filter(
    (row) => row.address !== system.address && row.address !== actor,
  );
  nodes.push(
    node(
      system.address,
      nextPoolUnits,
      trade.pool.completed ? "pool" : "curve",
    ),
  );
  if (nextWalletUnits > BigInt(0))
    nodes.push(node(actor, nextWalletUnits, "wallet"));
  const transfer = Object.freeze({
    id: trade.id,
    from: trade.side === "buy" ? system.address : actor,
    to: trade.side === "buy" ? actor : system.address,
    quantity: trade.quantity,
    provenance: "observed" as const,
    kind: trade.side,
    step: trade.step,
    createdAt: trade.createdAt,
  });
  const seeded = ledger.transfers.filter(
    (value) => value.provenance === "seeded",
  );
  const observed = [
    ...ledger.transfers.filter((value) => value.provenance === "observed"),
    transfer,
  ].slice(-MAX_OBSERVED_HOLDER_TRANSFERS);
  return snapshot({
    tokenKey: ledger.tokenKey,
    nodes,
    transfers: [...seeded, ...observed],
    revision: ledger.revision + 1,
  });
}

/** The largest funded public actor bounds sells; creator wallets are not simulated traders. */
export function demoHolderSeller(ledger: DemoHolderSnapshot, owner: string) {
  return ledger.nodes.find(
    (row) =>
      row.role === "wallet" &&
      !row.creator &&
      row.address !== owner.toLowerCase() &&
      !isDemoWalletAccount(row.address),
  );
}

/** Automated public buyers exclude the illustrative creator and private wallet. */
export function demoHolderBuyerAddress(
  ledger: DemoHolderSnapshot,
  sequence: number,
) {
  if (!Number.isSafeInteger(sequence) || sequence < 0 || !validLedger(ledger))
    throw new Error("The public holder buyer context is invalid.");
  const count = fixtureCreators.has(ledger.tokenKey)
    ? DEMO_HOLDER_WALLET_COUNT - 1
    : DEMO_HOLDER_WALLET_COUNT;
  return demoTokenActorAddress(ledger.tokenKey, 1 + (sequence % count));
}
