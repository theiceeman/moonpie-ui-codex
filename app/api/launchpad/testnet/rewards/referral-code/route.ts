import {
  changeTestnetReferralCode,
  RewardApiError,
} from "@/lib/testnet/reward-account-api";
import {
  rewardFailure,
  rewardPrivateHeaders,
  rewardRequestBody,
} from "../request";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    if (new URL(request.url).search) throw new RewardApiError(400);
    const body = await rewardRequestBody(request),
      authorization = request.headers.get("authorization");
    if (
      Object.keys(body).length !== 2 ||
      typeof body.account !== "string" ||
      typeof body.referralCode !== "string"
    )
      throw new RewardApiError(400);
    if (!authorization) throw new RewardApiError(401);
    return Response.json(
      await changeTestnetReferralCode(
        body.account,
        body.referralCode,
        authorization,
        request.signal,
      ),
      { headers: rewardPrivateHeaders },
    );
  } catch (error) {
    return rewardFailure(error);
  }
}
