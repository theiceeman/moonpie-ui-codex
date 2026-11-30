import { isCrossProductPath } from "../../lib/product-navigation.ts";

export type NavigationIntent = {
  button?: number;
  defaultPrevented?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  target?: string;
  download?: boolean;
};

export const NAVIGATION_PENDING_SELECTOR =
  "[data-navigation-pending],[data-page-pending]";

/** Text, live numbers and unrelated content do not change critical readiness. */
export function navigationMutationAffectsReadiness(
  record: Pick<
    MutationRecord,
    "type" | "attributeName" | "target" | "addedNodes" | "removedNodes"
  >,
) {
  const containsPending = (node: Node) => {
    if (node.nodeType !== 1) return false;
    const element = node as Element;
    return (
      element.matches(NAVIGATION_PENDING_SELECTOR) ||
      element.querySelector(NAVIGATION_PENDING_SELECTOR) !== null
    );
  };
  if (record.type === "attributes")
    return (
      record.attributeName === "data-navigation-pending" ||
      record.attributeName === "data-page-pending" ||
      ((record.attributeName === "hidden" ||
        record.attributeName === "inert") &&
        containsPending(record.target))
    );

  return (
    record.type === "childList" &&
    [...record.addedNodes, ...record.removedNodes].some(containsPending)
  );
}

/** Hash-only changes and same-document clicks do not prepare a new page. */
export function navigationDestination(
  currentHref: string,
  destination: string,
  intent: NavigationIntent = {},
): string | undefined {
  if (
    intent.defaultPrevented ||
    (intent.button !== undefined && intent.button !== 0) ||
    intent.metaKey ||
    intent.ctrlKey ||
    intent.shiftKey ||
    intent.altKey ||
    intent.download ||
    (intent.target && intent.target.toLowerCase() !== "_self")
  )
    return undefined;
  try {
    const current = new URL(currentHref);
    const next = new URL(destination, current);
    if (
      !["http:", "https:"].includes(next.protocol) ||
      next.origin !== current.origin ||
      isCrossProductPath(next.pathname) ||
      navigationRouteKey(next.href) === navigationRouteKey(current.href)
    )
      return undefined;
    return navigationRouteKey(next.href);
  } catch {
    return undefined;
  }
}

export function navigationRouteKey(href: string) {
  const url = new URL(href);
  const search = url.searchParams.toString();
  return `${url.pathname}${search ? `?${search}` : ""}`;
}

/** A settled React commit may canonicalize or redirect the requested URL. */
export function navigationTargetOnCommit(
  target: string | undefined,
  actualRoute: string,
  requestActive = false,
  transitionPending = false,
) {
  return requestActive || transitionPending
    ? (target ?? actualRoute)
    : actualRoute;
}

/** Stale/overlapped responses and old DOM after popstate cannot finish a new route. */
export function navigationContentCanComplete(
  target: string | undefined,
  actualRoute: string,
  readiness: { route: string; ready: boolean },
  transitionPending = false,
) {
  return (
    !transitionPending &&
    readiness.ready &&
    target === actualRoute &&
    readiness.route === actualRoute
  );
}

/** Inline/background work cannot restart a page that already finished preparing. */
export function navigationReadinessCanBegin(
  target: string | undefined,
  readiness: { route: string; ready: boolean },
) {
  return !readiness.ready && target !== undefined && target === readiness.route;
}
