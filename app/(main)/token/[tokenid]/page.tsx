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
import { tokenPageTitle } from "@/lib/token-page-title";

export async function generateMetadata({
  params,
}: PageProps<"/token/[tokenid]">) {
  const { tokenid } = await params;
  const token = resolveTokenRoute(Tokens, tokenid);
  return {
    title: token
      ? tokenPageTitle(token)
      : isLocalTokenRoute(tokenid)
        ? "Token preview | MoonPie"
        : tokenPageTitle(),
  };
}

export default async function TokenPage({
  params,
  searchParams,
}: PageProps<"/token/[tokenid]">) {
  const { tokenid } = await params;
  const token = resolveTokenRoute(Tokens, tokenid);
  if (!token) {
    if (isLocalTokenRoute(tokenid)) return <LocalDemoToken id={tokenid} />;
    notFound();
  }
  if (tokenRouteSegment(token) && !tokenRouteMatchesCanonical(token, tokenid))
    redirect(appendTokenRouteQuery(tokenHref(token), await searchParams));
  return <TokenDetails key={token.id} token={token} />;
}
