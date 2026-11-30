"use client";

import { useReducedMotion } from "framer-motion";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { AutoHeight } from "./auto-height";
import styles from "./tab-panels.module.css";

/** Keeps mounted tab drafts while smoothly changing the active panel's height. */
export function TabPanels({
  value,
  children,
}: {
  value: string;
  children: ReactNode;
}) {
  const preferences = useOptionalAnimationPreferences();
  const reducedMotion = useReducedMotion();
  const enabled =
    !reducedMotion && (preferences ? preferences.allowed("updates") : true);
  const contentRef = useRef<HTMLDivElement>(null);
  const previousValue = useRef(value);
  const fadeAnimation = useRef<Animation | undefined>(undefined);
  useLayoutEffect(() => {
    if (previousValue.current === value) return;
    previousValue.current = value;
    fadeAnimation.current?.cancel();
    const panel = contentRef.current?.querySelector<HTMLElement>(
      '[role="tabpanel"]:not([inert]):not([hidden])',
    );
    if (!enabled || !panel || typeof panel.animate !== "function") return;
    const animation = panel.animate([{ opacity: 0.5 }, { opacity: 1 }], {
      duration: 220,
      easing: "ease-out",
    });
    fadeAnimation.current = animation;
    animation.onfinish = () => {
      if (fadeAnimation.current !== animation) return;
      fadeAnimation.current = undefined;
      animation.cancel();
    };
  }, [value, enabled]);
  useEffect(() => {
    if (enabled) return;
    fadeAnimation.current?.cancel();
    fadeAnimation.current = undefined;
  }, [enabled]);
  useEffect(
    () => () => {
      fadeAnimation.current?.cancel();
    },
    [],
  );
  return (
    <AutoHeight>
      <div className={styles.content} ref={contentRef}>
        {children}
      </div>
    </AutoHeight>
  );
}
