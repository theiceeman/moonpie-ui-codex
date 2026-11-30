import { bridgeAmountToUnits } from "./bridge-amount.ts";
import type { DemoHolderNode } from "./token-holder-ledger.ts";
import {
  type HolderTransferLink,
  holderWalletGroups,
} from "./token-holder-map.ts";

export type HolderMapViewOptions = Readonly<{
  minShareBps?: number;
  maxShareBps?: number;
  includeSystemNodes: boolean;
  includeSystemLinks: boolean;
  hiddenAddresses: ReadonlySet<string>;
}>;

export type HolderMapViewGroup = Readonly<{
  /** The lowest member address keeps the group stable across view filters. */
  id: string;
  addresses: readonly string[];
  percentage: number;
}>;

export type HolderMapView = Readonly<{
  nodes: readonly DemoHolderNode[];
  links: readonly HolderTransferLink[];
  hiddenNodes: readonly DemoHolderNode[];
  filteredNodes: readonly DemoHolderNode[];
  /** Full supplied wallet-transfer groups, independent of visibility options. */
  groups: readonly HolderMapViewGroup[];
  shownWalletCount: number;
  totalWalletCount: number;
  shownSupplyPercent: number;
  hiddenSupplyPercent: number;
  filteredSupplyPercent: number;
}>;

/** A percentage input with at most two decimal places, represented as basis points. */
export function parseHolderMapShare(value: string): number | undefined {
  if (typeof value !== "string") return;
  const units = bridgeAmountToUnits(value.trim(), 2);
  if (units === undefined || units > BigInt(10_000)) return;
  return Number(units);
}

function validBound(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 10_000;
}

/** Filtering only changes the view; balances and the supply denominator stay intact. */
export function deriveHolderMapView(
  snapshot: {
    totalSupply: string;
    decimals: number;
    nodes: readonly DemoHolderNode[];
    totalWalletCount: number;
  },
  links: readonly HolderTransferLink[],
  options: HolderMapViewOptions,
): HolderMapView | undefined {
  const minimum = options.minShareBps ?? 0;
  const maximum = options.maxShareBps ?? 10_000;
  if (!validBound(minimum) || !validBound(maximum) || minimum > maximum) return;
  const supply = bridgeAmountToUnits(snapshot.totalSupply, snapshot.decimals);
  if (supply === undefined || supply <= BigInt(0)) return;
  const balances = new Map<string, bigint>();
  let knownSupply = BigInt(0);
  for (const node of snapshot.nodes) {
    const address = node.address.toLowerCase();
    const amount = bridgeAmountToUnits(node.quantity, snapshot.decimals);
    if (amount === undefined || amount <= BigInt(0) || balances.has(address))
      return;
    balances.set(address, amount);
    knownSupply += amount;
  }
  if (knownSupply > supply) return;
  // Match the holder ledger's six-place percentage precision without rounding
  // a hidden or filtered balance upward, and never normalize a partial view.
  const percentage = (amount: bigint) =>
    Number((amount * BigInt(100_000_000)) / supply) / 1_000_000;
  const hidden = new Set(
    [...options.hiddenAddresses].map((address) => address.toLowerCase()),
  );
  const nodes: DemoHolderNode[] = [];
  const hiddenNodes: DemoHolderNode[] = [];
  const filteredNodes: DemoHolderNode[] = [];
  let shownSupply = BigInt(0);
  let hiddenSupply = BigInt(0);
  let filteredSupply = BigInt(0);
  for (const node of snapshot.nodes) {
    const address = node.address.toLowerCase();
    const amount = balances.get(address) ?? BigInt(0);
    if (hidden.has(address)) {
      hiddenNodes.push(node);
      hiddenSupply += amount;
    } else if (
      (!options.includeSystemNodes && node.role !== "wallet") ||
      amount * BigInt(10_000) < supply * BigInt(minimum) ||
      amount * BigInt(10_000) > supply * BigInt(maximum)
    ) {
      filteredNodes.push(node);
      filteredSupply += amount;
    } else {
      nodes.push(node);
      shownSupply += amount;
    }
  }
  const visible = new Map(
    nodes.map((node) => [node.address.toLowerCase(), node]),
  );
  const visibleLinks = links.filter((link) => {
    const from = visible.get(link.from.toLowerCase());
    const to = visible.get(link.to.toLowerCase());
    return (
      from &&
      to &&
      (options.includeSystemLinks ||
        (from.role === "wallet" && to.role === "wallet"))
    );
  });
  const groups = holderWalletGroups(snapshot.nodes, links)
    .map((group) => {
      const addresses = [...group.addresses].sort();
      return Object.freeze({
        id: addresses[0],
        addresses: Object.freeze(addresses),
        percentage: percentage(
          addresses.reduce(
            (sum, address) =>
              sum + (balances.get(address.toLowerCase()) ?? BigInt(0)),
            BigInt(0),
          ),
        ),
      });
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  return Object.freeze({
    nodes: Object.freeze(nodes),
    links: Object.freeze(visibleLinks),
    hiddenNodes: Object.freeze(hiddenNodes),
    filteredNodes: Object.freeze(filteredNodes),
    groups: Object.freeze(groups),
    shownWalletCount: nodes.filter((node) => node.role === "wallet").length,
    totalWalletCount: snapshot.totalWalletCount,
    shownSupplyPercent: percentage(shownSupply),
    hiddenSupplyPercent: percentage(hiddenSupply),
    filteredSupplyPercent: percentage(filteredSupply),
  });
}
