"use client";

import { useEffect, useRef } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { cn } from "@/lib/utils";
import styles from "./overflow-label.module.css";

/** Reveal clipped text on deliberate hover/focus, then ease back from its current position. */
export function OverflowLabel({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  const container = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const preferences = useOptionalAnimationPreferences();
  const enabled = preferences?.allowed("carousels") ?? true;

  useEffect(() => {
    const outer = container.current;
    const inner = text.current;
    if (!outer || !inner || !children || typeof inner.animate !== "function")
      return;

    const trigger =
      outer.closest<HTMLElement>("button, a, [role='tab']") ?? outer;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hover = window.matchMedia("(any-hover: hover)");
    let animation: Animation | undefined;
    let generation = 0;
    let disposed = false;
    let distance = 0;
    let pointerInside = false;
    let windowActive = document.hasFocus();
    let mode: "idle" | "loop" | "return" = "idle";

    const offset = () => {
      const transform = getComputedStyle(inner).transform;
      if (transform === "none") return 0;
      const value = new DOMMatrixReadOnly(transform).m41;
      return Number.isFinite(value) ? value : 0;
    };

    // Capture the rendered position before cancelling, including mid-return re-entry.
    const freeze = () => {
      const current = offset();
      generation += 1;
      const previous = animation;
      animation = undefined;
      inner.style.transform = `translateX(${current}px)`;
      previous?.cancel();
      return current;
    };

    const rest = () => {
      freeze();
      mode = "idle";
      inner.style.removeProperty("transform");
      inner.style.removeProperty("will-change");
      delete outer.dataset.moving;
    };

    const permitted = () =>
      enabled && windowActive && !reducedMotion.matches && !document.hidden;
    const hasIntent = () =>
      (pointerInside && hover.matches && trigger.matches(":hover")) ||
      trigger.matches(":focus-visible") ||
      Boolean(trigger.querySelector(":focus-visible"));

    const move = (
      from: number,
      to: number,
      returning: boolean,
      onFinish: () => void,
    ) => {
      const run = generation;
      const travel = Math.abs(to - from);
      const duration = returning
        ? Math.min(420, Math.max(160, travel * 4))
        : Math.max(1000, (travel / 28) * 1000);
      const hold = returning ? 0 : 240;
      const total = duration + hold * 2;
      outer.dataset.moving = "true";
      inner.style.willChange = "transform";
      const current = inner.animate(
        [
          { transform: `translateX(${from}px)`, offset: 0 },
          { transform: `translateX(${from}px)`, offset: hold / total },
          { transform: `translateX(${to}px)`, offset: 1 - hold / total },
          { transform: `translateX(${to}px)`, offset: 1 },
        ],

        {
          duration: total,
          easing: returning ? "cubic-bezier(0.22, 1, 0.36, 1)" : "ease-in-out",
          fill: "forwards",
        },
      );
      animation = current;
      void current.finished.then(
        () => {
          if (disposed || run !== generation || animation !== current) return;
          inner.style.transform = `translateX(${to}px)`;
          animation = undefined;
          current.cancel();
          onFinish();
        },
        () => {
          // Cancellation is expected whenever intent, size or motion settings change.
        },
      );
    };

    const loop = (from: number, toEnd: boolean) => {
      if (!permitted() || !hasIntent() || distance <= 1) {
        reconcile();
        return;
      }
      move(from, toEnd ? -distance : 0, false, () =>
        loop(toEnd ? -distance : 0, !toEnd),
      );
    };

    function reconcile(force = false) {
      if (disposed) return;
      if (!permitted()) {
        rest();
        return;
      }
      if (distance > 1 && hasIntent()) {
        if (mode === "loop" && !force) return;
        const current = freeze();
        mode = "loop";
        loop(current, current > -distance + 1);
      } else if (mode !== "return") {
        const current = freeze();
        if (Math.abs(current) <= 0.1) {
          rest();
          return;
        }
        mode = "return";
        move(current, 0, true, rest);
      }
    }

    const measure = () => {
      if (disposed) return;
      const next =
        outer.clientWidth > 1
          ? Math.max(0, inner.scrollWidth - outer.clientWidth)
          : 0;
      if (Math.abs(next - distance) <= 0.5) return;
      distance = next;
      reconcile(true);
    };
    const onPointerEnter = (event: PointerEvent) => {
      pointerInside =
        hover.matches &&
        (event.pointerType === "mouse" || event.pointerType === "pen");
      reconcile();
    };
    const onPointerLeave = () => {
      pointerInside = false;
      reconcile();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch") pointerInside = false;
      queueMicrotask(reconcile);
    };
    const onFocusChange = () => queueMicrotask(reconcile);
    const onVisibilityChange = () => {
      if (document.hidden) rest();
      else {
        measure();
        reconcile();
      }
    };
    const onWindowBlur = () => {
      windowActive = false;
      pointerInside = false;
      rest();
    };
    const onWindowFocus = () => {
      windowActive = true;
      reconcile();
    };
    const onMotionChange = () => reconcile();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    trigger.addEventListener("pointerenter", onPointerEnter);
    trigger.addEventListener("pointerleave", onPointerLeave);
    trigger.addEventListener("pointercancel", onPointerLeave);
    trigger.addEventListener("pointerdown", onPointerDown);
    trigger.addEventListener("focusin", onFocusChange);
    trigger.addEventListener("focusout", onFocusChange);
    reducedMotion.addEventListener("change", onMotionChange);
    hover.addEventListener("change", onMotionChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.fonts.addEventListener("loadingdone", measure);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);
    void document.fonts.ready.then(measure, () => {});
    measure();

    return () => {
      disposed = true;
      observer.disconnect();
      trigger.removeEventListener("pointerenter", onPointerEnter);
      trigger.removeEventListener("pointerleave", onPointerLeave);
      trigger.removeEventListener("pointercancel", onPointerLeave);
      trigger.removeEventListener("pointerdown", onPointerDown);
      trigger.removeEventListener("focusin", onFocusChange);
      trigger.removeEventListener("focusout", onFocusChange);
      reducedMotion.removeEventListener("change", onMotionChange);
      hover.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.fonts.removeEventListener("loadingdone", measure);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      rest();
    };
  }, [children, enabled]);

  return (
    <span className={cn(styles.label, className)} ref={container}>
      <span className={styles.ink} ref={text}>
        {children}
      </span>
    </span>
  );
}
