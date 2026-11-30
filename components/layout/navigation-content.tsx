"use client";

import { usePathname } from "next/navigation";
import {
  type ComponentProps,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { useOptionalAnimationPreferences } from "./animation-preferences";
import {
  NAVIGATION_CHECK,
  NAVIGATION_COMMIT,
  NAVIGATION_READINESS,
  type NavigationReadiness,
} from "./navigation-events";
import {
  NAVIGATION_PENDING_SELECTOR,
  navigationMutationAffectsReadiness,
  navigationRouteKey,
} from "./navigation-policy";

const ContentReady = createContext(true);

/** A route is ready when its committed content has no active Suspense fallback. */
export function NavigationContent({
  children,
  ...props
}: ComponentProps<"div">) {
  const path = usePathname();
  const preferences = useOptionalAnimationPreferences();
  const animated = preferences?.allowed("updates") ?? true;
  const route = useRef(path);
  const root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    if (window.location.pathname === path)
      route.current = navigationRouteKey(window.location.href);
    let frame = 0;
    const check = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!root.current) return;
        const pending = root.current.querySelectorAll<HTMLElement>(
          NAVIGATION_PENDING_SELECTOR,
        );
        const ready = !Array.from(pending).some((element) => {
          if (
            element.closest("[hidden],[inert]") ||
            !element.getClientRects().length
          )
            return false;
          if (!element.hasAttribute("data-page-pending")) return true;
          // Below-fold lazy images retain their own placeholders and must not
          // hold the initial page bar while waiting for a future scroll.
          const bounds = element.getBoundingClientRect();
          return (
            bounds.width > 0 &&
            bounds.height > 0 &&
            bounds.bottom > 0 &&
            bounds.top < window.innerHeight &&
            bounds.right > 0 &&
            bounds.left < window.innerWidth
          );
        });
        setReady(ready);
        const detail: NavigationReadiness = {
          route: route.current,
          ready,
          animated,
        };
        window.dispatchEvent(new CustomEvent(NAVIGATION_READINESS, { detail }));
      });
    };
    const observer = new MutationObserver((records) => {
      // Retain late critical hydration without rescanning the whole route for
      // each changing digit, chat message or other background content update.
      if (records.some(navigationMutationAffectsReadiness)) check();
    });
    const commit = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (new URL(next, window.location.origin).pathname !== path) return;
      route.current = next;
      check();
    };
    if (root.current)
      observer.observe(root.current, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          "data-page-pending",
          "data-navigation-pending",
          "hidden",
          "inert",
        ],
      });
    window.addEventListener(NAVIGATION_CHECK, check);
    window.addEventListener(NAVIGATION_COMMIT, commit);
    window.addEventListener("resize", check);
    check();
    return () => {
      observer.disconnect();
      window.removeEventListener(NAVIGATION_CHECK, check);
      window.removeEventListener(NAVIGATION_COMMIT, commit);
      window.removeEventListener("resize", check);
      cancelAnimationFrame(frame);
    };
  }, [path, animated]);
  return (
    <ContentReady.Provider value={ready}>
      <div
        {...props}
        aria-busy={!ready || undefined}
        data-navigation-content
        ref={root}
      >
        {children}
      </div>
    </ContentReady.Provider>
  );
}

/** Gate a mount entrance once; later data updates never hide existing content. */
export function useNavigationEntranceReady() {
  const ready = useContext(ContentReady);
  const [entered, setEntered] = useState(ready);
  useEffect(() => {
    if (ready) setEntered(true);
  }, [ready]);
  return ready || entered;
}

export function NavigationPending({
  children,
  label,
  ...props
}: ComponentProps<"div"> & { label: string }) {
  const { t: tr } = useLocale();

  useLayoutEffect(() => {
    const detail: NavigationReadiness = {
      route: navigationRouteKey(window.location.href),
      ready: false,
    };
    window.dispatchEvent(new CustomEvent(NAVIGATION_READINESS, { detail }));
    return () => {
      window.dispatchEvent(new Event(NAVIGATION_CHECK));
    };
  }, []);
  return (
    <div {...props} aria-busy="true" data-navigation-pending>
      <output className="sr-only">{tr(label)}</output>
      {children}
    </div>
  );
}
