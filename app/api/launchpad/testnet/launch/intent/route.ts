import { fetchTestnetBackend } from "@/lib/testnet/backend-fetch";
import { requireTestnetApiOrigin } from "@/lib/testnet/config";
import { hasMatchingRequestOrigin } from "@/lib/testnet/request-origin";
import { parseRewardBearer } from "@/lib/testnet/reward-account-api";

export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store",
  Vary: "Authorization",
  "Referrer-Policy": "no-referrer",
};
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const error = (status: number) =>
  Response.json(
    { error: "Launch artwork details could not be saved or checked." },
    { status, headers },
  );

async function forward(request: Request) {
  const { searchParams } = new URL(request.url);
  const chain = searchParams.get("chain");
  const id = searchParams.get("id");
  const prepare = request.method === "POST";
  if (
    (chain !== "ASSETCHAIN" && chain !== "BSC") ||
    (prepare ? id !== null : !uuid.test(id ?? "")) ||
    searchParams.size !== (prepare ? 1 : 2)
  )
    return error(400);
  let bearer: string;
  try {
    bearer = parseRewardBearer(request.headers.get("authorization"));
  } catch {
    return error(401);
  }
  const write = request.method !== "GET";
  let body: string | undefined;
  if (write) {
    if (
      !hasMatchingRequestOrigin(request) ||
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length") ?? 0) > 24_000
    )
      return error(400);
  }
  try {
    if (write) {
      body = await request.text();
      if (body.length > 24_000) return error(400);
    }
    const upstream = await fetchTestnetBackend(
      fetch,
      `${requireTestnetApiOrigin()}/api/launchpad/intents${id ? `/${id}` : ""}?chain=${chain}`,
      {
        method: request.method,
        headers: {
          Authorization: bearer,
          ...(write ? { "Content-Type": "application/json" } : {}),
        },
        body,
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]),
        cache: "no-store",
        redirect: "error",
      },
    );
    if (!upstream.ok)
      return error(
        [400, 401, 403, 404, 409, 429].includes(upstream.status)
          ? upstream.status
          : 503,
      );
    return Response.json(await upstream.json(), {
      status: upstream.status,
      headers,
    });
  } catch {
    return error(503);
  }
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
