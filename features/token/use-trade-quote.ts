"use client";

import { useEffect, useState } from "react";
import {
  createDemoTradeQuote,
  type DemoTradeQuote,
  type DemoTradeRequest,
  demoTradeQuoteProblem,
  tradeRequestKey,
} from "@/lib/trade-demo";

type QuoteResult = {
  request?: DemoTradeRequest;
  outcome: "success" | "error";
  revision: number;
  quote?: DemoTradeQuote;
  error?: string;
};

export function useTradeQuote(
  request: DemoTradeRequest | undefined,
  outcome: "success" | "error",
) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<QuoteResult>();
  const [now, setNow] = useState(0);
  const requestKey = request ? tradeRequestKey(request) : undefined;
  const current =
    result?.request === request &&
    result?.outcome === outcome &&
    result?.revision === revision
      ? result
      : undefined;

  useEffect(() => {
    if (!request) return;
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      try {
        if (outcome === "error") throw new Error("Quote could not be loaded.");
        const quote = createDemoTradeQuote(request, Date.now());
        setNow(Date.now());
        setResult({ request, outcome, revision, quote });
      } catch (error) {
        setResult({
          request,
          outcome,
          revision,
          error:
            error instanceof Error
              ? error.message
              : "Quote could not be loaded.",
        });
      }
    }, 500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [request, outcome, revision]);

  useEffect(() => {
    if (!current?.quote || !requestKey) return;
    const expiresAt = current.quote.expiresAt;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= expiresAt) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [current?.quote, requestKey]);

  const quote = current?.quote;
  const expired =
    quote && request && demoTradeQuoteProblem(quote, request, now);
  const status = !request
    ? "idle"
    : current?.error
      ? "error"
      : !quote
        ? "loading"
        : expired
          ? "expired"
          : "ready";

  return {
    status,
    quote,
    error: current?.error,
    remainingSeconds: quote
      ? Math.max(0, Math.ceil((quote.expiresAt - now) / 1000))
      : 0,
    refresh: () => setRevision((value) => value + 1),
  };
}
