import { hasMatchingRequestOrigin } from "@/lib/testnet/request-origin";
import { RewardApiError } from "@/lib/testnet/reward-account-api";

export const rewardPrivateHeaders = {
  "Cache-Control": "private, no-store",
  Vary: "Authorization",
  "Referrer-Policy": "no-referrer",
};
export function rewardFailure(error: unknown) {
  return Response.json(
    { error: "The reward service could not complete this request." },
    {
      status: error instanceof RewardApiError ? error.status : 503,
      headers: rewardPrivateHeaders,
    },
  );
}
export async function rewardRequestBody(request: Request) {
  if (
    !hasMatchingRequestOrigin(request) ||
    !request.headers.get("content-type")?.startsWith("application/json") ||
    Number(request.headers.get("content-length") ?? 0) > 6000
  )
    throw new RewardApiError(400);
  const body = await request.text();
  if (body.length > 6000) throw new RewardApiError(400);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new RewardApiError(400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new RewardApiError(400);
  return parsed as Record<string, unknown>;
}
