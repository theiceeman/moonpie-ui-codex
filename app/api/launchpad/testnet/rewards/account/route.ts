import {
  RewardApiError,
  readTestnetRewardAccount,
} from "@/lib/testnet/reward-account-api";
import { rewardFailure, rewardPrivateHeaders } from "../request";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    if (new URL(request.url).search) throw new RewardApiError(400);
    const account = request.headers.get("x-moonpie-account"),
      authorization = request.headers.get("authorization");
    if (!account || !authorization) throw new RewardApiError(401);
    return Response.json(
      await readTestnetRewardAccount(account, authorization, request.signal),
      { headers: rewardPrivateHeaders },
    );
  } catch (error) {
    return rewardFailure(error);
  }
}
