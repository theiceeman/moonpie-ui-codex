"use client";

import { useReducedMotion } from "framer-motion";
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { cn } from "@/lib/utils";

/** Animate natural content height without scaling text or remounting children. */
export function AutoHeight({
  as: Surface = "div",
  className,
  children,
  ...props
}: ComponentProps<"div"> & { as?: "div" | "section" }) {
  const preferences = useOptionalAnimationPreferences();
  const reducedMotion = useReducedMotion();
  const enabled =
    !reducedMotion && (preferences ? preferences.allowed("updates") : true);
  const rootRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const previousHeight = useRef<number | undefined>(undefined);
  const animationRef = useRef<Animation | undefined>(undefined);
  const resize = useCallback(() => {
    const root = rootRef.current;
    const content = contentRef.current;
    if (!root || !content) return;
    const beforeBox = root.getBoundingClientRect();
    // Mounted inactive tab drafts have no layout. Keep their last real size
    // rather than treating a hidden panel's padding as its natural height.
    if (!beforeBox.width) return;
    const style = getComputedStyle(root);
    const inset = [
      style.paddingTop,
      style.paddingBottom,
      style.borderTopWidth,
      style.borderBottomWidth,
    ].reduce((sum, value) => sum + (Number.parseFloat(value) || 0), 0);
    const next = content.getBoundingClientRect().height + inset;
    if (next === previousHeight.current) return;
    const before = beforeBox.height;
    animationRef.current?.cancel();
    root.style.height = `${next}px`;
    root.style.overflow = "";
    const animate =
      enabled &&
      previousHeight.current !== undefined &&
      Math.abs(next - before) > 0.5 &&
      typeof root.animate === "function";
    previousHeight.current = next;
    if (!animate) return;
    root.style.overflow = "clip";
    const animation = root.animate(
      [{ height: `${before}px` }, { height: `${next}px` }],
      { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    animationRef.current = animation;
    animation.onfinish = () => {
      if (animationRef.current !== animation) return;
      animationRef.current = undefined;
      root.style.overflow = "";
      animation.cancel();
    };
  }, [enabled]);
  useLayoutEffect(resize);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const content = contentRef.current;
    if (!root || !content) return;
    const observer = new ResizeObserver(resize);
    observer.observe(content);
    observer.observe(root);
    return () => observer.disconnect();
  }, [resize]);
  useEffect(() => {
    if (enabled) return;
    animationRef.current?.cancel();
    animationRef.current = undefined;
    if (rootRef.current) rootRef.current.style.overflow = "";
  }, [enabled]);
  useEffect(() => () => animationRef.current?.cancel(), []);
  return (
    <Surface
      {...props}
      className={cn("box-border w-full min-w-0", className)}
      data-slot="auto-height"
      ref={(node) => {
        rootRef.current = node;
      }}
    >
      <div className="flow-root w-full min-w-0" ref={contentRef}>
        {children}
      </div>
    </Surface>
  );
}
