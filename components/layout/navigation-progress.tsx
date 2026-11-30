"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { useOptionalAnimationPreferences } from "./animation-preferences";
import {
  NAVIGATION_CHECK,
  NAVIGATION_COMMIT,
  NAVIGATION_READINESS,
  NAVIGATION_REQUEST,
  type NavigationReadiness,
  type NavigationRequest,
} from "./navigation-events";
import {
  navigationContentCanComplete,
  navigationDestination,
  navigationReadinessCanBegin,
  navigationRouteKey,
  navigationTargetOnCommit,
} from "./navigation-policy";
import styles from "./site-shell.module.css";

/** A persistent public React transition plus actual committed-content readiness. */
export function NavigationProgress() {
  const { t: tr } = useLocale();

  const path = usePathname();
  const query = useSearchParams().toString();
  const route = `${path}${query ? `?${query}` : ""}`;
  const router = useRouter();
  const preferences = useOptionalAnimationPreferences();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [contentAnimated, setContentAnimated] = useState(true);
  const animated = preferences
    ? preferences.allowed("updates")
    : contentAnimated;
  const [phase, setPhase] = useState<"idle" | "loading" | "complete">(
    "loading",
  );
  const [requestVersion, setRequestVersion] = useState(0);
  const [pending, startTransition] = useTransition();
  const target = useRef<string | undefined>(route);
  const request = useRef<NavigationRequest | undefined>(undefined);
  const committed = useRef(route);

  useLayoutEffect(() => {
    if (!animated)
      setPhase((current) => (current === "complete" ? "idle" : current));
  }, [animated]);
  useLayoutEffect(() => {
    const check = () => window.dispatchEvent(new Event(NAVIGATION_CHECK));
    const begin = (event: Event) => {
      const detail = (event as CustomEvent<NavigationRequest>).detail;
      const destination = navigationDestination(
        window.location.href,
        detail.href,
      );
      if (!destination) return;
      event.preventDefault();
      request.current = detail;
      target.current = destination;
      setRequestVersion((current) => current + 1);
      setPhase("loading");
      startTransition(() => {
        if (detail.replace)
          router.replace(detail.href, { scroll: detail.scroll });
        else router.push(detail.href, { scroll: detail.scroll });
      });
    };
    const ready = (event: Event) => {
      const detail = (event as CustomEvent<NavigationReadiness>).detail;
      if (detail.route !== navigationRouteKey(window.location.href)) return;
      if (typeof detail.animated === "boolean")
        setContentAnimated(detail.animated);
      if (!detail.ready) {
        if (!navigationReadinessCanBegin(target.current, detail)) return;
        setPhase("loading");
      } else if (
        navigationContentCanComplete(
          target.current,
          navigationRouteKey(window.location.href),
          detail,
          pending,
        )
      ) {
        target.current = undefined;
        setPhase(animated ? "complete" : "idle");
      }
    };
    const traverse = () => {
      const destination = navigationRouteKey(window.location.href);
      if (destination === committed.current && !target.current) return;
      request.current = undefined;
      target.current = destination;
      setPhase("loading");
      check();
    };
    window.addEventListener(NAVIGATION_REQUEST, begin);
    window.addEventListener("popstate", traverse);
    window.addEventListener(NAVIGATION_READINESS, ready);
    return () => {
      window.removeEventListener(NAVIGATION_REQUEST, begin);
      window.removeEventListener("popstate", traverse);
      window.removeEventListener(NAVIGATION_READINESS, ready);
    };
  }, [animated, router, pending]);
  useLayoutEffect(() => {
    if (committed.current !== route) {
      target.current = navigationTargetOnCommit(
        target.current,
        route,
        Boolean(request.current),
        pending,
      );
      setPhase("loading");
    }
    committed.current = route;
    window.dispatchEvent(new CustomEvent(NAVIGATION_COMMIT, { detail: route }));
    window.dispatchEvent(new Event(NAVIGATION_CHECK));
  }, [route, pending]);
  useLayoutEffect(() => {
    if (!pending) window.dispatchEvent(new Event(NAVIGATION_CHECK));
  }, [pending]);
  useLayoutEffect(() => {
    if (pending || !request.current || !requestVersion) return;
    request.current = undefined;
    // The committed destination may redirect or normalize its query. A cancelled
    // transition may instead retain its origin; either still needs ready content.
    target.current = route;
    window.dispatchEvent(new Event(NAVIGATION_CHECK));
  }, [pending, requestVersion, route]);
  useEffect(() => {
    if (phase !== "complete") return;
    // Animation events do not fire when reduced motion or a stylesheet removes it.
    const timer = window.setTimeout(() => setPhase("idle"), 300);
    return () => window.clearTimeout(timer);
  }, [phase]);
  return phase === "idle" ? null : (
    <div
      aria-label={phase === "loading" ? tr("Loading page") : tr("Page ready")}
      className={`${styles.routeProgress} ${phase === "complete" ? styles.routeComplete : ""}`}
      data-animated={(hydrated && animated) || undefined}
      data-navigation-progress={phase}
      onAnimationEnd={(event) => {
        if (phase === "complete" && event.target === event.currentTarget)
          setPhase("idle");
      }}
      role="progressbar"
    />
  );
}

/** Static server fallback is visible on hard refresh before the router hydrates. */
export function NavigationProgressFallback() {
  const { t: tr } = useLocale();

  return (
    <div
      aria-label={tr("Loading page")}
      className={styles.routeProgress}
      data-navigation-progress="loading"
      role="progressbar"
    />
  );
}
