import { isAddress } from "@/lib/testnet/market-deployment";
import { readTestnetTokenHistory } from "@/lib/testnet/token-detail-api";

export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const query = new URL(request.url).searchParams;
  const chain = query.get("chain");
  const factory = query.get("factory") ?? undefined;
  if (
    !isAddress(id) ||
    (factory !== undefined && !isAddress(factory)) ||
    (chain !== "assetchain" && chain !== "bnb")
  )
    return Response.json({ error: "Invalid token identity." }, { status: 400 });
  try {
    return Response.json(
      await readTestnetTokenHistory(chain, id, request.signal, fetch, factory),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "Price history could not be verified." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
