"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId } from "react";
import { ChainPicker } from "@/features/explore/chain-picker";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  resolveHeaderChainSelection,
  type TokenChain,
  tokenChainSelectionFromQuery,
} from "@/lib/token-chains";
import {
  NAVIGATION_REQUEST,
  type NavigationRequest,
} from "./navigation-events";

export default function HeaderChainPicker({
  supportedOnly = false,
  tokenChain,
}: {
  supportedOnly?: boolean;
  tokenChain?: TokenChain;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const navigationId = useId();
  const compact = useIsMobile();
  const selection = useChainSelection();
  const queryChain = tokenChainSelectionFromQuery(params.get("chain"));
  const chain = resolveHeaderChainSelection(
    selection.chain,
    params.get("chain"),
    tokenChain,
    supportedOnly,
  );
  const { setChain } = selection;
  useEffect(() => {
    const nextChain = tokenChain ?? queryChain;
    if (
      selection.hydrated &&
      nextChain !== undefined &&
      !(supportedOnly && queryChain === "all" && !tokenChain)
    ) {
      setChain(nextChain);
      if (tokenChain && queryChain !== undefined && queryChain !== tokenChain) {
        const next = new URLSearchParams(window.location.search);
        next.set("chain", tokenChain);
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}?${next}${window.location.hash}`,
        );
      }
    }
  }, [queryChain, setChain, supportedOnly, tokenChain, selection.hydrated]);
  return (
    <ChainPicker
      compact={compact}
      onValueChange={(value) => {
        if (supportedOnly && value === "all") return;
        if (tokenChain && value !== tokenChain) {
          // A chain filter can leave this token, but cannot move its contract.
          const href = value === "all" ? "/" : `/?chain=${value}`;
          const request = new CustomEvent<NavigationRequest>(
            NAVIGATION_REQUEST,
            {
              detail: { id: navigationId, href, replace: false, scroll: true },
              cancelable: true,
            },
          );
          if (window.dispatchEvent(request)) router.push(href);
          return;
        }
        setChain(value);
        const next = new URLSearchParams(window.location.search);
        if (value === "all") next.delete("chain");
        else next.set("chain", value);
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${next.size ? `?${next}` : ""}${window.location.hash}`,
        );
      }}
      supportedOnly={supportedOnly}
      value={chain}
    />
  );
}
