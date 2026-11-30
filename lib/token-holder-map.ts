import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import type { TokenChain } from "./token-chains.ts";

export type HolderMapRow = Readonly<{
  address: string;
  quantity: string;
  percentage: number;
  role?: string;
  creator?: true;
}>;

export type HolderBubble = HolderMapRow &
  Readonly<{ x: number; y: number; radius: number }>;

export const HOLDER_MAP_WIDTH = 720;
export const HOLDER_MAP_HEIGHT = 440;
const padding = 22;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

export type HolderTransferEvidence = Readonly<{
  id: string;
  from: string;
  to: string;
  quantity: string;
  provenance: "seeded" | "observed";
}>;
export type HolderTransferLink = Readonly<{
  id: string;
  from: string;
  to: string;
  quantity: string;
  count: number;
  seededCount: number;
  observedCount: number;
  system: boolean;
}>;

/** Only supplied direct transfers create edges. Shared pools never merge wallets. */
export function holderTransferLinks(
  nodes: readonly (HolderMapRow & { role: "wallet" | "curve" | "pool" })[],
  transfers: readonly HolderTransferEvidence[],
): Readonly<{ links: readonly HolderTransferLink[]; omitted: number }> {
  const addresses = new Map(
    nodes.map((node) => [node.address.toLowerCase(), node]),
  );
  const seen = new Set<string>();
  const grouped = new Map<
    string,
    {
      from: string;
      to: string;
      units: bigint;
      count: number;
      seededCount: number;
      observedCount: number;
      system: boolean;
    }
  >();
  let omitted = 0;
  for (const transfer of transfers) {
    const from = addresses.get(transfer.from.toLowerCase());
    const to = addresses.get(transfer.to.toLowerCase());
    const units = bridgeAmountToUnits(transfer.quantity, 18);
    if (
      !from ||
      !to ||
      from.address === to.address ||
      units === undefined ||
      units <= BigInt(0) ||
      !transfer.id ||
      seen.has(transfer.id) ||
      (transfer.provenance !== "seeded" && transfer.provenance !== "observed")
    ) {
      omitted++;
      continue;
    }
    seen.add(transfer.id);
    const id = `${from.address}>${to.address}`;
    const link = grouped.get(id) ?? {
      from: from.address,
      to: to.address,
      units: BigInt(0),
      count: 0,
      seededCount: 0,
      observedCount: 0,
      system: from.role !== "wallet" || to.role !== "wallet",
    };
    link.units += units;
    link.count++;
    if (transfer.provenance === "seeded") link.seededCount++;
    else link.observedCount++;
    grouped.set(id, link);
  }
  return Object.freeze({
    omitted,
    links: Object.freeze(
      [...grouped].map(([id, link]) =>
        Object.freeze({
          id,
          from: link.from,
          to: link.to,
          quantity: bridgeAmountFromUnits(link.units, 18),
          count: link.count,
          seededCount: link.seededCount,
          observedCount: link.observedCount,
          system: link.system,
        }),
      ),
    ),
  });
}

export function holderWalletGroups(
  nodes: readonly (HolderMapRow & { role: "wallet" | "curve" | "pool" })[],
  links: readonly HolderTransferLink[],
): readonly Readonly<{ addresses: readonly string[]; percentage: number }>[] {
  const wallets = new Map(
    nodes
      .filter((node) => node.role === "wallet")
      .map((node) => [node.address, node]),
  );
  const neighbors = new Map(
    [...wallets.keys()].map((address) => [address, new Set<string>()]),
  );
  for (const link of links) {
    if (!wallets.has(link.from) || !wallets.has(link.to)) continue;
    neighbors.get(link.from)?.add(link.to);
    neighbors.get(link.to)?.add(link.from);
  }
  const seen = new Set<string>();
  const groups = [];
  for (const address of wallets.keys()) {
    if (seen.has(address)) continue;
    const pending = [address];
    const members: string[] = [];
    while (pending.length) {
      const current = pending.pop();
      if (!current || seen.has(current)) continue;
      seen.add(current);
      members.push(current);
      pending.push(...(neighbors.get(current) ?? []));
    }
    if (members.length > 1)
      groups.push(
        Object.freeze({
          addresses: Object.freeze(members),
          percentage: members.reduce(
            (sum, member) => sum + (wallets.get(member)?.percentage ?? 0),
            0,
          ),
        }),
      );
  }
  return Object.freeze(groups);
}

/** Area, rather than radius, represents supply share. Position implies no transfers. */
export function holderBubbleLayout(
  rows: readonly HolderMapRow[],
): readonly HolderBubble[] | undefined {
  if (rows.length > 512) return;
  const seen = new Set<string>();
  let share = 0;
  for (const row of rows) {
    const address = row.address.toLowerCase();
    if (
      !/^0x[\da-f]{40}$/i.test(row.address) ||
      seen.has(address) ||
      !/^\d+(?:\.\d{1,18})?$/.test(row.quantity) ||
      !/[1-9]/.test(row.quantity) ||
      !Number.isFinite(row.percentage) ||
      row.percentage < 0 ||
      row.percentage > 100
    )
      return;
    seen.add(address);
    share += row.percentage;
  }
  if (share > 100.000001) return;
  const placed: HolderBubble[] = [];
  for (const row of [...rows].sort(
    (a, b) => b.percentage - a.percentage || a.address.localeCompare(b.address),
  )) {
    if (!row.percentage) continue;
    const radius = Math.sqrt(row.percentage) * 16;
    let found = false;
    for (let attempt = 0; attempt < 50_000; attempt++) {
      const distance = 4 * Math.sqrt(attempt);
      const angle = attempt * goldenAngle;
      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance * 0.68;
      if (
        placed.every((other) => {
          const dx = x - other.x;
          const dy = y - other.y;
          const separation = radius + other.radius + 7;
          return (
            Math.abs(dx) >= separation ||
            Math.abs(dy) >= separation ||
            dx * dx + dy * dy >= separation * separation
          );
        })
      ) {
        placed.push({ ...row, x, y, radius });
        found = true;
        break;
      }
    }
    if (!found) return;
  }
  if (!placed.length) return Object.freeze([]);
  const left = Math.min(...placed.map((node) => node.x - node.radius));
  const right = Math.max(...placed.map((node) => node.x + node.radius));
  const top = Math.min(...placed.map((node) => node.y - node.radius));
  const bottom = Math.max(...placed.map((node) => node.y + node.radius));
  const scale = Math.min(
    (HOLDER_MAP_WIDTH - padding * 2) / (right - left),
    (HOLDER_MAP_HEIGHT - padding * 2) / (bottom - top),
    1.5,
  );
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  return Object.freeze(
    placed.map((node) =>
      Object.freeze({
        ...node,
        x: HOLDER_MAP_WIDTH / 2 + (node.x - centerX) * scale,
        y: HOLDER_MAP_HEIGHT / 2 + (node.y - centerY) * scale,
        radius: node.radius * scale,
      }),
    ),
  );
}

/** Initial spatial groups follow direct wallet evidence; system nodes stay separate. */
export function holderGraphLayout(
  nodes: readonly (HolderMapRow & { role: "wallet" | "curve" | "pool" })[],
  links: readonly HolderTransferLink[],
): readonly HolderBubble[] | undefined {
  const base = holderBubbleLayout(nodes);
  if (!base?.length) return base;
  const byAddress = new Map(base.map((node) => [node.address, node]));
  const grouped = holderWalletGroups(nodes, links);
  const included = new Set(grouped.flatMap((group) => group.addresses));
  const members = [
    ...grouped.map((group) => group.addresses),
    ...nodes
      .filter((node) => node.role === "wallet" && !included.has(node.address))
      .map((node) => [node.address]),
  ];

  const shapes = members
    .map((addresses) => {
      const local =
        holderBubbleLayout(
          addresses
            .map((address) => byAddress.get(address))
            .filter((node): node is HolderBubble => Boolean(node)),
        ) ?? [];
      const scale = local.length
        ? (byAddress.get(local[0].address)?.radius ?? local[0].radius) /
          local[0].radius
        : 1;
      const bubbles = local.map((node) => ({
        ...node,
        x: (node.x - HOLDER_MAP_WIDTH / 2) * scale,
        y: (node.y - HOLDER_MAP_HEIGHT / 2) * scale,
        radius: node.radius * scale,
      }));
      return {
        id: [...addresses].sort()[0],
        bubbles,
        radius:
          Math.max(
            0,
            ...bubbles.map((node) => Math.hypot(node.x, node.y) + node.radius),
          ) + 10,
      };
    })
    .sort((a, b) => b.radius - a.radius || a.id.localeCompare(b.id));
  const placed: HolderBubble[] = [];
  const envelopes: { x: number; y: number; radius: number }[] = [];
  for (const group of shapes) {
    let center: { x: number; y: number } | undefined;
    for (let attempt = 0; attempt < 50000; attempt++) {
      const distance = 8 * Math.sqrt(attempt);
      const x = Math.cos(attempt * goldenAngle) * distance;
      const y = Math.sin(attempt * goldenAngle) * distance * 0.68;
      if (
        envelopes.every((other) => {
          const separation = other.radius + group.radius + 24;
          return (x - other.x) ** 2 + (y - other.y) ** 2 >= separation ** 2;
        })
      ) {
        center = { x, y };
        break;
      }
    }
    if (!center) return;
    envelopes.push({ ...center, radius: group.radius });
    placed.push(
      ...group.bubbles.map((node) => ({
        ...node,
        x: node.x + center.x,
        y: node.y + center.y,
      })),
    );
  }
  let right = Math.max(0, ...placed.map((node) => node.x + node.radius));
  for (const system of base.filter((node) => node.role !== "wallet")) {
    const x = placed.length ? right + system.radius + 60 : 0;
    placed.push({ ...system, x, y: 0 });
    right = x + system.radius;
  }
  return Object.freeze(placed.map((node) => Object.freeze(node)));
}

/** Provider URLs require verified onchain identity; demo display CAs never qualify. */
export function bubblemapsProviderLinks({
  chain,
  contractAddress,
  source,
  verifiedContract,
  partner,
}: {
  chain?: TokenChain;
  contractAddress?: string;
  source: "demo" | "onchain";
  verifiedContract?: boolean /** Set only after the provider has whitelisted the deployment's domain. */;
  partner?: Readonly<{ id: string; domainWhitelisted: boolean }>;
}): Readonly<{ publicHref: string; embedHref?: string }> | undefined {
  if (
    chain !== "bnb" ||
    source !== "onchain" ||
    verifiedContract !== true ||
    !contractAddress ||
    !/^0x[\da-f]{40}$/i.test(contractAddress) ||
    /^0x0{40}$/i.test(contractAddress)
  )
    return;
  const params = new URLSearchParams({
    address: contractAddress,
    chain: "bsc",
  });
  const publicHref = `https://v2.bubblemaps.io/map?${params}`;
  if (
    !partner?.domainWhitelisted ||
    !/^[\w-]{1,80}$/.test(partner.id) ||
    partner.id === "demo"
  )
    return Object.freeze({ publicHref });
  params.set("partnerId", partner.id);
  return Object.freeze({
    publicHref,
    embedHref: `https://iframe.bubblemaps.io/map?${params}`,
  });
}
