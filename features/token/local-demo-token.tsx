"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { tokenHref } from "@/lib/record-identity";
import {
  resolveTokenRoute,
  tokenRouteMatchesCanonical,
  tokenRouteSegment,
} from "@/lib/token-contract-identity";
import { tokenPageTitle } from "@/lib/token-page-title";
import TokenDetails from "./index";
import typography from "./token-typography.module.css";

export function LocalDemoToken({ id }: { id: string }) {
  const { t: tr } = useLocale();
  const router = useRouter();

  const { createdTokens } = useLaunchpadDemo();
  const market = useMarketDemo();
  const token = resolveTokenRoute([...createdTokens, ...market.tokens], id);
  const canonicalMatch = token ? tokenRouteMatchesCanonical(token, id) : false;
  const canonicalHref =
    token && tokenRouteSegment(token) ? tokenHref(token) : undefined;
  useEffect(() => {
    if (canonicalHref && !canonicalMatch)
      router.replace(
        `${canonicalHref}${window.location.search}${window.location.hash}`,
        {
          scroll: false,
        },
      );
  }, [canonicalHref, canonicalMatch, router]);
  const unavailableTitle = token ? undefined : tokenPageTitle();
  useEffect(() => {
    if (id && unavailableTitle) document.title = unavailableTitle;
  }, [id, unavailableTitle]);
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
