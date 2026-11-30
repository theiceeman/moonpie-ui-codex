import { readTestnetMarketPage } from "@/lib/testnet/market-api";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const chain = query.get("chain"),
    page = Number(query.get("page") ?? "1");
  if (
    (chain !== "assetchain" && chain !== "bnb") ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 50
  )
    return Response.json({ error: "Invalid token page." }, { status: 400 });
  try {
    return Response.json(
      await readTestnetMarketPage(chain, page, request.signal),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "The testnet data service could not be verified. Try again." },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
