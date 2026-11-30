"use client";

import {
  type FocusEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useAnimationPreferences } from "./animation-preferences";
import {
  anchoredCarouselOffset,
  type CarouselItemPosition,
  carouselItemMotion,
  visibleCarouselKeys,
} from "./carousel-anchor";
import { createCarouselClock } from "./carousel-clock";
import { revealCarouselItem } from "./carousel-focus";
import { carouselEdges, carouselStep } from "./carousel-navigation";

/** Duplicated tracks ease toward their target speed; paused tracks become draggable lists. */
export function useGentleCarousel(
  speed = 24,
  { animateReorder = false }: { animateReorder?: boolean } = {},
) {
  const { allowed, systemReducedMotion } = useAnimationPreferences();
  const [supportsAnimation, setSupportsAnimation] = useState(true);
  const manual = !allowed("carousels") || !supportsAnimation;
  const smoothManual = allowed("updates") && allowed("scrolling");
  const trackRef = useRef<HTMLDivElement>(null);
  const firstListRef = useRef<HTMLUListElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [nodes, setNodes] = useState<{
    track: HTMLDivElement | null;
    list: HTMLUListElement | null;
    viewport: HTMLDivElement | null;
  }>({ track: null, list: null, viewport: null });
  const attachTrack = useCallback((node: HTMLDivElement | null) => {
    trackRef.current = node;
    setNodes((current) =>
      current.track === node ? current : { ...current, track: node },
    );
  }, []);
  const attachList = useCallback((node: HTMLUListElement | null) => {
    firstListRef.current = node;
    setNodes((current) =>
      current.list === node ? current : { ...current, list: node },
    );
  }, []);
  const attachViewport = useCallback((node: HTMLDivElement | null) => {
    viewportRef.current = node;
    setNodes((current) =>
      current.viewport === node ? current : { ...current, viewport: node },
    );
  }, []);
  const hovered = useRef(false);
  const focused = useRef(false);
  const controlsRoot = useRef<HTMLDivElement | null>(null);
  const offset = useRef(0);
  const speedRef = useRef(speed);
  const clockRef = useRef<ReturnType<typeof createCarouselClock> | null>(null);
  const syncRuntime = useRef(() => {});
  const positions = useRef<readonly CarouselItemPosition[]>([]);
  const width = useRef(0);
  const viewportWidth = useRef(0);
  const shortTrack = useRef(false);
  const previousManual = useRef(manual);
  const animateItems = useRef(false);
  const itemAnimations = useRef(new Map<HTMLElement, Animation>());
  const motion = useRef<{
    animation: Animation | null;
    target: number;
  } | null>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });
  const reconcileAfterMotion = useRef(() => {});
  const readOffset = useCallback(() => {
    if (motion.current && trackRef.current) {
      const transform = getComputedStyle(trackRef.current).transform;
      return transform === "none" ? 0 : -new DOMMatrixReadOnly(transform).m41;
    }
    return manual || focused.current || shortTrack.current
      ? (viewportRef.current?.scrollLeft ?? offset.current)
      : (clockRef.current?.readOffset() ?? offset.current);
  }, [manual]);
  const updateEdges = useCallback(() => {
    const next = carouselEdges(
      readOffset(),
      width.current,
      viewportWidth.current,
    );
    setEdges((current) =>
      current.previous === next.previous && current.next === next.next
        ? current
        : next,
    );
  }, [readOffset]);
  const stopMotion = useCallback(() => {
    const current = readOffset();
    if (!motion.current) return current;
    motion.current.animation?.cancel();
    motion.current = null;
    offset.current = current;
    const track = trackRef.current;
    const viewport = viewportRef.current;
    if (track) {
      for (const copy of track.children) {
        if (copy !== firstListRef.current && copy instanceof HTMLElement)
          copy.style.display = shortTrack.current ? "none" : "";
      }
      track.style.setProperty(
        "--carousel-offset",
        manual ? "0px" : `${-current}px`,
      );
    }
    if (manual && viewport) viewport.scrollLeft = current;
    return current;
  }, [manual, readOffset]);
  const animateTo = useCallback(
    (target: number, initial?: number, returning = false) => {
      const track = trackRef.current;
      const viewport = viewportRef.current;
      if (!track || !viewport) return;
      const from = initial ?? stopMotion();
      const movement = { animation: null as Animation | null, target };
      motion.current = movement;
      // The looping clock yields to this finite movement, then resumes from
      // its destination. Hover slowdown remains a separate clock concern.
      clockRef.current?.sync();
      viewport.scrollLeft = 0;
      track.style.setProperty("--carousel-offset", `${-from}px`);
      if (returning) {
        for (const copy of track.children) {
          if (copy !== firstListRef.current && copy instanceof HTMLElement)
            copy.style.display = shortTrack.current ? "none" : "flex";
        }
      }
      const finish = () => {
        if (motion.current !== movement) return;
        offset.current = target;
        track.style.setProperty(
          "--carousel-offset",
          manual ? "0px" : `${-target}px`,
        );
        viewport.scrollLeft = manual ? target : 0;
        movement.animation?.cancel();
        motion.current = null;
        for (const copy of track.children) {
          if (copy !== firstListRef.current && copy instanceof HTMLElement)
            copy.style.display = shortTrack.current ? "none" : "";
        }
        clockRef.current?.setGeometry(width.current, speedRef.current, target);
        reconcileAfterMotion.current();
        syncRuntime.current();
        updateEdges();
      };
      if (
        systemReducedMotion ||
        (!returning && !smoothManual) ||
        typeof track.animate !== "function" ||
        Math.abs(from - target) < 1
      ) {
        finish();
        return;
      }
      movement.animation = track.animate(
        [
          { transform: `translate3d(${-from}px, 0, 0)` },
          { transform: `translate3d(${-target}px, 0, 0)` },
        ],

        {
          duration: 460,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "both",
        },
      );
      movement.animation.onfinish = finish;
      syncRuntime.current();
    },
    [manual, smoothManual, stopMotion, systemReducedMotion, updateEdges],
  );
  const updates = animateReorder && allowed("updates");
  const cancelItemAnimations = useCallback(() => {
    for (const animation of itemAnimations.current.values()) animation.cancel();
    itemAnimations.current.clear();
  }, []);
  useLayoutEffect(() => {
    animateItems.current = updates;
    if (!updates) cancelItemAnimations();
  }, [updates, cancelItemAnimations]);
  useEffect(() => cancelItemAnimations, [cancelItemAnimations]);
  useLayoutEffect(() => {
    speedRef.current = speed;
    const clock = clockRef.current;
    if (clock) clock.setGeometry(width.current, speed, clock.readOffset());
    syncRuntime.current();
  }, [speed]);
  const drag = useRef<{
    id: number;
    x: number;
    scroll: number;
    active: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const reconcile = useCallback(() => {
    const list = firstListRef.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (
      !list ||
      !viewport ||
      !track ||
      previousManual.current !== manual ||
      motion.current
    )
      return;
    const containsFocus = viewport.contains(document.activeElement);
    const resumedFromFocus = focused.current && !containsFocus && !manual;
    // Removing a focused token can omit a blur event. Resume from its native
    // position instead of keeping the carousel paused or restoring an old offset.
    if (resumedFromFocus) {
      offset.current = viewport.scrollLeft;
      viewport.scrollLeft = 0;
      track.style.setProperty("--carousel-offset", `${-offset.current}px`);
    }
    focused.current = containsFocus;
    const listBox = list.getBoundingClientRect();
    shortTrack.current = listBox.width <= viewport.clientWidth + 1;
    // A full cycle must cover the viewport before two copies can loop safely.
    // Short feeds remain one static row; arrivals can fill its unused space.
    for (const copy of track.children) {
      if (copy !== list && copy instanceof HTMLElement)
        copy.style.display = shortTrack.current ? "none" : "";
    }
    const next = Array.from(list.children).flatMap((element) => {
      const key = element.getAttribute("data-carousel-key");
      if (!key) return [];
      const box = element.getBoundingClientRect();
      return [{ key, left: box.left - listBox.left, width: box.width }];
    });
    const native = manual || focused.current || shortTrack.current;
    const previousOffset = native
      ? viewport.scrollLeft
      : resumedFromFocus
        ? offset.current
        : (clockRef.current?.readOffset() ?? offset.current);
    const activeItem = containsFocus
      ? document.activeElement?.closest("[data-carousel-key]")
      : null;
    const nextOffset = anchoredCarouselOffset(
      positions.current,
      next,
      previousOffset,
      viewport.clientWidth,
      listBox.width,
      !native,
      width.current,
      activeItem?.getAttribute("data-carousel-key") ?? undefined,
    );
    const previous = positions.current;
    const previousWidth = width.current;
    const changed =
      previous.length > 0 &&
      (previousWidth !== listBox.width ||
        previous.length !== next.length ||
        previous.some(
          (item, index) =>
            item.key !== next[index]?.key ||
            item.left !== next[index]?.left ||
            item.width !== next[index]?.width,
        ));
    const elements = changed
      ? Array.from(track.querySelectorAll<HTMLElement>("[data-carousel-item]"))
      : [];
    // Read in-flight item transforms before cancelling, so another live update
    // can continue from the current frame instead of returning to its start.
    const visual = elements.map((element) => {
      const item = element.closest<HTMLElement>("[data-carousel-key]");
      return {
        element,
        key: item?.getAttribute("data-carousel-key"),
        copy: item?.parentElement === list ? 0 : 1,
        shift: item
          ? element.getBoundingClientRect().left -
            item.getBoundingClientRect().left
          : 0,
        opacity: Number.parseFloat(getComputedStyle(element).opacity),
      };
    });
    if (changed) cancelItemAnimations();
    positions.current = next;
    width.current = listBox.width;
    viewportWidth.current = viewport.clientWidth;
    if (native) {
      const previousScroll = viewport.scrollLeft;
      viewport.scrollLeft = nextOffset;
      const appliedDelta = viewport.scrollLeft - previousScroll;
      if (drag.current) drag.current.scroll += appliedDelta;
      offset.current = viewport.scrollLeft;
      track.style.setProperty("--carousel-offset", "0px");
    } else {
      offset.current = nextOffset;
      track.style.setProperty("--carousel-offset", `${-nextOffset}px`);
    }
    clockRef.current?.setGeometry(
      width.current,
      speedRef.current,
      offset.current,
    );
    updateEdges();
    if (changed && animateItems.current) {
      const oldByKey = new Map(previous.map((item) => [item.key, item]));
      const nextByKey = new Map(next.map((item) => [item.key, item]));
      const appliedOffset = native ? viewport.scrollLeft : nextOffset;
      for (const { element, key, copy } of visual) {
        if (!key || typeof element.animate !== "function") continue;
        const before = oldByKey.get(key);
        const after = nextByKey.get(key);
        if (!after) continue;
        const motion = before
          ? carouselItemMotion(
              before,
              after,
              previousOffset,
              appliedOffset,
              previousWidth,
              listBox.width,
              !native,
              viewport.clientWidth,
              copy,
            )
          : undefined;
        if (before && !motion) continue;
        const from = visual.find(
          (item) =>
            item.key === key && item.copy === (motion?.previousCopy ?? copy),
        );
        const delta = (motion?.shift ?? 0) + (from?.shift ?? 0);
        const opacity = before ? (from?.opacity ?? 1) : 0;
        if (before && Math.abs(delta) < 0.5 && opacity >= 1) continue;
        // Opposite horizontal swaps cross and obscure each other's text. Hold
        // the old slot while fading, move only while invisible, then reveal the
        // new rank. The anchored card and track keep their current position.
        const animation = element.animate(
          [
            {
              transform: `translateX(${delta}px)`,
              opacity,
            },
            { transform: `translateX(${delta}px)`, opacity: 0, offset: 0.45 },
            { transform: "translateX(0px)", opacity: 0, offset: 0.45 },
            { transform: "translateX(0px)", opacity: 1 },
          ],

          { duration: 280, easing: "ease-in-out" },
        );
        itemAnimations.current.set(element, animation);
        animation.onfinish = () => {
          if (itemAnimations.current.get(element) === animation) {
            itemAnimations.current.delete(element);
            animation.cancel();
          }
        };
      }
    }
  }, [manual, cancelItemAnimations, updateEdges]);
  useLayoutEffect(() => {
    reconcileAfterMotion.current = reconcile;
  }, [reconcile]);
  // DOM order and actual item/viewport sizes invalidate geometry. Numeric
  // glyph/React updates that keep those sizes no longer measure the whole track.
  useLayoutEffect(() => {
    const { track, list, viewport } = nodes;
    if (!track || !list || !viewport) return;
    if (typeof track.animate !== "function" && !manual) {
      setSupportsAnimation(false);
      return;
    }
    const returning = !previousManual.current && manual;
    const returnFrom = offset.current;
    if (previousManual.current !== manual) {
      // Native zero is a real position too. Transfer it before geometry
      // reconciliation so resuming never restores an older automatic offset.
      offset.current =
        previousManual.current || focused.current
          ? viewport.scrollLeft
          : offset.current;
      track.style.setProperty(
        "--carousel-offset",
        manual ? "0px" : `${-offset.current}px`,
      );
      viewport.scrollLeft = manual ? offset.current : 0;
      if (returning) {
        offset.current = 0;
        viewport.scrollLeft = 0;
      }
      previousManual.current = manual;
    }
    const trackStyle = track.style;
    if (manual) {
      trackStyle.setProperty("--carousel-offset", "0px");
      viewport.scrollLeft = Math.min(
        offset.current,
        Math.max(0, viewport.scrollWidth - viewport.clientWidth),
      );
    } else if (viewport.scrollLeft > 0) {
      offset.current = viewport.scrollLeft;
      viewport.scrollLeft = 0;
    }
    let inViewport = typeof IntersectionObserver === "undefined";
    let disposed = false;
    let dirty = false;
    let geometryFrame: number | undefined;
    const clock = createCarouselClock({
      read: () => ({
        paused:
          hovered.current ||
          !!controlsRoot.current?.contains(document.activeElement),
        blocked: document.hidden || !inViewport,
        native:
          manual || focused.current || shortTrack.current || !!motion.current,
      }),
      create: (distance, duration) => {
        const keyframes = (nextWidth: number) => [
          { transform: "translate3d(0px, 0, 0)" },
          { transform: `translate3d(${-nextWidth}px, 0, 0)` },
        ];

        const animation = track.animate(keyframes(distance), {
          duration,
          iterations: Infinity,
          easing: "linear",
        });
        animation.pause();
        return {
          time: () =>
            typeof animation.currentTime === "number"
              ? animation.currentTime
              : 0,
          seek: (time) => {
            animation.currentTime = time;
          },
          retime: (nextWidth, nextDuration) => {
            const effect = animation.effect as KeyframeEffect;
            effect.setKeyframes(keyframes(nextWidth));
            effect.updateTiming({ duration: nextDuration });
          },
          rate: (value) => animation.updatePlaybackRate(value),
          play: () => animation.play(),
          pause: () => animation.pause(),
          cancel: () => animation.cancel(),
        };
      },
      request: (callback) => window.requestAnimationFrame(callback),
      cancel: (frame) => window.cancelAnimationFrame(frame),
    });
    // A recreated runtime must start at the captured native/animated phase,
    // before its first reconciliation reads the new controller's position.
    clock.setGeometry(width.current, speedRef.current, offset.current);
    clockRef.current = clock;
    const scheduleGeometry = () => {
      if (disposed) return;
      dirty = true;
      if (geometryFrame !== undefined || document.hidden || !inViewport) return;
      geometryFrame = window.requestAnimationFrame(() => {
        geometryFrame = undefined;
        if (disposed || document.hidden || !inViewport) return;
        dirty = false;
        reconcile();
        clock.sync();
      });
    };
    const sync = () => {
      if (disposed) return;
      if (document.hidden || !inViewport) {
        if (geometryFrame !== undefined)
          window.cancelAnimationFrame(geometryFrame);
        geometryFrame = undefined;
        cancelItemAnimations();
      } else if (dirty) scheduleGeometry();
      if (motion.current?.animation) {
        if (document.hidden || !inViewport) motion.current.animation.pause();
        else motion.current.animation.play();
      }
      clock.sync();
    };
    syncRuntime.current = sync;
    const resize = new ResizeObserver(scheduleGeometry);
    const observed = new Set<Element>();
    const observeItems = () => {
      const current = new Set(list.children);
      for (const element of observed) {
        if (!current.has(element)) {
          resize.unobserve(element);
          observed.delete(element);
        }
      }
      for (const element of current) {
        if (!observed.has(element)) {
          observed.add(element);
          resize.observe(element);
        }
      }
    };
    resize.observe(list);
    resize.observe(viewport);
    observeItems();
    const mutation = new MutationObserver(() => {
      if (disposed) return;
      observeItems();
      scheduleGeometry();
    });
    // Only direct keyed-item insertion/removal/reorder matters. Descendant
    // digit animations must not invalidate carousel geometry each frame.
    mutation.observe(list, { childList: true });
    const intersection =
      typeof IntersectionObserver === "undefined"
        ? undefined
        : new IntersectionObserver((entries) => {
            if (disposed) return;
            inViewport = entries.some((entry) => entry.isIntersecting);
            sync();
          });
    intersection?.observe(viewport);
    document.addEventListener("visibilitychange", sync);
    viewport.addEventListener("scroll", updateEdges, { passive: true });
    reconcile();
    if (returning && returnFrom > 1) animateTo(0, returnFrom, true);
    clock.sync();
    // No steady measurement loop: only refresh the initial edge after the
    // native animation has actually moved, and whenever a user approaches it.
    const initialEdge = window.setTimeout(updateEdges, 350);
    return () => {
      disposed = true;
      offset.current = motion.current
        ? stopMotion()
        : manual || focused.current
          ? viewport.scrollLeft
          : clock.readOffset();
      clock.dispose();
      if (clockRef.current === clock) {
        clockRef.current = null;
        syncRuntime.current = () => {};
      }
      if (geometryFrame !== undefined)
        window.cancelAnimationFrame(geometryFrame);
      resize.disconnect();
      mutation.disconnect();
      intersection?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      viewport.removeEventListener("scroll", updateEdges);
      window.clearTimeout(initialEdge);
      for (const copy of track.children) {
        if (copy !== list && copy instanceof HTMLElement)
          copy.style.display = "";
      }
    };
  }, [
    manual,
    nodes,
    reconcile,
    cancelItemAnimations,
    animateTo,
    stopMotion,
    updateEdges,
  ]);
  const readVisibleKeys = useCallback(() => {
    const native = manual || focused.current || shortTrack.current;
    const currentOffset = readOffset();
    return visibleCarouselKeys(
      positions.current,
      currentOffset,
      viewportWidth.current,
      width.current,
      !native,
    );
  }, [manual, readOffset]);
  return {
    manual,
    edges,
    trackRef: attachTrack,
    firstListRef: attachList,
    viewportRef: attachViewport,
    readVisibleKeys,
    move(direction: number) {
      const viewport = viewportRef.current;
      const card = firstListRef.current?.firstElementChild;
      const current = stopMotion();
      const target = carouselStep(
        current,
        direction,
        card ? card.getBoundingClientRect().width + 12 : 300,
        width.current,
        viewportWidth.current,
      );
      if (manual || focused.current) {
        viewport?.scrollTo({
          left: target,
          behavior: smoothManual ? "smooth" : "instant",
        });
      } else animateTo(target, current);
    },
    controlFocusProps: {
      onFocusCapture: (event: FocusEvent<HTMLDivElement>) => {
        controlsRoot.current = event.currentTarget;
        syncRuntime.current();
        updateEdges();
      },
      onBlurCapture: (event: FocusEvent<HTMLDivElement>) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        controlsRoot.current = null;
        syncRuntime.current();
        updateEdges();
      },
    },
    hoverProps: {
      onMouseEnter: () => {
        hovered.current = true;
        syncRuntime.current();
        updateEdges();
      },
      onMouseLeave: () => {
        hovered.current = false;
        syncRuntime.current();
        updateEdges();
      },
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === "touch") {
          hovered.current = true;
          syncRuntime.current();
        }
      },
      onPointerUp: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === "touch") {
          hovered.current = false;
          syncRuntime.current();
        }
      },
      onPointerCancel: () => {
        hovered.current = false;
        syncRuntime.current();
      },
    },
    focusProps: {
      onBlurCapture: (event: FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          if (!manual) {
            offset.current = event.currentTarget.scrollLeft;
            clockRef.current?.setGeometry(
              width.current,
              speedRef.current,
              offset.current,
            );
            event.currentTarget.scrollLeft = 0;
            trackRef.current?.style.setProperty(
              "--carousel-offset",
              `${-offset.current}px`,
            );
          }
          focused.current = false;
          syncRuntime.current();
        }
      },
      onFocusCapture: (event: FocusEvent<HTMLElement>) => {
        if (!manual && !focused.current) {
          offset.current = stopMotion();
          focused.current = true;
          clockRef.current?.sync();
          trackRef.current?.style.setProperty("--carousel-offset", "0px");
          event.currentTarget.scrollLeft = offset.current;
        }
        focused.current = true;
        syncRuntime.current();
        revealCarouselItem(event);
      },
    },
    dragProps: {
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        if (!manual || event.button !== 0) return;
        suppressClick.current = false;
        drag.current = {
          id: event.pointerId,
          x: event.clientX,
          scroll: event.currentTarget.scrollLeft,
          active: false,
        };
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        const current = drag.current;
        if (!manual || !current || current.id !== event.pointerId) return;
        const delta = event.clientX - current.x;
        if (!current.active && Math.abs(delta) > 5) {
          current.active = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        if (current.active) {
          event.preventDefault();
          suppressClick.current = true;
          event.currentTarget.scrollLeft = current.scroll - delta;
        }
      },
      onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
        drag.current = null;
      },
      onPointerCancel: () => {
        drag.current = null;
        suppressClick.current = false;
      },
      onClickCapture: (event: React.MouseEvent<HTMLDivElement>) => {
        if (suppressClick.current) {
          event.preventDefault();
          event.stopPropagation();
          suppressClick.current = false;
        }
      },
      onDragStart: (event: React.DragEvent<HTMLDivElement>) => {
        if (manual) event.preventDefault();
      },
    },
  };
}
