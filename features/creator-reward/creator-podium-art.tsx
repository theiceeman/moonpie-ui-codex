"use client";

import { memo, useEffect, useRef } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { cn } from "@/lib/utils";
import styles from "./creator-podium-art.module.css";
import type { CreatorPodiumScene } from "./creator-podium-scene";

const places = [
  { rank: 2, color: "#c5b8eb", light: "#eee8ff", edge: "#8b7da9" },
  { rank: 1, color: "#ffd445", light: "#fff1b7", edge: "#c68c20" },
  { rank: 3, color: "#d99b70", light: "#ffe2c6", edge: "#9d6241" },
] as const;

/** Decorative, shared-canvas artwork. Rank and account information belongs in HTML. */
export const CreatorPodiumArt = memo(function CreatorPodiumArt({
  className,
}: {
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<CreatorPodiumScene | null>(null);
  const preferences = useOptionalAnimationPreferences();
  const motionAllowed = preferences?.allowed("entrances") ?? true;
  const currentMotion = useRef(motionAllowed);

  useEffect(() => {
    currentMotion.current = motionAllowed;
    scene.current?.setMotionAllowed(motionAllowed);
  }, [motionAllowed]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let loading = false;
    let visible = false;

    const updateVisibility = (next: boolean) => {
      visible = next;
      scene.current?.setVisible(next);
      if (!next || loading || scene.current) return;
      loading = true;
      void import("./creator-podium-scene")
        .then(({ createCreatorPodiumScene }) => {
          if (disposed) return;
          scene.current = createCreatorPodiumScene(element, {
            visible,
            motionAllowed: currentMotion.current,
          });
        })
        .catch(() => {
          // Decorative WebGL is optional; the matching local SVG remains visible.
        });
    };

    const observer =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(([entry]) =>
            updateVisibility(entry.isIntersecting),
          )
        : null;
    if (observer) observer.observe(element);
    else updateVisibility(true);

    return () => {
      disposed = true;
      observer?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={cn(styles.art, className)}
      data-creator-podium-art=""
      ref={host}
    >
      <div className={styles.fallback}>
        {places.map((place) => (
          <svg
            className={cn(styles.emblem, place.rank === 1 && styles.first)}
            focusable="false"
            key={place.rank}
            viewBox="0 0 180 160"
          >
            <ellipse
              cx="90"
              cy="135"
              fill={place.color}
              opacity="0.1"
              rx="48"
              ry="8"
            />

            <ellipse
              cx="90"
              cy="83"
              fill="none"
              opacity="0.6"
              rx="64"
              ry="25"
              stroke={place.color}
              strokeWidth="2"
              transform="rotate(-25 90 83)"
            />

            <path
              d="M53 53C44 64 42 78 46 91C53 117 80 132 105 124C130 117 146 91 138 66C132 45 112 32 91 33C88 49 72 62 53 53Z"
              fill={place.edge}
            />

            <path
              d="M50 48C42 59 40 73 44 86C51 111 77 126 101 119C126 112 141 86 134 62C128 42 109 29 89 30C85 46 69 58 50 48Z"
              fill={place.light}
              stroke={place.color}
              strokeWidth="2"
            />

            <ellipse cx="65" cy="91" fill={place.color} rx="6" ry="4" />
            <ellipse cx="119" cy="66" fill={place.color} rx="4" ry="6" />
            <ellipse cx="106" cy="105" fill={place.color} rx="4" ry="3" />
            <ellipse cx="79" cy="77" fill="#372d31" rx="5" ry="7" />
            <ellipse cx="105" cy="73" fill="#372d31" rx="5" ry="7" />
            <circle cx="80" cy="75" fill="#fffaf0" r="1.5" />
            <circle cx="106" cy="71" fill="#fffaf0" r="1.5" />
            <path
              d="M86 91Q94 98 101 88"
              fill="none"
              stroke="#372d31"
              strokeLinecap="round"
              strokeWidth="3"
            />

            <path d="m144 99 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill={place.color} />
            <path
              d="m37 34 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"
              fill={place.color}
              opacity="0.7"
            />

            {place.rank === 1 ? (
              <path
                d="m80 21-3-13 10 6 7-10 7 10 10-6-3 13Z"
                fill={place.color}
                stroke={place.edge}
                strokeLinejoin="round"
                strokeWidth="1.5"
              />
            ) : null}
          </svg>
        ))}
      </div>
    </div>
  );
});
