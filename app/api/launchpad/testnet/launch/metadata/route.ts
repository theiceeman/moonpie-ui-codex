import {
  LaunchMetadataError,
  saveTestnetLaunchMetadata,
} from "@/lib/testnet/launch-metadata-api";
import { hasMatchingRequestOrigin } from "@/lib/testnet/request-origin";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  Vary: "Authorization",
  "Referrer-Policy": "no-referrer",
};
export async function POST(request: Request) {
  try {
    if (
      new URL(request.url).search ||
      !hasMatchingRequestOrigin(request) ||
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length") ?? 0) > 96_000
    )
      return Response.json(
        { error: "Invalid launch details." },
        { status: 400, headers },
      );
    const raw = await request.text();
    if (raw.length > 24_000)
      return Response.json(
        { error: "Invalid launch details." },
        { status: 400, headers },
      );
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new LaunchMetadataError(400);
    }
    return Response.json(
      await saveTestnetLaunchMetadata(
        body,
        request.headers.get("authorization"),
        request.signal,
      ),
      { headers },
    );
  } catch (error) {
    const status = error instanceof LaunchMetadataError ? error.status : 503;
    return Response.json(
      {
        error:
          status === 400
            ? "Invalid launch details."
            : "The token details could not be saved. Your deployment remains available to recover.",
      },
      { status, headers },
    );
  }
}
