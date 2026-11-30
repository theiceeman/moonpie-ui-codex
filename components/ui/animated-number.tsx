"use client";

import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { tokenizeAnimatedNumber } from "@/lib/animated-number-digits";
import { cn } from "@/lib/utils";
import styles from "./animated-number.module.css";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
type NumberVisibility = { visible: boolean; active: Set<() => void> };
const observed = new Map<Element, NumberVisibility>();
let observer: IntersectionObserver | undefined;
const activeStops = new Set<() => void>();
function stopHidden() {
  if (document.hidden) for (const stop of [...activeStops]) stop();
}
function trackActive(stop: () => void, visibility: NumberVisibility) {
  if (!activeStops.size)
    document.addEventListener("visibilitychange", stopHidden);
  activeStops.add(stop);
  visibility.active.add(stop);
  return () => {
    activeStops.delete(stop);
    visibility.active.delete(stop);
    if (!activeStops.size)
      document.removeEventListener("visibilitychange", stopHidden);
  };
}
function observeNumber(element: Element, visibility: NumberVisibility) {
  if (typeof IntersectionObserver === "undefined") return () => {};
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const state = observed.get(entry.target);
      if (!state) continue;
      state.visible = entry.isIntersecting;
      if (!state.visible) for (const stop of [...state.active]) stop();
    }
  });
  observed.set(element, visibility);
  observer.observe(element);
  return () => {
    for (const stop of [...visibility.active]) stop();
    observed.delete(element);
    observer?.unobserve(element);
    if (!observed.size) {
      observer?.disconnect();
      observer = undefined;
    }
  };
}

/** Only changed digit places move; punctuation, units and unchanged digits stay put. */
export function AnimatedNumber({
  value,
  className,
  disabled = false,
  locale,
}: {
  value: string;
  className?: string;
  disabled?: boolean;
  locale?: string;
}) {
  const preferences = useOptionalAnimationPreferences();
  const [standaloneReducedMotion, setStandaloneReducedMotion] = useState(false);
  const enabled =
    !disabled &&
    !standaloneReducedMotion &&
    (preferences?.allowed("updates") ?? true);
  useEffect(() => {
    if (preferences) return;
    const media = window.matchMedia(reducedMotionQuery);
    const update = () => setStandaloneReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [preferences]);
  return enabled ? (
    <AnimatedDigits className={className} locale={locale} value={value} />
  ) : (
    <span className={cn(styles.root, className)} data-animated-number>
      {value}
    </span>
  );
}

const AnimatedDigits = memo(function AnimatedDigits({
  value,
  className,
  locale,
}: {
  value: string;
  className?: string;
  locale?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const visibility = useRef<NumberVisibility>({
    visible: true,
    active: new Set(),
  });
  const tokens = useMemo(
    () => tokenizeAnimatedNumber(value, { locale }),
    [value, locale],
  );
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const element = root.current;
    if (element) return observeNumber(element, visibility.current);
  }, []);
  return (
    <span
      className={cn(styles.root, className)}
      data-animated-number
      ref={root}
    >
      <span aria-hidden="true" data-number-visual>
        {tokens.map((token) =>
          token.digit ? (
            <AnimatedDigit
              enter={mounted}
              key={token.key}
              value={token.text}
              visibility={visibility}
            />
          ) : (
            <Fragment key={token.key}>{token.text}</Fragment>
          ),
        )}
      </span>
      <span className={cn("sr-only", styles.readout)}>{value}</span>
    </span>
  );
});

const AnimatedDigit = memo(function AnimatedDigit({
  value,
  visibility,
  enter,
}: {
  value: string;
  visibility: { current: NumberVisibility };
  enter: boolean;
}) {
  const root = useRef<HTMLSpanElement>(null);
  const current = useRef<HTMLSpanElement>(null);
  const outgoing = useRef<HTMLSpanElement>(null);
  const previous = useRef<string | undefined>(enter ? undefined : value);
  const active = useRef<Animation[]>([]);
  const removeVisibilityListener = useRef<(() => void) | undefined>(undefined);
  const stop = useCallback(() => {
    for (const animation of active.current) {
      animation.onfinish = null;
      animation.cancel();
    }
    active.current = [];
    removeVisibilityListener.current?.();
    removeVisibilityListener.current = undefined;
    root.current?.removeAttribute("data-changing");
    if (outgoing.current) outgoing.current.textContent = "";
  }, []);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = value;
    if (before === value) return;
    const next = current.current;
    const old = outgoing.current;
    const frame = root.current;
    const presentation =
      next && active.current.length ? getComputedStyle(next) : undefined;
    const start = presentation
      ? { transform: presentation.transform, opacity: presentation.opacity }
      : { transform: "translateY(0.2em)", opacity: 0.35 };
    stop();
    if (
      !visibility.current.visible ||
      !next ||
      !old ||
      !frame ||
      document.hidden ||
      typeof next.animate !== "function"
    )
      return;
    frame.dataset.changing = "";
    const timing = { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
    const animations: Animation[] = [];
    if (before !== undefined) {
      old.textContent = before;
      animations.push(
        old.animate(
          [
            presentation ? start : { transform: "translateY(0)", opacity: 1 },
            { transform: "translateY(-0.2em)", opacity: 0 },
          ],

          timing,
        ),
      );
    }
    const entering = next.animate(
      [start, { transform: "translateY(0)", opacity: 1 }],
      timing,
    );
    animations.push(entering);
    active.current = animations;
    entering.onfinish = () => {
      if (active.current.at(-1) === entering) stop();
    };
    removeVisibilityListener.current = trackActive(stop, visibility.current);
  }, [value, visibility, stop]);
  useEffect(() => stop, [stop]);
  return (
    <span className={styles.digit} data-animated-digit ref={root}>
      <span aria-hidden="true" className={styles.outgoing} ref={outgoing} />
      <span className={styles.current} ref={current}>
        {value}
      </span>
    </span>
  );
});
