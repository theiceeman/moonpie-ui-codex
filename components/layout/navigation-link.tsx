"use client";

import Link from "next/link";
import { type ComponentProps, useId, useRef } from "react";
import { crossProductHref } from "@/lib/product-navigation";
import {
  NAVIGATION_REQUEST,
  type NavigationRequest,
} from "./navigation-events";
import { navigationDestination } from "./navigation-policy";

/** Next retains native/link/prefetch semantics; an active main shell owns the transition. */
export default function NavigationLink({
  children,
  ref,
  onNavigate,
  ...props
}: ComponentProps<typeof Link>) {
  const anchor = useRef<HTMLAnchorElement>(null);
  const id = useId();
  const productHref =
    typeof props.href === "string" ? crossProductHref(props.href) : undefined;
  if (productHref) {
    const nativeProps = { ...props };
    delete nativeProps.prefetch;
    delete nativeProps.replace;
    delete nativeProps.scroll;
    delete nativeProps.shallow;
    delete nativeProps.locale;
    delete nativeProps.as;
    delete nativeProps.passHref;
    delete nativeProps.legacyBehavior;
    return (
      <a {...nativeProps} href={productHref} ref={ref}>
        {children}
      </a>
    );
  }
  return (
    <Link
      {...props}
      onNavigate={(event) => {
        let cancelled = false;
        onNavigate?.({
          preventDefault() {
            cancelled = true;
            event.preventDefault();
          },
        });
        if (cancelled || !anchor.current) return;
        const href = anchor.current.href;
        if (!navigationDestination(window.location.href, href)) return;
        const detail: NavigationRequest = {
          id,
          href,
          replace: Boolean(props.replace),
          scroll: props.scroll !== false,
        };
        const request = new CustomEvent(NAVIGATION_REQUEST, {
          detail,
          cancelable: true,
        });
        // Outside the launchpad owner (for example Bridge), Next handles it normally.
        if (!window.dispatchEvent(request)) event.preventDefault();
      }}
      ref={(node) => {
        anchor.current = node;
        if (typeof ref === "function") return ref(node);
        if (ref) ref.current = node;
      }}
    >
      {children}
    </Link>
  );
}
