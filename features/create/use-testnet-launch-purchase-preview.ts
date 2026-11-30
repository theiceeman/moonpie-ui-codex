import { useEffect, useState } from "react";
import {
  previewTestnetLaunchPurchase,
  TestnetLaunchError,
} from "@/lib/testnet/launchpad-create";
import type { EthereumProvider } from "@/lib/wallet/provider";

type PurchaseRequest = Parameters<typeof previewTestnetLaunchPurchase>[0];
type PurchaseQuote = Awaited<ReturnType<typeof previewTestnetLaunchPurchase>>;
type PreviewResult =
  | { status: "ready"; quote: PurchaseQuote }
  | { status: "error"; message: string };

export function useTestnetLaunchPurchasePreview(
  request: PurchaseRequest | undefined,
  provider: EthereumProvider | undefined,
): PreviewResult | { status: "idle" | "loading" } {
  const [observed, setObserved] = useState<{
    request: PurchaseRequest;
    provider: EthereumProvider;
    result: PreviewResult;
  }>();

  useEffect(() => {
    if (!request || !provider) return;
    const controller = new AbortController();
    let timer: number;
    const publish = (result: PreviewResult) => {
      if (!controller.signal.aborted)
        setObserved({ request, provider, result });
    };
    const load = async (mayRetry: boolean) => {
      try {
        const quote = await previewTestnetLaunchPurchase(request, {
          provider,
          signal: controller.signal,
        });
        publish({ status: "ready", quote });
      } catch (error) {
        if (controller.signal.aborted) return;
        const retryable =
          (error instanceof TestnetLaunchError &&
            error.code === "rpc-unavailable") ||
          (error instanceof DOMException && error.name === "TimeoutError") ||
          error instanceof TypeError;
        if (mayRetry && retryable) {
          timer = window.setTimeout(() => void load(false), 1000);
          return;
        }
        publish({
          status: "error",
          message:
            !retryable && error instanceof TestnetLaunchError
              ? error.message
              : "A launch quote could not be loaded.",
        });
      }
    };
    timer = window.setTimeout(() => void load(true), 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [provider, request]);

  if (!request || !provider) return { status: "idle" };
  return observed?.request === request && observed.provider === provider
    ? observed.result
    : { status: "loading" };
}
