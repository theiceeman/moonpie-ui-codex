import {
  readPublicTestnetProfile,
  saveOwnTestnetProfile,
  TestnetProfileApiError,
} from "@/lib/testnet/profile-api";
import { RewardApiError } from "@/lib/testnet/reward-account-api";
import { rewardRequestBody } from "../rewards/request";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

function failure(error: unknown) {
  const status =
    error instanceof TestnetProfileApiError || error instanceof RewardApiError
      ? error.status
      : 503;
  return Response.json(
    { error: "The Testnet profile service could not complete this request." },
    { status, headers },
  );
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    if (params.size !== 1) throw new TestnetProfileApiError(400);
    return Response.json(
      await readPublicTestnetProfile(params.get("address"), request.signal),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    if (new URL(request.url).search) throw new TestnetProfileApiError(400);
    return Response.json(
      await saveOwnTestnetProfile(
        await rewardRequestBody(request),
        request.headers.get("authorization"),
        request.signal,
      ),
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
