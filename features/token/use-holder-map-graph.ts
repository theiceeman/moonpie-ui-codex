"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { accountDisplay } from "@/lib/account-display";
import type { HolderBubble, HolderTransferLink } from "@/lib/token-holder-map";
import {
  applyHolderSprings,
  fitHolderMap,
  HOLDER_MAP_MAX_ZOOM,
  HOLDER_MAP_MIN_ZOOM,
  type HolderMapCamera,
  type HolderMapParticle,
  type HolderMapSpring,
  holderMapEntryProgress,
  holderMapWorldPoint,
  holderMapZoomAt,
  reconcileHolderParticles,
  reconcileHolderSprings,
  relaxHolderParticles,
  stepHolderParticles,
} from "@/lib/token-holder-map-motion";

export type HolderGraphControls = {
  fit: () => void;
  reset: () => void;
  zoom: (factor: number) => void;
  focus: (address: string) => void;
  update: () => void;
};

/** Viewport-local input and a single animation loop; pointer frames never set React state. */
export function useHolderMapGraph({
  bubbles,
  allBubbles,
  links,
  allLinks,
  labels,
  onSelect,
  animate,
  enter,
  locked,
  controls,
}: {
  bubbles: readonly HolderBubble[];
  allBubbles: readonly HolderBubble[];
  links: readonly HolderTransferLink[];
  allLinks: readonly HolderTransferLink[];
  labels: ReadonlyMap<string, string>;
  onSelect: (address: string) => void;
  animate: boolean;
  enter: boolean;
  locked: ReadonlySet<string>;
  controls: RefObject<HolderGraphControls | null>;
}) {
  const viewport = useRef<HTMLElement>(null);
  const world = useRef<SVGGElement>(null);
  const nodeElements = useRef(new Map<string, SVGGElement>());
  const edgeElements = useRef(new Map<string, SVGPathElement>());
  const particles = useRef<HolderMapParticle[]>([]);
  const springs = useRef<HolderMapSpring[]>([]);
  const zoomLabel = useRef<HTMLSpanElement>(null);
  const zoomOut = useRef<HTMLButtonElement>(null);
  const zoomIn = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const config = useRef({
    bubbles,
    allBubbles,
    links,
    allLinks,
    labels,
    onSelect,
    animate,
    enter,
    locked,
  });

  useLayoutEffect(() => {
    config.current = {
      bubbles,
      allBubbles,
      links,
      allLinks,
      labels,
      onSelect,
      animate,
      enter,
      locked,
    };
    particles.current = reconcileHolderParticles(particles.current, allBubbles);
    springs.current = reconcileHolderSprings(
      particles.current,
      allLinks,
      springs.current,
    );
    controls.current?.update();
  }, [
    bubbles,
    allBubbles,
    links,
    allLinks,
    labels,
    onSelect,
    animate,
    enter,
    locked,
    controls,
  ]);

  useEffect(() => {
    const host = viewport.current;
    if (!host) return;
    let frame = 0;
    let previousTime = 0;
    let age = 0;
    let stillFrames = 0;
    let visible = true;
    let disposed = false;
    let hasFit = false;
    let relaxed = false;
    let entranceElapsed = 0;
    let entryCenter = { x: 0, y: 0 };
    const ambientAnchors = new Map<string, { x: number; y: number }>();
    let camera: HolderMapCamera = { x: 0, y: 0, scale: 1 };
    let target = camera;
    let minimumScale = HOLDER_MAP_MIN_ZOOM;
    const pointers = new Map<number, { x: number; y: number }>();
    let drag:
      | {
          pointer: number;
          address?: string;
          x: number;
          y: number;
          offsetX: number;
          offsetY: number;
          camera: HolderMapCamera;
          moved: boolean;
        }
      | undefined;
    let pinch:
      | {
          distance: number;
          center: { x: number; y: number };
          camera: HolderMapCamera;
        }
      | undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionAllowed = () => config.current.animate && !reduced.matches;
    const entryAllowed = () => config.current.enter && !reduced.matches;
    const activeParticles = () => {
      const shown = new Set(config.current.bubbles.map((node) => node.address));
      return particles.current.filter((node) => shown.has(node.address));
    };
    const fixedParticles = () => {
      const fixed = new Set(config.current.locked);
      if (drag?.address) fixed.add(drag.address);
      return fixed;
    };
    const point = (event: { clientX: number; clientY: number }) => {
      const bounds = host.getBoundingClientRect();
      return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    };
    const hideTooltip = () => {
      if (tooltip.current) tooltip.current.hidden = true;
    };
    const paint = () => {
      world.current?.setAttribute(
        "transform",
        `translate(${camera.x} ${camera.y}) scale(${camera.scale})`,
      );
      const progress = entryAllowed()
        ? holderMapEntryProgress(entranceElapsed)
        : 1;
      const positions = new Map(
        activeParticles().map((node) => [
          node.address,
          {
            ...node,
            x: entryCenter.x + (node.x - entryCenter.x) * progress,
            y: entryCenter.y + (node.y - entryCenter.y) * progress,
            radius: node.radius * progress,
          },
        ]),
      );
      for (const node of positions.values()) {
        const element = nodeElements.current.get(node.address);
        if (!element) continue;
        element.setAttribute("transform", `translate(${node.x} ${node.y})`);
        element
          .querySelector("[data-body]")
          ?.setAttribute("r", String(node.radius));
        const glint = element.querySelector("[data-glint]");
        glint?.setAttribute("cx", String(-node.radius * 0.27));
        glint?.setAttribute("cy", String(-node.radius * 0.3));
        glint?.setAttribute("r", String(node.radius * 0.13));
        element
          .querySelector("text")
          ?.setAttribute("opacity", String(progress));
      }
      for (const link of config.current.links) {
        const from = positions.get(link.from);
        const to = positions.get(link.to);
        if (!from || !to) continue;
        const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
        const dx = (to.x - from.x) / length;
        const dy = (to.y - from.y) / length;
        edgeElements.current
          .get(link.id)
          ?.setAttribute(
            "d",
            `M${from.x + dx * from.radius},${from.y + dy * from.radius} L${to.x - dx * (to.radius + 3)},${to.y - dy * (to.radius + 3)}`,
          );
      }
      if (zoomLabel.current)
        zoomLabel.current.textContent = `${Math.round(camera.scale * 100)}%`;
      if (zoomOut.current)
        zoomOut.current.disabled = target.scale <= minimumScale;
      if (zoomIn.current)
        zoomIn.current.disabled = target.scale >= HOLDER_MAP_MAX_ZOOM;
    };
    const settle = () => {
      const active = activeParticles();
      for (const node of active) node.radius = node.targetRadius;
      relaxHolderParticles(active, fixedParticles(), 90);
      for (const node of active) {
        node.anchorX = node.x;
        node.anchorY = node.y;
        node.vx = 0;
        node.vy = 0;
      }
    };
    const run = (now: number) => {
      frame = 0;
      if (disposed || !visible || document.hidden) return;
      const delta = previousTime ? Math.min(32, now - previousTime) : 16;
      previousTime = now;
      age += delta;
      entranceElapsed += delta;
      const moving = motionAllowed() && config.current.bubbles.length > 0;
      const fraction = moving ? 1 - Math.exp(-delta / 55) : 1;
      const cameraDistance =
        Math.abs(target.x - camera.x) +
        Math.abs(target.y - camera.y) +
        Math.abs(target.scale - camera.scale) * 100;
      camera = {
        x: camera.x + (target.x - camera.x) * fraction,
        y: camera.y + (target.y - camera.y) * fraction,
        scale: camera.scale + (target.scale - camera.scale) * fraction,
      };
      if (moving) {
        for (const [index, node] of activeParticles().entries()) {
          if (
            node.address === drag?.address ||
            config.current.locked.has(node.address)
          )
            continue;
          let anchor = ambientAnchors.get(node.address);
          if (!anchor) {
            anchor = { x: node.anchorX, y: node.anchorY };
            ambientAnchors.set(node.address, anchor);
          }
          node.anchorX = anchor.x + Math.sin(now * 0.00045 + index * 1.37) * 4;
          node.anchorY = anchor.y + Math.cos(now * 0.00038 + index * 1.61) * 3;
        }
      }
      const active = activeParticles();
      const fixed = fixedParticles();
      const shownLinks = new Set(config.current.links.map((link) => link.id));
      if (moving)
        applyHolderSprings(
          active,
          springs.current.filter((spring) => shownLinks.has(spring.id)),
          delta,
          fixed,
        );
      const movement = moving ? stepHolderParticles(active, delta, fixed) : 0;
      if (
        (!moving && (!relaxed || drag)) ||
        (moving && !drag && !relaxed && age > 2200)
      ) {
        settle();
        for (const node of particles.current)
          ambientAnchors.set(node.address, { x: node.x, y: node.y });
        relaxed = true;
      }
      if (!moving) camera = target;
      paint();
      stillFrames =
        movement < 0.025 && cameraDistance < 0.1 ? stillFrames + 1 : 0;
      if (
        moving ||
        (entryAllowed() && entranceElapsed < 650) ||
        drag ||
        pinch ||
        stillFrames < 1
      )
        frame = requestAnimationFrame(run);
      else {
        camera = target;
        paint();
        previousTime = 0;
      }
    };
    const wake = () => {
      stillFrames = 0;
      if (!frame && !disposed && visible && !document.hidden)
        frame = requestAnimationFrame(run);
    };
    const onMotionChange = () => {
      relaxed = false;
      wake();
    };
    const fit = () => {
      target = fitHolderMap(
        activeParticles(),
        host.clientWidth,
        host.clientHeight,
      );
      minimumScale = Math.min(HOLDER_MAP_MIN_ZOOM, target.scale);
      if (!hasFit || !motionAllowed()) {
        camera = target;
        if (!hasFit)
          entryCenter = holderMapWorldPoint(
            { x: host.clientWidth / 2, y: host.clientHeight / 2 },
            camera,
          );
        paint();
      }
      hasFit = true;
      wake();
    };
    const changeZoom = (
      factor: number,
      anchor = { x: host.clientWidth / 2, y: host.clientHeight / 2 },
    ) => {
      entranceElapsed = 650;
      target = holderMapZoomAt(
        target,
        anchor,
        target.scale * factor,
        minimumScale,
      );
      wake();
    };
    const endDrag = () => {
      if (drag?.address) {
        const node = particles.current.find(
          (entry) => entry.address === drag?.address,
        );
        if (node) {
          node.anchorX = node.x;
          node.anchorY = node.y;
          ambientAnchors.set(node.address, { x: node.x, y: node.y });
        }
      }
      drag = undefined;
      pinch = undefined;
      host.removeAttribute("data-dragging");
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      entranceElapsed = 650;
      const position = point(event);
      pointers.set(event.pointerId, position);
      host.setPointerCapture(event.pointerId);
      event.preventDefault();
      hideTooltip();
      if (pointers.size === 2) {
        endDrag();
        const [a, b] = [...pointers.values()];
        pinch = {
          distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          camera,
        };
        return;
      }
      const address =
        event.target instanceof Element
          ? event.target.closest<SVGGElement>("[data-node-address]")?.dataset
              .nodeAddress
          : undefined;
      const node = particles.current.find((entry) => entry.address === address);
      const worldPoint = holderMapWorldPoint(position, camera);
      target = camera;
      drag = {
        pointer: event.pointerId,
        address: node?.address,
        x: position.x,
        y: position.y,
        offsetX: (node?.x ?? worldPoint.x) - worldPoint.x,
        offsetY: (node?.y ?? worldPoint.y) - worldPoint.y,
        camera,
        moved: false,
      };
      host.setAttribute("data-dragging", "true");
      age = 0;
      relaxed = false;
      wake();
    };
    const onPointerMove = (event: PointerEvent) => {
      const position = point(event);
      if (pointers.has(event.pointerId))
        pointers.set(event.pointerId, position);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const scale = Math.hypot(a.x - b.x, a.y - b.y) / pinch.distance;
        const zoomed = holderMapZoomAt(
          pinch.camera,
          pinch.center,
          pinch.camera.scale * scale,
          minimumScale,
        );
        target = {
          ...zoomed,
          x: zoomed.x + center.x - pinch.center.x,
          y: zoomed.y + center.y - pinch.center.y,
        };
        camera = target;
        wake();
        return;
      }
      if (drag?.pointer === event.pointerId) {
        const dx = position.x - drag.x;
        const dy = position.y - drag.y;
        if (Math.hypot(dx, dy) > 4) drag.moved = true;
        if (drag.address) {
          const node = particles.current.find(
            (entry) => entry.address === drag?.address,
          );
          if (node && !config.current.locked.has(node.address)) {
            const next = holderMapWorldPoint(position, camera);
            node.x = next.x + drag.offsetX;
            node.y = next.y + drag.offsetY;
            node.vx = 0;
            node.vy = 0;
          }
        } else {
          target = { ...camera, x: drag.camera.x + dx, y: drag.camera.y + dy };
          camera = target;
        }
        wake();
        return;
      }
      const address =
        event.target instanceof Element
          ? event.target.closest<SVGGElement>("[data-node-address]")?.dataset
              .nodeAddress
          : undefined;
      if (!address || !tooltip.current) {
        hideTooltip();
        return;
      }
      tooltip.current.textContent =
        config.current.labels.get(address) ??
        accountDisplay(address).shortAddress;
      tooltip.current.hidden = false;
      tooltip.current.style.left = `${Math.min(Math.max(8, position.x + 12), Math.max(8, host.clientWidth - tooltip.current.offsetWidth - 8))}px`;
      tooltip.current.style.top = `${Math.max(8, position.y - tooltip.current.offsetHeight - 12)}px`;
    };
    const onPointerUp = (event: PointerEvent) => {
      const chosen =
        drag?.pointer === event.pointerId && !drag.moved
          ? drag.address
          : undefined;
      pointers.delete(event.pointerId);
      endDrag();
      if (host.hasPointerCapture(event.pointerId))
        host.releasePointerCapture(event.pointerId);
      if (chosen && event.type !== "pointercancel")
        config.current.onSelect(chosen);
      age = 0;
      wake();
    };
    const onWheel = (event: WheelEvent) => {
      // Browser zoom is intercepted exclusively inside this graph, including Ctrl-wheel.
      event.preventDefault();
      // Let the shared router observe defaultPrevented and stop any prior easing.
      hideTooltip();
      const delta =
        event.deltaY *
        (event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? host.clientHeight
            : 1);
      changeZoom(
        Math.exp(-Math.max(-240, Math.min(240, delta)) * 0.002),
        point(event),
      );
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const distance = event.shiftKey ? 100 : 40;
      const directions: Record<string, [number, number]> = {
        ArrowLeft: [distance, 0],
        ArrowRight: [-distance, 0],
        ArrowUp: [0, distance],
        ArrowDown: [0, -distance],
      };
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      entranceElapsed = 650;
      if (directions[event.key]) {
        const [x, y] = directions[event.key];
        target = { ...target, x: target.x + x, y: target.y + y };
        wake();
      } else if (event.key === "+" || event.key === "=") changeZoom(1.2);
      else if (event.key === "-") changeZoom(1 / 1.2);
      else if (event.key === "0") fit();
      else return;
      event.preventDefault();
    };
    const onVisibility = () => {
      if (document.hidden) {
        host.dataset.paused = "true";
        cancelAnimationFrame(frame);
        frame = 0;
        previousTime = 0;
        cancelInteraction();
      } else {
        if (visible) host.removeAttribute("data-paused");
        wake();
      }
    };
    const cancelInteraction = () => {
      endDrag();
      const captured = [...pointers.keys()];
      pointers.clear();
      for (const pointer of captured)
        if (host.hasPointerCapture(pointer))
          host.releasePointerCapture(pointer);
      hideTooltip();
    };
    controls.current = {
      fit,
      zoom: changeZoom,
      reset: () => {
        const locked = particles.current.filter((node) =>
          config.current.locked.has(node.address),
        );
        particles.current = reconcileHolderParticles(
          locked,
          config.current.allBubbles,
        );
        springs.current = reconcileHolderSprings(
          particles.current,
          config.current.allLinks,
        );
        ambientAnchors.clear();
        endDrag();
        age = 0;
        relaxed = false;
        fit();
      },
      focus: (address) => {
        if (!config.current.bubbles.some((node) => node.address === address))
          return;
        entranceElapsed = 650;
        const node = particles.current.find(
          (entry) => entry.address === address,
        );
        if (node) {
          target = {
            ...target,
            x: host.clientWidth / 2 - node.x * target.scale,
            y: host.clientHeight / 2 - node.y * target.scale,
          };
          wake();
        }
      },
      update: () => {
        age = 0;
        relaxed = false;
        if (!hasFit) fit();
        else {
          paint();
          wake();
        }
      },
    };
    const resize = new ResizeObserver(() => fit());
    resize.observe(host);
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) {
        if (!document.hidden) host.removeAttribute("data-paused");
        wake();
      } else {
        host.dataset.paused = "true";
        cancelAnimationFrame(frame);
        frame = 0;
        previousTime = 0;
        cancelInteraction();
      }
    });
    visibility.observe(host);
    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerup", onPointerUp);
    host.addEventListener("pointercancel", onPointerUp);
    host.addEventListener("lostpointercapture", cancelInteraction);
    host.addEventListener("pointerleave", hideTooltip);
    host.addEventListener("wheel", onWheel, { passive: false });
    host.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", cancelInteraction);
    reduced.addEventListener("change", onMotionChange);
    fit();
    host.dataset.ready = "true";
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      controls.current = null;
      resize.disconnect();
      visibility.disconnect();
      endDrag();
      for (const pointer of pointers.keys())
        if (host.hasPointerCapture(pointer))
          host.releasePointerCapture(pointer);
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerup", onPointerUp);
      host.removeEventListener("pointercancel", onPointerUp);
      host.removeEventListener("lostpointercapture", cancelInteraction);
      host.removeEventListener("pointerleave", hideTooltip);
      host.removeEventListener("wheel", onWheel);
      host.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", cancelInteraction);
      reduced.removeEventListener("change", onMotionChange);
    };
  }, [controls]);
  return {
    viewport,
    world,
    nodeElements,
    edgeElements,
    zoomLabel,
    zoomOut,
    zoomIn,
    tooltip,
  };
}
