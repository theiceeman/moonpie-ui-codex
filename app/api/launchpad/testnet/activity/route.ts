import { readTestnetActivityPage } from "@/lib/testnet/activity";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const chain = new URL(request.url).searchParams.get("chain");
  if (chain !== "assetchain" && chain !== "bnb")
    return Response.json(
      { error: "Select a supported activity chain." },
      { status: 400 },
    );
  try {
    return Response.json(await readTestnetActivityPage(chain, request.signal), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "Activity is unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
