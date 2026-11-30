export type HolderMapPoint = Readonly<{ x: number; y: number }>;
export type HolderMapCamera = Readonly<HolderMapPoint & { scale: number }>;
export type HolderMapParticle = {
  address: string;
  x: number;
  y: number;
  radius: number;
  targetRadius: number;
  anchorX: number;
  anchorY: number;
  vx: number;
  vy: number;
};
export type HolderMapFixed = string | ReadonlySet<string>;
export type HolderMapSpring = Readonly<{
  id: string;
  from: string;
  to: string;
  length: number;
  system: boolean;
}>;

function fixedAddress(fixed: HolderMapFixed | undefined, address: string) {
  return typeof fixed === "string" ? fixed === address : fixed?.has(address);
}

/** Preserve a link's resting distance while balances or view filters change. */
export function reconcileHolderSprings(
  nodes: readonly HolderMapParticle[],
  links: readonly { id: string; from: string; to: string; system: boolean }[],
  previous: readonly HolderMapSpring[] = [],
): HolderMapSpring[] {
  const positions = new Map(nodes.map((node) => [node.address, node]));
  const saved = new Map(previous.map((spring) => [spring.id, spring]));
  return links.flatMap((link) => {
    const from = positions.get(link.from);
    const to = positions.get(link.to);
    if (!from || !to) return [];
    return [
      {
        ...link,
        length:
          saved.get(link.id)?.length ??
          Math.max(
            from.radius + to.radius + 3,
            Math.hypot(to.x - from.x, to.y - from.y),
          ),
      },
    ];
  });
}

/** Damped, bounded spring forces connect supplied transfer endpoints only. */
export function applyHolderSprings(
  nodes: HolderMapParticle[],
  springs: readonly HolderMapSpring[],
  delta: number,
  fixed?: HolderMapFixed,
) {
  const positions = new Map(nodes.map((node) => [node.address, node]));
  const step = Math.min(32, Math.max(0, delta)) / 16.667;
  for (const spring of springs) {
    const from = positions.get(spring.from);
    const to = positions.get(spring.to);
    if (!from || !to) continue;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.0001) continue;
    const fromWeight = fixedAddress(fixed, from.address)
      ? 0
      : 1 / Math.max(1, from.radius ** 2);
    const toWeight = fixedAddress(fixed, to.address)
      ? 0
      : 1 / Math.max(1, to.radius ** 2);
    const total = fromWeight + toWeight;
    if (!total) continue;
    const force =
      Math.max(
        -7,
        Math.min(
          7,
          (distance - spring.length) * (spring.system ? 0.006 : 0.028),
        ),
      ) * step;
    from.vx += (dx / distance) * force * (fromWeight / total);
    from.vy += (dy / distance) * force * (fromWeight / total);
    to.vx -= (dx / distance) * force * (toWeight / total);
    to.vy -= (dy / distance) * force * (toWeight / total);
  }
}

/** Shared entry progress keeps circle areas proportional throughout the reveal. */
export function holderMapEntryProgress(elapsed: number, duration = 650) {
  const fraction = Math.min(1, Math.max(0, elapsed / Math.max(1, duration)));
  return 1 - (1 - fraction) ** 3;
}

export const HOLDER_MAP_MIN_ZOOM = 0.25;
export const HOLDER_MAP_MAX_ZOOM = 5;

export function holderMapWorldPoint(
  point: HolderMapPoint,
  camera: HolderMapCamera,
): HolderMapPoint {
  return {
    x: (point.x - camera.x) / camera.scale,
    y: (point.y - camera.y) / camera.scale,
  };
}

/** Keep the same world position underneath the pointer while scaling. */
export function holderMapZoomAt(
  camera: HolderMapCamera,
  anchor: HolderMapPoint,
  nextScale: number,
  minimumScale = HOLDER_MAP_MIN_ZOOM,
): HolderMapCamera {
  if (!Number.isFinite(nextScale) || nextScale <= 0) return camera;
  const scale = Math.min(
    HOLDER_MAP_MAX_ZOOM,
    Math.max(
      Math.min(HOLDER_MAP_MIN_ZOOM, Math.max(0.000001, minimumScale)),
      nextScale,
    ),
  );
  const world = holderMapWorldPoint(anchor, camera);
  return {
    x: anchor.x - world.x * scale,
    y: anchor.y - world.y * scale,
    scale,
  };
}

export function fitHolderMap(
  nodes: readonly Pick<HolderMapParticle, "x" | "y" | "radius">[],
  width: number,
  height: number,
  padding = 28,
): HolderMapCamera {
  if (!nodes.length || width <= 0 || height <= 0)
    return { x: 0, y: 0, scale: 1 };
  const left = Math.min(...nodes.map((node) => node.x - node.radius));
  const right = Math.max(...nodes.map((node) => node.x + node.radius));
  const top = Math.min(...nodes.map((node) => node.y - node.radius));
  const bottom = Math.max(...nodes.map((node) => node.y + node.radius));
  const scale = Math.min(
    HOLDER_MAP_MAX_ZOOM,
    Math.max(
      0.000001,
      Math.min(
        Math.max(1, width - padding * 2) / Math.max(1, right - left),
        Math.max(1, height - padding * 2) / Math.max(1, bottom - top),
      ),
    ),
  );
  return {
    x: width / 2 - ((left + right) / 2) * scale,
    y: height / 2 - ((top + bottom) / 2) * scale,
    scale,
  };
}

/** Reconcile by address: changing balances must not reseed the entire graph. */
export function reconcileHolderParticles(
  previous: readonly HolderMapParticle[],
  nodes: readonly { address: string; x: number; y: number; radius: number }[],
): HolderMapParticle[] {
  const positions = new Map(previous.map((node) => [node.address, node]));
  return nodes.map((node) => {
    const old = positions.get(node.address);
    return old
      ? { ...old, targetRadius: node.radius }
      : {
          ...node,
          targetRadius: node.radius,
          anchorX: node.x,
          anchorY: node.y,
          vx: 0,
          vy: 0,
        };
  });
}

/** Bounded collision relaxation. A grabbed node stays exactly under the pointer. */
export function relaxHolderParticles(
  nodes: HolderMapParticle[],
  pinned?: HolderMapFixed,
  iterations = 4,
): number {
  let largest = 0;
  for (let iteration = 0; iteration < iterations; iteration++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        const minimum = a.radius + b.radius + 3;
        if (distance >= minimum - 0.001) continue;
        if (distance < 0.0001) {
          const angle = (i * 31 + j * 17) * 2.399963229728653;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          distance = 1;
        }
        const overlap = minimum - Math.hypot(b.x - a.x, b.y - a.y);
        const aWeight = fixedAddress(pinned, a.address)
          ? 0
          : 1 / Math.max(1, a.radius ** 2);
        const bWeight = fixedAddress(pinned, b.address)
          ? 0
          : 1 / Math.max(1, b.radius ** 2);
        const total = aWeight + bWeight;
        if (!total) continue;
        const ux = dx / distance;
        const uy = dy / distance;
        a.x -= ux * overlap * (aWeight / total);
        a.y -= uy * overlap * (aWeight / total);
        b.x += ux * overlap * (bWeight / total);
        b.y += uy * overlap * (bWeight / total);
        largest = Math.max(largest, overlap);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return largest;
}

export function stepHolderParticles(
  nodes: HolderMapParticle[],
  delta: number,
  pinned?: HolderMapFixed,
) {
  const step = Math.min(32, Math.max(0, delta)) / 16.667;
  let movement = 0;
  for (const node of nodes) {
    const change = (node.targetRadius - node.radius) * Math.min(1, 0.2 * step);
    node.radius += change;
    movement = Math.max(movement, Math.abs(change));
    if (fixedAddress(pinned, node.address)) {
      node.vx = 0;
      node.vy = 0;
      continue;
    }
    node.vx = (node.vx + (node.anchorX - node.x) * 0.002 * step) * 0.78;
    node.vy = (node.vy + (node.anchorY - node.y) * 0.002 * step) * 0.78;
    node.x += node.vx * step;
    node.y += node.vy * step;
    movement = Math.max(movement, Math.abs(node.vx), Math.abs(node.vy));
  }
  return Math.max(movement, relaxHolderParticles(nodes, pinned));
}
