import {
  authenticateRewardWallet,
  createRewardNonce,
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
    const body = await rewardRequestBody(request);
    if (
      typeof body.account !== "string" ||
      (body.chainId !== 42421 && body.chainId !== 97)
    )
      throw new RewardApiError(400);
    if (body.action === "nonce" && Object.keys(body).length === 3)
      return Response.json(
        { nonce: await createRewardNonce(body.account, request.signal) },
        { headers: rewardPrivateHeaders },
      );
    if (
      body.action === "verify" &&
      Object.keys(body).every((key) =>
        [
          "action",
          "account",
          "chainId",
          "signature",
          "referredByCode",
        ].includes(key),
      ) &&
      (body.referredByCode === undefined ||
        typeof body.referredByCode === "string") &&
      typeof body.signature === "string"
    )
      return Response.json(
        await authenticateRewardWallet(
          body.account,
          body.signature,
          request.signal,
          fetch,
          body.referredByCode as string | undefined,
        ),
        { headers: rewardPrivateHeaders },
      );
    throw new RewardApiError(400);
  } catch (error) {
    return rewardFailure(error);
  }
}
