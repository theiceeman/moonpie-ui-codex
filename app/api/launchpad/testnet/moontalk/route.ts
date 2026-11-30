import {
  MoonTalkApiError,
  postTestnetMoonTalk,
} from "@/lib/testnet/moontalk-api";
import { hasMatchingRequestOrigin } from "@/lib/testnet/request-origin";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  Vary: "Authorization",
  "Referrer-Policy": "no-referrer",
};
export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    if (
      url.search ||
      !hasMatchingRequestOrigin(request) ||
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length") ?? 0) > 8_192
    )
      throw new MoonTalkApiError(400);
    const raw = await request.text();
    if (raw.length > 8_192) throw new MoonTalkApiError(400);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new MoonTalkApiError(400);
    }
    return Response.json(
      await postTestnetMoonTalk(
        body,
        request.headers.get("authorization"),
        request.signal,
      ),
      { headers },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof MoonTalkApiError
            ? error.message
            : "Your message could not be sent. Try again.",
      },
      {
        status: error instanceof MoonTalkApiError ? error.status : 503,
        headers,
      },
    );
  }
}
