import { notFound, redirect } from "next/navigation";
import { Tokens } from "@/constants";
import { TokenDetails } from "@/features";
import { LocalDemoToken } from "@/features/token/local-demo-token";
import { tokenHref } from "@/lib/record-identity";
import {
  appendTokenRouteQuery,
  isLocalTokenRoute,
  resolveTokenRoute,
  tokenRouteMatchesCanonical,
  tokenRouteSegment,
} from "@/lib/token-contract-identity";
// Server metadata cannot read the browser's execution environment. Only the
// hydrated Demo detail component may add fixture identity/financial values.
export function generateMetadata() {
  return {
    title: "Token | MoonPie",
  };
}

export default async function TokenPage({
  params,
  searchParams,
}: PageProps<"/token/[tokenid]">) {
  const { tokenid } = await params;
  const token = resolveTokenRoute(Tokens, tokenid);
  if (!token) {
    if (isLocalTokenRoute(tokenid)) {
      const { launch } = await searchParams;
      return (
        <LocalDemoToken
          id={tokenid}
          launch={typeof launch === "string" ? launch : undefined}
        />
      );
    }
    notFound();
  }
  if (tokenRouteSegment(token) && !tokenRouteMatchesCanonical(token, tokenid))
    redirect(appendTokenRouteQuery(tokenHref(token), await searchParams));
  return <TokenDetails key={token.id} token={token} />;
}
