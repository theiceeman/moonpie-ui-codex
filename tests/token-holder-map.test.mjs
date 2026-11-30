import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import { demoTokenHolders } from "../lib/token-discussion-demo.ts";
import {
  bubblemapsProviderLinks,
  HOLDER_MAP_HEIGHT,
  HOLDER_MAP_WIDTH,
  holderBubbleLayout,
  holderGraphLayout,
  holderTransferLinks,
  holderWalletGroups,
} from "../lib/token-holder-map.ts";

test("direct transfer grouping keeps direction, exact quantity, counts and provenance", () => {
  const nodes = [1, 2, 3].map((n) => ({
    address: `0x${String(n).padStart(40, "0")}`,
    quantity: "100",
    percentage: 10,
    role: n === 3 ? "pool" : "wallet",
  }));
  const [a, b, pool] = nodes;
  const record = (id, from, to, quantity, provenance = "seeded") => ({
    id,
    from: from.address,
    to: to.address,
    quantity,
    provenance,
  });
  const data = holderTransferLinks(nodes, [
    record("one", a, b, "0.000000000000000001"),
    record("two", a, b, "1.000000000000000001", "observed"),
    record("three", b, a, "2"),
    record("four", pool, a, "5"),
    record("four", pool, a, "5"),
    record("bad", a, b, "-2"),
  ]);
  assert.equal(data.omitted, 2);
  assert.equal(data.links.length, 3);
  const forward = data.links.find(
    (link) => link.from === a.address && link.to === b.address,
  );
  assert.equal(forward.quantity, "1.000000000000000002");
  assert.equal(forward.count, 2);
  assert.equal(forward.seededCount, 1);
  assert.equal(forward.observedCount, 1);
  assert.equal(forward.system, false);
  assert.equal(
    data.links.find((link) => link.from === pool.address).system,
    true,
  );
});

test("a shared pool does not create a common-wallet group; direct wallet edges do", () => {
  const nodes = [1, 2, 3, 4].map((n) => ({
    address: `0x${String(n).padStart(40, "0")}`,
    quantity: "100",
    percentage: n * 2,
    role: n === 4 ? "curve" : "wallet",
  }));
  const [a, b, c, pool] = nodes;
  const transfer = (id, from, to) => ({
    id,
    from: from.address,
    to: to.address,
    quantity: "1",
    provenance: "seeded",
  });
  const shared = holderTransferLinks(nodes, [
    transfer("a", pool, a),
    transfer("b", pool, b),
    transfer("c", pool, c),
  ]);
  assert.deepEqual(holderWalletGroups(nodes, shared.links), []);
  const direct = holderTransferLinks(nodes, [
    transfer("a", a, b),
    transfer("b", b, a),
    transfer("c", b, c),
  ]);
  const groups = holderWalletGroups(nodes, direct.links);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].addresses.length, 3);
  assert.equal(groups[0].percentage, 12);
});

test("evidence-group placement keeps one global area scale and separates systems", () => {
  const nodes = [1, 2, 3, 4, 5].map((n) => ({
    address: `0x${String(n).padStart(40, "0")}`,
    quantity: "100",
    percentage: n * 3,
    role: n === 5 ? "curve" : "wallet",
  }));
  const links = holderTransferLinks(nodes, [
    {
      id: "a",
      from: nodes[0].address,
      to: nodes[1].address,
      quantity: "1",
      provenance: "seeded",
    },
    {
      id: "b",
      from: nodes[2].address,
      to: nodes[3].address,
      quantity: "1",
      provenance: "seeded",
    },
    {
      id: "pool",
      from: nodes[4].address,
      to: nodes[0].address,
      quantity: "1",
      provenance: "seeded",
    },
  ]).links;
  const layout = holderGraphLayout(nodes, links);
  assert.equal(layout.length, nodes.length);
  assert.deepEqual(holderGraphLayout([...nodes].reverse(), links), layout);
  for (const node of layout) {
    assert.ok(
      Math.abs(
        node.radius ** 2 / layout[0].radius ** 2 -
          node.percentage / layout[0].percentage,
      ) < 1e-9,
    );
    for (const other of layout)
      if (node.address !== other.address)
        assert.ok(
          Math.hypot(node.x - other.x, node.y - other.y) >
            node.radius + other.radius,
        );
  }
  const system = layout.find((node) => node.role === "curve");
  assert.ok(
    layout
      .filter((node) => node.role === "wallet")
      .every((node) => node.x + node.radius < system.x - system.radius),
  );
});

test("holder bubble area follows supply share, stays in bounds and does not overlap", () => {
  const rows = demoTokenHolders(Tokens[0]).rows;
  const before = structuredClone(rows);
  const bubbles = holderBubbleLayout(rows);
  assert.deepEqual(rows, before);
  assert.deepEqual(holderBubbleLayout([...rows].reverse()), bubbles);
  assert.ok(Object.isFrozen(bubbles) && Object.isFrozen(bubbles[0]));
  assert.equal(bubbles.length, rows.length);
  for (const node of bubbles) {
    assert.ok(node.x - node.radius >= 0);
    assert.ok(node.y - node.radius >= 0);
    assert.ok(node.x + node.radius <= HOLDER_MAP_WIDTH);
    assert.ok(node.y + node.radius <= HOLDER_MAP_HEIGHT);
    assert.ok(
      Math.abs(
        node.radius ** 2 / bubbles[0].radius ** 2 -
          node.percentage / bubbles[0].percentage,
      ) < 1e-10,
    );
    for (const other of bubbles) {
      if (node.address === other.address) continue;
      assert.ok(
        Math.hypot(node.x - other.x, node.y - other.y) >
          node.radius + other.radius,
      );
    }
  }
});

test("map keeps a pool distinct, handles an entire supply in one pool, and rejects corrupt distribution", () => {
  const first = demoTokenHolders(Tokens[0]).rows[0];
  const pool = { ...first, percentage: 100, role: "Bonding curve" };
  const bubbles = holderBubbleLayout([pool]);
  assert.equal(bubbles.length, 1);
  assert.equal(bubbles[0].role, "Bonding curve");
  assert.equal(bubbles[0].x, HOLDER_MAP_WIDTH / 2);
  assert.equal(bubbles[0].y, HOLDER_MAP_HEIGHT / 2);
  assert.deepEqual(holderBubbleLayout([]), []);
  for (const rows of [
    [first, first],
    [{ ...first, address: "not-an-address" }],
    [{ ...first, percentage: NaN }],
    [{ ...first, percentage: -1 }],
    [{ ...first, percentage: 101 }],
    [{ ...first, quantity: "0" }],
    [{ ...first, quantity: "1e6" }],
    [{ ...first, quantity: "-10" }],
    [pool, { ...first, address: Tokens[0].owner, percentage: 1 }],
    Array(65).fill(first),
  ])
    assert.equal(holderBubbleLayout(rows), undefined);
});

test("Bubblemaps public links never accept display fixtures, unverified addresses or unsupported chains", () => {
  const address = "0x1234567890abcdef1234567890abcdef12345678";
  const verified = {
    chain: "bnb",
    contractAddress: address,
    source: "onchain",
    verifiedContract: true,
  };
  const link = bubblemapsProviderLinks(verified);
  assert.equal(
    link.publicHref,
    `https://v2.bubblemaps.io/map?address=${address}&chain=bsc`,
  );
  assert.equal(link.embedHref, undefined);
  for (const override of [
    { chain: "assetchain" },
    { chain: undefined },
    { source: "demo" },
    { verifiedContract: false },
    { verifiedContract: undefined },
    { contractAddress: "0x" },
    { contractAddress: "0x0000000000000000000000000000000000000000" },
    { contractAddress: `${address}?inject=yes` },
  ])
    assert.equal(
      bubblemapsProviderLinks({ ...verified, ...override }),
      undefined,
    );
});

test("provider embedding requires a real partner and explicit domain whitelisting", () => {
  const verified = {
    chain: "bnb",
    contractAddress: "0x1234567890abcdef1234567890abcdef12345678",
    source: "onchain",
    verifiedContract: true,
  };
  for (const partner of [
    undefined,
    { id: "moonpie", domainWhitelisted: false },
    { id: "demo", domainWhitelisted: true },
    { id: "moonpie&chain=eth", domainWhitelisted: true },
    { id: "", domainWhitelisted: true },
  ])
    assert.equal(
      bubblemapsProviderLinks({ ...verified, partner }).embedHref,
      undefined,
    );
  const links = bubblemapsProviderLinks({
    ...verified,
    partner: { id: "moonpie", domainWhitelisted: true },
  });
  const iframe = new URL(links.embedHref);
  assert.equal(iframe.origin, "https://iframe.bubblemaps.io");
  assert.equal(iframe.searchParams.get("chain"), "bsc");
  assert.equal(iframe.searchParams.get("address"), verified.contractAddress);
  assert.equal(iframe.searchParams.get("partnerId"), "moonpie");
});
