import { readTestnetPublicRewards } from "@/lib/testnet/reward-api";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (new URL(request.url).search)
    return Response.json({ error: "Invalid reward request." }, { status: 400 });
  try {
    return Response.json(await readTestnetPublicRewards(request.signal), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "The reward service is unavailable. Try again." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
