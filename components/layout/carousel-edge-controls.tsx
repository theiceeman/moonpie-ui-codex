"use client";

import {
  AltArrowLeft,
  AltArrowRight,
} from "@solar-icons/react-perf/BoldDuotone";
import type { FocusEventHandler } from "react";
import styles from "./carousel-edge-controls.module.css";

export { default as carouselEdgeStyles } from "./carousel-edge-controls.module.css";

export function CarouselEdgeControls({
  previous,
  next,
  previousLabel,
  nextLabel,
  move,
  onFocusCapture,
  onBlurCapture,
}: {
  previous: boolean;
  next: boolean;
  previousLabel: string;
  nextLabel: string;
  move: (direction: number) => void;
  onFocusCapture: FocusEventHandler<HTMLDivElement>;
  onBlurCapture: FocusEventHandler<HTMLDivElement>;
}) {
  return (
    <div onBlurCapture={onBlurCapture} onFocusCapture={onFocusCapture}>
      <span
        aria-hidden
        className={styles.fadeLeft}
        data-visible={previous || undefined}
      />

      <span
        aria-hidden
        className={styles.fadeRight}
        data-visible={next || undefined}
      />

      <button
        aria-label={previousLabel}
        className={`${styles.arrow} ${styles.previous}`}
        data-visible={previous || undefined}
        disabled={!previous}
        onClick={() => move(-1)}
        type="button"
      >
        <AltArrowLeft aria-hidden size={18} />
      </button>
      <button
        aria-label={nextLabel}
        className={`${styles.arrow} ${styles.next}`}
        data-visible={next || undefined}
        disabled={!next}
        onClick={() => move(1)}
        type="button"
      >
        <AltArrowRight aria-hidden size={18} />
      </button>
    </div>
  );
}
