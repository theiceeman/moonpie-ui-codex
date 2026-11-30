import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyHolderSprings,
  fitHolderMap,
  HOLDER_MAP_MAX_ZOOM,
  HOLDER_MAP_MIN_ZOOM,
  holderMapEntryProgress,
  holderMapWorldPoint,
  holderMapZoomAt,
  reconcileHolderParticles,
  reconcileHolderSprings,
  relaxHolderParticles,
  stepHolderParticles,
} from "../lib/token-holder-map-motion.ts";

test("supplied transfer springs carry a drag to connected wallets while fixed nodes stay put", () => {
  const nodes = reconcileHolderParticles(
    [],
    [
      { address: "held", x: 0, y: 0, radius: 12 },
      { address: "peer", x: 80, y: 0, radius: 12 },
      { address: "locked", x: 160, y: 0, radius: 12 },
      { address: "other", x: 80, y: 120, radius: 12 },
    ],
  );
  const links = [
    { id: "a", from: "held", to: "peer", system: false },
    { id: "b", from: "peer", to: "locked", system: false },
  ];
  const springs = reconcileHolderSprings(nodes, links);
  nodes[0].y = 70;
  const fixed = new Set(["held", "locked"]);
  for (let frame = 0; frame < 30; frame++) {
    applyHolderSprings(nodes, springs, 16, fixed);
    stepHolderParticles(nodes, 16, fixed);
  }
  assert.ok(nodes[1].y > 1, "the connected peer follows the grabbed wallet");
  assert.deepEqual([nodes[0].x, nodes[0].y], [0, 70]);
  assert.deepEqual([nodes[2].x, nodes[2].y], [160, 0]);
  assert.deepEqual([nodes[3].x, nodes[3].y], [80, 120]);
  const reconciled = reconcileHolderSprings(nodes, links, springs);
  assert.equal(reconciled[0].length, 80);
  assert.equal(reconciled[1].length, 80);
});

test("locked positions survive collisions, bounded spring steps and balance growth", () => {
  const nodes = reconcileHolderParticles(
    [],
    [
      { address: "fixed", x: 0, y: 0, radius: 15 },
      { address: "a", x: 35, y: 0, radius: 15 },
      { address: "b", x: 70, y: 0, radius: 15 },
    ],
  );
  const springs = reconcileHolderSprings(nodes, [
    { id: "a", from: "fixed", to: "a", system: true },
    { id: "b", from: "a", to: "b", system: false },
  ]);
  nodes[0].targetRadius = 30;
  const fixed = new Set(["fixed"]);
  for (let frame = 0; frame < 180; frame++) {
    applyHolderSprings(nodes, springs, frame ? 16 : 60000, fixed);
    stepHolderParticles(nodes, frame ? 16 : 60000, fixed);
  }
  relaxHolderParticles(nodes, fixed, 100);
  assert.deepEqual([nodes[0].x, nodes[0].y], [0, 0]);
  for (const node of nodes)
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++)
      assert.ok(
        Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y) >=
          nodes[i].radius + nodes[j].radius + 2.99,
      );
});

test("center-out reveal has a shared bounded monotone easing without changing area ratios", () => {
  const values = [-10, 0, 100, 300, 650, 900].map((elapsed) =>
    holderMapEntryProgress(elapsed),
  );
  assert.equal(values[0], 0);
  assert.equal(values.at(-1), 1);
  assert.ok(
    values.every(
      (value, index) =>
        value >= 0 && value <= 1 && (!index || value >= values[index - 1]),
    ),
  );
  for (const elapsed of [50, 200, 500]) {
    const progress = holderMapEntryProgress(elapsed);
    assert.ok(Math.abs((20 * progress) ** 2 / (10 * progress) ** 2 - 4) < 1e-9);
  }
});

test("wheel zoom preserves the world point under the pointer and clamps scale", () => {
  const camera = { x: -120, y: 35, scale: 1.25 };
  const pointer = { x: 185, y: 93 };
  const world = holderMapWorldPoint(pointer, camera);
  for (const scale of [0.0001, 0.5, 2.7, 1e6]) {
    const next = holderMapZoomAt(camera, pointer, scale);
    const anchored = holderMapWorldPoint(pointer, next);
    assert.ok(Math.abs(anchored.x - world.x) < 1e-9);
    assert.ok(Math.abs(anchored.y - world.y) < 1e-9);
    assert.ok(
      next.scale >= HOLDER_MAP_MIN_ZOOM && next.scale <= HOLDER_MAP_MAX_ZOOM,
    );
  }
  assert.equal(holderMapZoomAt(camera, pointer, NaN), camera);
});

test("fit includes bubble radii, not just centers, at narrow and wide viewport sizes", () => {
  const nodes = [
    { x: -90, y: 35, radius: 42 },
    { x: 260, y: 195, radius: 85 },
  ];
  for (const [width, height] of [
    [248, 320],
    [760, 420],
  ]) {
    const camera = fitHolderMap(nodes, width, height);
    for (const node of nodes) {
      const left = camera.x + (node.x - node.radius) * camera.scale;
      const right = camera.x + (node.x + node.radius) * camera.scale;
      const top = camera.y + (node.y - node.radius) * camera.scale;
      const bottom = camera.y + (node.y + node.radius) * camera.scale;
      assert.ok(left >= 27.99 && top >= 27.99);
      assert.ok(right <= width - 27.99 && bottom <= height - 27.99);
    }
  }
});

test("Fit can recover a node dragged far outside the original scene", () => {
  const nodes = [
    { x: 0, y: 0, radius: 50 },
    { x: 10000, y: 100, radius: 100 },
  ];
  const fitted = fitHolderMap(nodes, 248, 320);
  assert.ok(fitted.scale < HOLDER_MAP_MIN_ZOOM);
  for (const node of nodes) {
    assert.ok(fitted.x + (node.x - node.radius) * fitted.scale >= 27.99);
    assert.ok(fitted.x + (node.x + node.radius) * fitted.scale <= 220.01);
  }
  const pointer = { x: 93, y: 105 };
  const before = holderMapWorldPoint(pointer, fitted);
  const next = holderMapZoomAt(
    fitted,
    pointer,
    fitted.scale * 1.2,
    fitted.scale,
  );
  assert.ok(Math.abs(holderMapWorldPoint(pointer, next).x - before.x) < 1e-8);
  assert.ok(next.scale < HOLDER_MAP_MIN_ZOOM);
});

test("reconciliation retains dragged positions and velocities across balance and membership updates", () => {
  const first = reconcileHolderParticles(
    [],
    [{ address: "a", x: 10, y: 20, radius: 8 }],
  );
  first[0].x = 120;
  first[0].vx = 0.4;
  const next = reconcileHolderParticles(first, [
    { address: "a", x: -50, y: -50, radius: 12 },
    { address: "b", x: 40, y: 50, radius: 5 },
  ]);
  assert.equal(next[0].x, 120);
  assert.equal(next[0].vx, 0.4);
  assert.equal(next[0].radius, 8);
  assert.equal(next[0].targetRadius, 12);
  assert.equal(next[1].x, 40);
  assert.notEqual(next[0], first[0]);
  assert.deepEqual(reconcileHolderParticles(next, []), []);
});

test("coincident and overlapping bubbles separate without moving the grabbed node", () => {
  const nodes = reconcileHolderParticles(
    [],
    [
      { address: "held", x: 0, y: 0, radius: 22 },
      { address: "a", x: 0, y: 0, radius: 14 },
      { address: "b", x: 5, y: 3, radius: 10 },
    ],
  );
  relaxHolderParticles(nodes, "held", 200);
  assert.equal(nodes[0].x, 0);
  assert.equal(nodes[0].y, 0);
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      assert.ok(
        Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y) >=
          nodes[i].radius + nodes[j].radius + 2.99,
      );
    }
});

test("bounded time steps remain finite and reconcile larger radii without overlap", () => {
  const nodes = reconcileHolderParticles(
    [],
    Array.from({ length: 40 }, (_, i) => ({
      address: String(i),
      x: (i % 8) * 30,
      y: Math.floor(i / 8) * 30,
      radius: 10,
    })),
  );
  nodes[0].targetRadius = 32;
  for (let i = 0; i < 180; i++)
    stepHolderParticles(nodes, i === 0 ? 60000 : 16);
  relaxHolderParticles(nodes, undefined, 200);
  assert.ok(Math.abs(nodes[0].radius - 32) < 1e-8);
  for (const node of nodes)
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++)
      assert.ok(
        Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y) >=
          nodes[i].radius + nodes[j].radius + 2.98,
      );
});
