"use client";

import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useAnimationPreferences } from "./animation-preferences";
import {
  type SmoothScrollAxis,
  type SmoothScrollSurface,
  smoothScrollTarget,
  smoothWheelIntent,
} from "./smooth-scroll-policy";

type Entry = {
  lenis: Lenis;
  wrapper: Window | HTMLElement;
  axis: SmoothScrollAxis;
  size: number;
  scrollSize: number;
};
const nativeControls = new Set(["INPUT", "TEXTAREA", "SELECT", "OPTION"]);
const scrollKeys = new Set([
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

/** One launchpad-only router; each wheel event is consumed by at most one surface. */
export function LaunchpadSmoothScrolling() {
  const pathname = usePathname();
  const { allowed } = useAnimationPreferences();
  const enabled = allowed("scrolling");
  useEffect(() => {
    if (!enabled || pathname === "/bridge") return;
    const entries = new Map<Window | HTMLElement, Entry>();
    const active = new Set<Entry>();
    // Lenis's own wheel/touch listener stays detached: routing below owns input.
    const eventsTarget = document.createElement("div");
    let frame: number | undefined;
    const pageLocked = () =>
      document.documentElement.hasAttribute("data-base-ui-scroll-locked") ||
      [document.documentElement, document.body].some((node) =>
        /^(hidden|clip)$/.test(window.getComputedStyle(node).overflowY),
      );
    const metrics = (wrapper: Window | HTMLElement, axis: SmoothScrollAxis) => {
      const node =
        wrapper === window
          ? document.documentElement
          : (wrapper as HTMLElement);
      return axis === "x"
        ? {
            size: wrapper === window ? window.innerWidth : node.clientWidth,
            scrollSize: node.scrollWidth,
          }
        : {
            size: wrapper === window ? window.innerHeight : node.clientHeight,
            scrollSize: node.scrollHeight,
          };
    };
    const interrupt = (entry: Entry) => {
      entry.lenis.stop();
      entry.lenis.start();
      active.delete(entry);
    };
    const interruptAll = () => {
      for (const entry of active) interrupt(entry);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      frame = undefined;
    };
    const refresh = (entry: Entry) => {
      const next = metrics(entry.wrapper, entry.axis);
      if (next.size !== entry.size || next.scrollSize !== entry.scrollSize) {
        interrupt(entry);
        entry.lenis.resize();
        Object.assign(entry, next);
      }
    };
    const destroy = (entry: Entry) => {
      active.delete(entry);
      entry.lenis.destroy();
      entry.lenis.rootElement.removeAttribute("data-launchpad-lenis");
      entries.delete(entry.wrapper);
    };
    const animate = (time: number) => {
      frame = undefined;
      for (const entry of active) {
        if (
          entry.wrapper !== window &&
          !(entry.wrapper as HTMLElement).isConnected
        ) {
          destroy(entry);
          continue;
        }
        if (entry.wrapper === window && pageLocked()) {
          interrupt(entry);
          continue;
        }
        refresh(entry);
        if (!active.has(entry)) continue;
        entry.lenis.raf(time);
        if (entry.lenis.isScrolling !== "smooth") active.delete(entry);
      }
      if (active.size) frame = window.requestAnimationFrame(animate);
    };
    const getEntry = (
      wrapper: Window | HTMLElement,
      axis: SmoothScrollAxis,
    ) => {
      let entry = entries.get(wrapper);
      if (entry && entry.axis !== axis) {
        destroy(entry);
        entry = undefined;
      }
      if (!entry) {
        const root =
          wrapper === window
            ? document.documentElement
            : (wrapper as HTMLElement);
        if (
          root.classList.contains("lenis") &&
          !root.hasAttribute("data-launchpad-lenis")
        )
          return undefined;
        const lenis = new Lenis({
          wrapper,
          content: root,
          eventsTarget,
          autoRaf: false,
          autoResize: false,
          lerp: 0.12,
          smoothWheel: true,
          syncTouch: false,
          respectReducedMotion: true,
          orientation: axis === "x" ? "horizontal" : "vertical",
        });
        root.setAttribute("data-launchpad-lenis", "");
        entry = { lenis, wrapper, axis, ...metrics(wrapper, axis) };
        entries.set(wrapper, entry);
      }
      refresh(entry);
      return entry;
    };
    const onWheel = (event: WheelEvent) => {
      const intent = smoothWheelIntent(event, {
        width: window.innerWidth,
        height: window.innerHeight,
      });
      if (intent === undefined) {
        interruptAll();
        return;
      }
      const path = event
        .composedPath()
        .filter((node): node is HTMLElement => node instanceof HTMLElement);
      if (
        path.some(
          (node) =>
            nativeControls.has(node.tagName) ||
            node.isContentEditable ||
            node.hasAttribute("data-lenis-prevent") ||
            node.hasAttribute("data-lenis-prevent-wheel") ||
            node.hasAttribute(
              intent.axis === "x"
                ? "data-lenis-prevent-horizontal"
                : "data-lenis-prevent-vertical",
            ) ||
            (node.classList.contains("lenis") &&
              !node.hasAttribute("data-launchpad-lenis")),
        )
      ) {
        interruptAll();
        return;
      }
      const nodes = path.filter(
        (node) => node !== document.documentElement && node !== document.body,
      );
      const surfaces: SmoothScrollSurface[] = nodes.map((node) => {
        const style = window.getComputedStyle(node);
        return intent.axis === "x"
          ? {
              overflow: style.overflowX,
              overscroll: style.overscrollBehaviorX,
              position: node.scrollLeft,
              scrollSize: node.scrollWidth,
              clientSize: node.clientWidth,
            }
          : {
              overflow: style.overflowY,
              overscroll: style.overscrollBehaviorY,
              position: node.scrollTop,
              scrollSize: node.scrollHeight,
              clientSize: node.clientHeight,
            };
      });
      const target = smoothScrollTarget(
        surfaces,
        intent.delta,
        pageLocked(),
        intent.axis,
      );
      if (target === "native") {
        interruptAll();
        return;
      }
      const wrapper = target === "page" ? window : nodes[target];
      const entry = getEntry(wrapper, intent.axis);
      if (!entry || entry.lenis.limit <= 1) return;
      for (const other of active) if (other !== entry) interrupt(other);
      const normalized = smoothWheelIntent(event, {
        width: entry.size,
        height: entry.size,
      });
      if (normalized === undefined) return;
      event.preventDefault();
      // Prime the public RAF clock after idle time before starting a new tween.
      entry.lenis.raf(performance.now());
      entry.lenis.scrollTo(entry.lenis.targetScroll + normalized.delta, {
        programmatic: false,
        lerp: 0.12,
      });
      active.add(entry);
      if (frame === undefined) frame = window.requestAnimationFrame(animate);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (scrollKeys.has(event.key)) interruptAll();
    };
    const onVisibilityChange = () => {
      if (document.hidden) interruptAll();
    };
    const lockObserver = new MutationObserver(interruptAll);
    for (const node of [document.documentElement, document.body])
      lockObserver.observe(node, {
        attributes: true,
        attributeFilter: ["style", "data-base-ui-scroll-locked"],
      });
    const removalObserver = new MutationObserver((records) => {
      if (!records.some((record) => record.removedNodes.length)) return;
      for (const entry of entries.values())
        if (
          entry.wrapper !== window &&
          !(entry.wrapper as HTMLElement).isConnected
        )
          destroy(entry);
    });
    removalObserver.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("wheel", onWheel, { passive: false });
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", interruptAll, true);
    document.addEventListener("pointerdown", interruptAll, {
      passive: true,
      capture: true,
    });
    document.addEventListener("touchstart", interruptAll, {
      passive: true,
      capture: true,
    });
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("resize", interruptAll, { passive: true });
    return () => {
      interruptAll();
      lockObserver.disconnect();
      removalObserver.disconnect();
      document.removeEventListener("wheel", onWheel);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", interruptAll, true);
      document.removeEventListener("pointerdown", interruptAll, true);
      document.removeEventListener("touchstart", interruptAll, true);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("resize", interruptAll);
      for (const entry of entries.values()) destroy(entry);
    };
  }, [enabled, pathname]);
  return null;
}
