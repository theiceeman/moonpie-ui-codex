import { isAddress } from "@/lib/testnet/market-deployment";
import {
  IndexedTokenNotFound,
  readTestnetTokenDetail,
} from "@/lib/testnet/token-detail-api";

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
    (chain !== "assetchain" && chain !== "bnb") ||
    (factory !== undefined && !isAddress(factory)) ||
    !isAddress(id)
  )
    return Response.json({ error: "Invalid token identity." }, { status: 400 });
  try {
    return Response.json(
      await readTestnetTokenDetail(chain, id, request.signal, fetch, factory),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof IndexedTokenNotFound
            ? "This token is not in the index yet."
            : "Token data is temporarily unavailable.",
      },
      {
        status: error instanceof IndexedTokenNotFound ? 404 : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
