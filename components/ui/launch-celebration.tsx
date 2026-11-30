"use client";

import { useReducedMotion } from "framer-motion";
import { type CSSProperties, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import styles from "./launch-celebration.module.css";

const celebratedResults = new Set<string>();
const burstDuration = 6_000;
const particles = Array.from({ length: 40 }, (_, index) => ({
  id: index,
  style: {
    "--confetti-x": `${20 + ((index * 17) % 25)}vw`,
    "--confetti-peak": `${-(55 + ((index * 7) % 11))}vh`,
    "--confetti-end": `${3 - ((index * 11) % 14)}vh`,
    "--confetti-rotation": `${180 + ((index * 113) % 900)}deg`,
    "--confetti-delay": `${(index % 9) * 100}ms`,
    "--confetti-duration": `${3_200 + (index % 9) * 100}ms`,
  } as CSSProperties,
}));

/** Decorative, once-per-completed-result feedback; this never infers success. */
export function LaunchCelebration({ resultKey }: { resultKey?: string }) {
  const preferences = useOptionalAnimationPreferences();
  const reducedMotion = useReducedMotion();
  const enabled =
    !reducedMotion && (preferences ? preferences.allowed("entrances") : true);
  const [burst, setBurst] = useState<string>();

  useEffect(() => {
    if (!resultKey || celebratedResults.has(resultKey)) return;
    if (!enabled) {
      celebratedResults.add(resultKey);
      return;
    }
    let timeout: ReturnType<typeof setTimeout> | undefined;
    // Consume the result only after setup survives a Strict Mode cleanup.
    const frame = requestAnimationFrame(() => {
      if (celebratedResults.has(resultKey)) return;
      celebratedResults.add(resultKey);
      setBurst(resultKey);
      timeout = setTimeout(() => setBurst(undefined), burstDuration);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      setBurst(undefined);
    };
  }, [resultKey, enabled]);

  if (!burst || burst !== resultKey || !enabled) return null;
  return createPortal(
    <div
      aria-hidden="true"
      className={styles.celebration}
      data-slot="launch-celebration"
      key={burst}
    >
      {(["left", "right"] as const).map((emitter) => (
        <div className={styles.origin} data-emitter={emitter} key={emitter}>
          {particles.map((particle) => (
            <i
              className={styles.particle}
              key={particle.id}
              style={particle.style}
            />
          ))}
        </div>
      ))}
    </div>,
    document.body,
  );
}
