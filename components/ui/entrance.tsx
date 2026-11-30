"use client";

import { useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useNavigationEntranceReady } from "@/components/layout/navigation-content";

/** Visible SSR/pending content; one subtle entrance follows critical readiness. */
export function Entrance({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string /** Optional delay in seconds. */;
  delay?: number;
}) {
  const preferences = useOptionalAnimationPreferences();
  const ready = useNavigationEntranceReady();
  const reducedMotion = useReducedMotion();
  const enabled =
    !reducedMotion && (preferences ? preferences.allowed("entrances") : true);
  const root = useRef<HTMLDivElement>(null);
  const entered = useRef(false);
  const animation = useRef<Animation | undefined>(undefined);
  useLayoutEffect(() => {
    if (!ready || entered.current) return;
    entered.current = true;
    if (!enabled || !root.current?.animate) return;
    const current = root.current.animate(
      [
        { opacity: 0.72, filter: "blur(1px)", transform: "translateY(4px)" },
        { opacity: 1, filter: "blur(0px)", transform: "translateY(0)" },
      ],

      {
        duration: 300,
        delay: Number.isFinite(delay) ? Math.max(0, delay) * 1000 : 0,
        easing: "ease-out",
        fill: "backwards",
      },
    );
    animation.current = current;
    current.onfinish = () => {
      if (animation.current !== current) return;
      animation.current = undefined;
      current.cancel();
    };
  }, [ready, enabled, delay]);
  useEffect(() => {
    if (enabled) return;
    animation.current?.cancel();
    animation.current = undefined;
  }, [enabled]);
  useEffect(() => () => animation.current?.cancel(), []);
  return (
    <div className={className} ref={root}>
      {children}
    </div>
  );
}
