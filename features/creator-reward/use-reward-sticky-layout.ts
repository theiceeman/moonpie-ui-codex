"use client";

import { useLayoutEffect, useRef, useState } from "react";

/** Observe shell size and claim boundaries; never measure on each scroll frame. */
export function useRewardStickyLayout(
  enabled: boolean,
  wide: boolean,
  accountContext: string,
) {
  const workspaceRef = useRef<HTMLElement>(null);
  const claimActionRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const currentContext = useRef(accountContext);
  currentContext.current = accountContext;
  const [claimPastHeader, setClaimPastHeader] = useState(false);

  useLayoutEffect(() => {
    const workspace = workspaceRef.current;
    if (!enabled || !workspace) return;
    const inset = workspace.closest<HTMLElement>('[data-slot="sidebar-inset"]');
    const header = inset?.querySelector("header");
    const bar = barRef.current;
    const sentinel = sentinelRef.current;
    const claimAction = claimActionRef.current;
    let boundary: IntersectionObserver | undefined;
    let claimBoundary: IntersectionObserver | undefined;

    setClaimPastHeader(false);

    function measure() {
      if (!workspace) return;
      const headerHeight = Math.ceil(
        header?.getBoundingClientRect().height ?? 0,
      );
      workspace.style.setProperty(
        "--reward-header-height",
        `${headerHeight}px`,
      );
      if (wide && inset) {
        const bounds = inset.getBoundingClientRect();
        workspace.style.setProperty("--reward-dock-left", `${bounds.left}px`);
        workspace.style.setProperty("--reward-dock-width", `${bounds.width}px`);
      }
      boundary?.disconnect();
      claimBoundary?.disconnect();
      if (!wide && bar && sentinel) {
        boundary = new IntersectionObserver(
          ([entry]) => {
            if (entry && entry.boundingClientRect.bottom <= headerHeight) {
              bar.setAttribute("data-stuck", "");
            } else {
              bar.removeAttribute("data-stuck");
            }
          },
          { rootMargin: `-${headerHeight}px 0px 0px 0px`, threshold: 0 },
        );
        boundary.observe(sentinel);
      }
      if (wide && claimAction) {
        claimBoundary = new IntersectionObserver(
          ([entry]) => {
            if (currentContext.current !== accountContext) return;
            setClaimPastHeader(
              !!entry && entry.boundingClientRect.bottom <= headerHeight,
            );
          },
          { rootMargin: `-${headerHeight}px 0px 0px 0px`, threshold: 0 },
        );
        claimBoundary.observe(claimAction);
      }
    }

    const resize = new ResizeObserver(measure);
    if (header) resize.observe(header);
    if (inset) resize.observe(inset);
    window.addEventListener("resize", measure, { passive: true });
    measure();
    return () => {
      resize.disconnect();
      boundary?.disconnect();
      claimBoundary?.disconnect();
      window.removeEventListener("resize", measure);
      bar?.removeAttribute("data-stuck");
      workspace.style.removeProperty("--reward-header-height");
      workspace.style.removeProperty("--reward-dock-left");
      workspace.style.removeProperty("--reward-dock-width");
    };
  }, [enabled, wide, accountContext]);

  return {
    workspaceRef,
    claimActionRef,
    claimPastHeader: wide && claimPastHeader,
    barRef,
    sentinelRef,
  };
}
