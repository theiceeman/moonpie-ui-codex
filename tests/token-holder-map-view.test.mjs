import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import { createMarketPool } from "../features/demo/market-economics-demo.ts";
import { bridgeAmountToUnits } from "../lib/bridge-amount.ts";
import { createDemoHolderLedger } from "../lib/token-holder-ledger.ts";
import { holderTransferLinks } from "../lib/token-holder-map.ts";
import {
  deriveHolderMapView,
  parseHolderMapShare,
} from "../lib/token-holder-map-view.ts";

const address = (id) => `0x${id.toString(16).padStart(40, "0")}`;
const unit = (quantity) => bridgeAmountToUnits(quantity, 18);
const supply = unit("1000000000");
const base = createDemoHolderLedger(
  Tokens[0],
  createMarketPool(Tokens[0].marketCap, Tokens[0].bonded),
);
const node = (id, quantity, role = "wallet") => ({
  address: address(id),
  quantity,
  percentage: Number((unit(quantity) * 100000000n) / supply) / 1000000,
  role,
});
const snapshotWith = (nodes) => {
  const walletCount = nodes.filter((row) => row.role === "wallet").length;
  const knownSupply = nodes.reduce((sum, row) => sum + unit(row.quantity), 0n);
  return {
    ...base,
    nodes,
    totalWalletCount: walletCount,
    coverage: {
      knownWalletCount: walletCount,
      totalWalletCount: walletCount,
      knownSupplyPercent: Number((knownSupply * 100000000n) / supply) / 1000000,
      complete: knownSupply === supply,
    },
  };
};
const nodes = [
  node(1, "100000000"),
  node(2, "200000000"),
  node(3, "50000000"),
  node(4, "650000000", "pool"),
];
const snapshot = snapshotWith(nodes);
const transfer = (id, from, to) => ({
  id,
  from: address(from),
  to: address(to),
  quantity: "1",
  provenance: "seeded",
});
const links = holderTransferLinks(nodes, [
  transfer("one", 1, 2),
  transfer("two", 2, 3),
  transfer("three", 4, 1),
  transfer("four", 4, 2),
]).links;
const options = {
  includeSystemNodes: true,
  includeSystemLinks: true,
  hiddenAddresses: new Set(),
};

test("share inputs parse exact basis points and reject invalid percentages", () => {
  for (const [value, result] of [
    ["0", 0],
    ["0.01", 1],
    ["12.35", 1235],
    [" 5.5 ", 550],
    ["100.00", 10000],
  ])
    assert.equal(parseHolderMapShare(value), result);
  for (const value of [
    "",
    " ",
    "1.",
    ".1",
    "-1",
    "+1",
    "1.001",
    "100.01",
    "101",
    "1e2",
    "NaN",
    "1,000",
    "1%",
  ])
    assert.equal(parseHolderMapShare(value), undefined);
});

test("inclusive range boundaries compare raw quantities instead of displayed rounding", () => {
  const precise = snapshotWith([
    node(1, "123499999.999999999999999999"),
    node(2, "123500000"),
    node(3, "123500000.000000000000000001"),
    node(4, "629500000", "curve"),
  ]);
  const equal = deriveHolderMapView(precise, [], {
    ...options,
    minShareBps: 1235,
    maxShareBps: 1235,
  });
  assert.deepEqual(
    equal.nodes.map((row) => row.address),
    [address(2)],
  );
  assert.equal(equal.shownSupplyPercent, 12.35);
  assert.equal(equal.filteredSupplyPercent, 87.65);
  const maximum = deriveHolderMapView(precise, [], {
    ...options,
    maxShareBps: 1235,
  });
  assert.deepEqual(
    maximum.nodes.map((row) => row.address),
    [address(1), address(2)],
  );
  const minimum = deriveHolderMapView(precise, [], {
    ...options,
    minShareBps: 1235,
  });
  assert.deepEqual(
    minimum.nodes.map((row) => row.address),
    [address(2), address(3), address(4)],
  );
});

test("invalid or reversed bounds do not silently apply a different filter", () => {
  for (const bounds of [
    { minShareBps: -1 },
    { maxShareBps: 10001 },
    { minShareBps: 0.1 },
    { maxShareBps: NaN },
    { minShareBps: Infinity },
    { minShareBps: 2000, maxShareBps: 1000 },
  ])
    assert.equal(
      deriveHolderMapView(snapshot, links, { ...options, ...bounds }),
      undefined,
    );
});

test("hidden, filtered and shown supply are disjoint without changing the ledger", () => {
  const original = structuredClone(snapshot);
  const hidden = new Set([address(1).toUpperCase(), address(99)]);
  const view = deriveHolderMapView(snapshot, links, {
    ...options,
    hiddenAddresses: hidden,
    minShareBps: 1500,
    includeSystemNodes: false,
  });
  assert.deepEqual(
    view.hiddenNodes.map((row) => row.address),
    [address(1)],
  );
  assert.deepEqual(
    view.filteredNodes.map((row) => row.address),
    [address(3), address(4)],
  );
  assert.deepEqual(
    view.nodes.map((row) => row.address),
    [address(2)],
  );
  assert.equal(view.shownSupplyPercent, 20);
  assert.equal(view.hiddenSupplyPercent, 10);
  assert.equal(view.filteredSupplyPercent, 70);
  assert.equal(view.shownWalletCount, 1);
  assert.equal(view.totalWalletCount, 3);
  assert.equal(view.links.length, 0);
  assert.deepEqual(snapshot, original);
  assert.equal(hidden.size, 2);
  assert.ok(Object.isFrozen(view) && Object.isFrozen(view.nodes));
  assert.ok(Object.isFrozen(view.hiddenNodes) && Object.isFrozen(view.links));
  assert.strictEqual(view.nodes[0], nodes[1]);
});

test("hiding a bridge wallet keeps full-data group identity and restore recovers the view", () => {
  const before = deriveHolderMapView(snapshot, links, options);
  const hidden = deriveHolderMapView(snapshot, links, {
    ...options,
    hiddenAddresses: new Set([address(2)]),
  });
  assert.deepEqual(before.groups, [
    {
      id: address(1),
      addresses: [address(1), address(2), address(3)],
      percentage: 35,
    },
  ]);
  assert.deepEqual(hidden.groups, before.groups);
  assert.deepEqual(
    hidden.links.map((link) => [link.from, link.to]),
    [[address(4), address(1)]],
  );
  assert.deepEqual(
    deriveHolderMapView(
      { ...snapshot, nodes: [...snapshot.nodes].reverse() },
      [...links].reverse(),
      options,
    ).groups,
    before.groups,
  );
  assert.deepEqual(deriveHolderMapView(snapshot, links, options), before);
  assert.ok(Object.isFrozen(before.groups[0].addresses));
});

test("pool transfer visibility never creates a wallet group or changes node balances", () => {
  const poolOnly = holderTransferLinks(nodes, [
    transfer("pool-one", 4, 1),
    transfer("pool-two", 4, 2),
    transfer("pool-three", 4, 3),
  ]).links;
  const before = deriveHolderMapView(snapshot, poolOnly, options);
  const noPoolLinks = deriveHolderMapView(snapshot, poolOnly, {
    ...options,
    includeSystemLinks: false,
  });
  assert.equal(before.links.length, 3);
  assert.equal(noPoolLinks.links.length, 0);
  assert.deepEqual(before.groups, []);
  assert.deepEqual(noPoolLinks.groups, []);
  assert.deepEqual(noPoolLinks.nodes, before.nodes);
  assert.equal(noPoolLinks.shownSupplyPercent, 100);
  const walletLinksOnly = deriveHolderMapView(snapshot, links, {
    ...options,
    includeSystemLinks: false,
  });
  assert.equal(walletLinksOnly.links.length, 2);
  assert.deepEqual(walletLinksOnly.groups, [
    {
      id: address(1),
      addresses: [address(1), address(2), address(3)],
      percentage: 35,
    },
  ]);
});

test("all-hidden and curve-only views retain their true supply and wallet denominators", () => {
  const allHidden = deriveHolderMapView(snapshot, links, {
    ...options,
    hiddenAddresses: new Set(nodes.map((row) => row.address)),
  });
  assert.deepEqual(allHidden.nodes, []);
  assert.deepEqual(allHidden.links, []);
  assert.equal(allHidden.shownWalletCount, 0);
  assert.equal(allHidden.totalWalletCount, 3);
  assert.equal(allHidden.shownSupplyPercent, 0);
  assert.equal(allHidden.hiddenSupplyPercent, 100);
  assert.equal(allHidden.filteredSupplyPercent, 0);
  assert.equal(snapshot.coverage.knownSupplyPercent, 100);
  const newborn = snapshotWith([node(4, "1000000000", "curve")]);
  const complete = deriveHolderMapView(newborn, [], options);
  const noSystem = deriveHolderMapView(newborn, [], {
    ...options,
    includeSystemNodes: false,
  });
  assert.equal(complete.shownSupplyPercent, 100);
  assert.equal(complete.totalWalletCount, 0);
  assert.equal(complete.shownWalletCount, 0);
  assert.deepEqual(complete.groups, []);
  assert.deepEqual(noSystem.nodes, []);
  assert.equal(noSystem.filteredSupplyPercent, 100);
});

test("a partial supplied distribution is never normalized to a full supply", () => {
  const partial = snapshotWith(nodes.filter((row) => row.role === "wallet"));
  const view = deriveHolderMapView(partial, links, options);
  assert.equal(view.shownSupplyPercent, 35);
  assert.equal(view.hiddenSupplyPercent, 0);
  assert.equal(view.filteredSupplyPercent, 0);
  assert.equal(view.shownWalletCount, 3);
  assert.equal(view.links.length, 2);
});
