"use client";

import { useEffect, useState } from "react";
import {
  advanceBottomNavScroll,
  createBottomNavScroll,
} from "./bottom-nav-scroll";

export function useBottomNavVisibility(
  routeKey: string,
  forceVisible: boolean,
) {
  const [state, setState] = useState({ routeKey, visible: true });
  useEffect(() => {
    const readY = () => {
      const maxY = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      return Math.max(0, Math.min(window.scrollY, maxY));
    };
    let scroll = createBottomNavScroll(readY());
    let frame: number | undefined;
    const reveal = () => {
      scroll = createBottomNavScroll(readY());
      setState({ routeKey, visible: true });
    };
    const processScroll = () => {
      frame = undefined;
      scroll = forceVisible
        ? createBottomNavScroll(readY())
        : advanceBottomNavScroll(scroll, readY());
      setState((current) =>
        current.routeKey === routeKey && current.visible === scroll.visible
          ? current
          : { routeKey, visible: scroll.visible },
      );
    };
    const onScroll = () => {
      if (frame === undefined)
        frame = window.requestAnimationFrame(processScroll);
    };
    reveal();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", reveal, { passive: true });
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", reveal);
    };
  }, [routeKey, forceVisible]);
  return forceVisible || state.routeKey !== routeKey || state.visible;
}
