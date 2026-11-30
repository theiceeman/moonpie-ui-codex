"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useTestnetMarkets } from "@/features/execution/testnet-market-provider";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import {
  type MarketRecord,
  projectMarketToken,
} from "@/lib/testnet/market-api";
import {
  parseTokenContractRoute,
  resolveTokenRoute,
  tokenRouteMatchesCanonical,
  tokenRouteSegment,
} from "@/lib/token-contract-identity";
import { tokenPageTitle } from "@/lib/token-page-title";
import type { TestnetTokenDetailData } from "@/lib/token-testnet-data";
import TokenDetails from "./index";
import { TokenDataUnavailable } from "./token-data-unavailable";
import { TokenLoading } from "./token-loading";
import typography from "./token-typography.module.css";

export function LocalDemoToken({
  id,
  launch,
}: {
  id: string;
  launch?: string;
}) {
  const { t: tr } = useLocale();
  const mode = useExecutionMode();
  const router = useRouter();

  const { createdTokens } = useLaunchpadDemo();
  const market = useMarketDemo();
  const real = useTestnetMarkets();
  const selection = useChainSelection();
  let route: ReturnType<typeof parseTokenContractRoute>;
  try {
    route = parseTokenContractRoute(decodeURIComponent(id));
  } catch {
    // A malformed URL must not fall back to an unrelated token.
  }
  const routeChain = route?.chain;
  const routeAddress = route?.address;
  const { hydrated } = selection;
  const listed = resolveTokenRoute(
    mode === "testnet" ? real.tokens : [...createdTokens, ...market.tokens],
    id,
  );
  const [direct, setDirect] = useState<{
    key: string;
    token?: Token;
    detail?: TestnetTokenDetailData;
    retryable?: boolean;
  }>();
  const [revision, setRevision] = useState(0);
  const directKey = `${routeChain}:${routeAddress}`;
  const listedMarket = Boolean(listed?.testnet);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry restarts the exact indexed lookup.
  useEffect(() => {
    if (
      mode !== "testnet" ||
      !routeChain ||
      !routeAddress ||
      !hydrated ||
      listedMarket
    )
      return;
    const request = new AbortController();
    setDirect(undefined);
    void (async () => {
      try {
        const response = await fetch(
          `/api/launchpad/testnet/token/${routeAddress}?chain=${routeChain}`,
          { cache: "no-store", signal: request.signal },
        );
        if (response.status === 404) {
          if (!request.signal.aborted) setDirect({ key: directKey });
          return;
        }
        if (!response.ok) throw Error("Token data is unavailable");
        const { market: record, ...detail } =
          (await response.json()) as TestnetTokenDetailData & {
            market?: MarketRecord;
          };
        if (
          record?.chain !== routeChain ||
          record.tokenAddress !== routeAddress
        )
          throw Error("The indexer returned a different token");
        if (!request.signal.aborted)
          setDirect({
            key: directKey,
            token: projectMarketToken(record),
            detail,
          });
      } catch {
        if (!request.signal.aborted)
          setDirect({ key: directKey, retryable: true });
      }
    })();
    return () => request.abort();
  }, [
    directKey,
    hydrated,
    listedMarket,
    mode,
    revision,
    routeAddress,
    routeChain,
  ]);
  const indexed =
    mode === "testnet" && direct?.key === directKey ? direct : undefined;
  const ownLaunch =
    mode === "testnet" && launch
      ? real.savedLaunches.find(
          (token) =>
            token.chain === routeChain &&
            token.contractAddress === routeAddress &&
            token.testnet?.launchHash === launch.toLowerCase(),
        )
      : undefined;
  const token = listed ?? indexed?.token ?? ownLaunch;
  const canonicalMatch = token ? tokenRouteMatchesCanonical(token, id) : false;
  const canonicalSegment = token && tokenRouteSegment(token);
  const canonicalHref = canonicalSegment
    ? `/token/${canonicalSegment}`
    : undefined;
  const launchHash = token?.testnet?.launchHash;
  useEffect(() => {
    if (
      canonicalHref &&
      (!canonicalMatch || (launchHash && launch !== launchHash))
    ) {
      const query = new URLSearchParams(window.location.search);
      if (launchHash) query.set("launch", launchHash);
      router.replace(
        `${canonicalHref}${query.size ? `?${query}` : ""}${window.location.hash}`,
        {
          scroll: false,
        },
      );
    }
  }, [canonicalHref, canonicalMatch, launch, launchHash, router]);
  const unavailableTitle =
    mode === "demo" && !token ? tokenPageTitle() : undefined;
  useEffect(() => {
    if (id && unavailableTitle) document.title = unavailableTitle;
  }, [id, unavailableTitle]);
  if (mode === "testnet") {
    const feeds = routeChain
      ? [real.feeds[routeChain]]
      : Object.values(real.feeds);
    if (token?.testnet)
      return (
        <TokenDetails
          initialData={indexed?.detail}
          key={canonicalHref}
          token={token}
        />
      );
    if (
      !hydrated ||
      (routeChain && routeAddress && !indexed) ||
      (!routeAddress &&
        feeds.some(
          (feed) => feed.status === "idle" || feed.status === "loading",
        ))
    )
      return <TokenLoading />;
    return (
      <TokenDataUnavailable
        onRetry={
          indexed?.retryable
            ? () => setRevision((value) => value + 1)
            : feeds.some((feed) => feed.status === "error")
              ? real.refresh
              : undefined
        }
      />
    );
  }
  if (mode !== "demo") return <TokenDataUnavailable />;
  if (token) return <TokenDetails token={token} />;
  return (
    <section className="mx-auto my-16 max-w-lg px-6 text-center">
      <h1 className="font-semibold text-card-foreground text-xl">
        {tr("Token not found")}
      </h1>
      <p className={`${typography.body} mt-3 text-muted-foreground text-sm`}>
        {tr("This token is not available in the current preview session.")}
      </p>
      <Link
        className={`${typography.control} mt-6 inline-block rounded-full border border-border px-5 py-2 text-sm hover:bg-accent`}
        href="/"
      >
        {tr("Explore tokens")}
      </Link>
    </section>
  );
}
