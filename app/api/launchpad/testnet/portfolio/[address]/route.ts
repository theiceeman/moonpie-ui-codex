import { isAddress } from "@/lib/testnet/market-deployment";
import { readIndexedPortfolioPage } from "@/lib/testnet/portfolio";

export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  context: { params: Promise<{ address: string }> },
) {
  const { address } = await context.params;
  const query = new URL(request.url).searchParams;
  const chain = query.get("chain");
  const page = Number(query.get("page") ?? "1");
  if (
    (chain !== "assetchain" && chain !== "bnb") ||
    !isAddress(address) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 50
  )
    return Response.json(
      { error: "Invalid portfolio request." },
      { status: 400 },
    );
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(
      await readIndexedPortfolioPage(chain, address, page, request.signal),
      { headers },
    );
  } catch {
    return Response.json(
      { error: "Indexed holdings are temporarily unavailable." },
      { headers, status: 503 },
    );
  }
}
