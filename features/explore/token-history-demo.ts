import { BNB_TOKEN_FIXTURES } from "../../constants/bnb-token-fixtures.ts";
import type { Token } from "../../constants/types.ts";
import { getTokenChain, tokenChainKey } from "../../lib/token-chains.ts";

export type TokenHistoryIdentity = Pick<
  Token,
  "id" | "chain" | "marketPreview"
>;

export type SampleTokenMovement = Readonly<{
  step: number;
  movement: number;
}>;

export const sampleTokenPeriods = ["1h", "4h", "6h", "24h"] as const;
export type SampleTokenPeriod = (typeof sampleTokenPeriods)[number];
const periodHours: Record<SampleTokenPeriod, number> = {
  "1h": 1,
  "4h": 4,
  "6h": 6,
  "24h": 24,
};

const fixtureTokenIds = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
] as const;

/** Illustration only: these unitless values are not prices or market history. */
function createSampleMovement(tokenId: string): readonly SampleTokenMovement[] {
  let seed = 2_166_136_261;
  for (const character of tokenId) {
    seed = Math.imul(seed ^ character.charCodeAt(0), 16_777_619) >>> 0;
  }
  const direction = seed % 2 === 0 ? 0.55 : -0.55;
  let movement = 100;
  return Object.freeze(
    Array.from({ length: 25 }, (_, step) => {
      if (step > 0) {
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        movement += direction + ((seed >>> 0) / 4_294_967_296 - 0.5) * 7;
      }
      return Object.freeze({
        step,
        movement: Math.round(movement * 100) / 100,
      });
    }),
  );
}

const sampleMovements: ReadonlyMap<string, readonly SampleTokenMovement[]> =
  new Map([
    ...fixtureTokenIds.map(
      (id) => [tokenChainKey({ id }), createSampleMovement(id)] as const,
    ),
    ...BNB_TOKEN_FIXTURES.map(
      (token) =>
        [
          tokenChainKey(token),
          createSampleMovement(tokenChainKey(token)),
        ] as const,
    ),
  ]);

function validMovement(
  points: readonly SampleTokenMovement[] | undefined,
  contiguous = true,
) {
  if (!Array.isArray(points) || points.length < 1 || points.length > 25)
    return false;
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    if (
      !point ||
      !Number.isSafeInteger(point.step) ||
      point.step < 0 ||
      !Number.isFinite(point.movement) ||
      point.movement < 0 ||
      (index > 0 &&
        (point.step <= points[index - 1].step ||
          (contiguous && point.step !== points[index - 1].step + 1)))
    )
      return false;
  }
  return true;
}

/** Market previews use only observed demo ticks; local launches gain no past history. */
export function sampleTokenMovement(
  token: TokenHistoryIdentity,
): readonly SampleTokenMovement[] | undefined {
  const chain = getTokenChain(token);
  if (!chain || token.id.startsWith("demo-launch-")) return undefined;
  if (token.marketPreview !== undefined) {
    const sourceChain = token.marketPreview?.chain ?? "assetchain";
    if (sourceChain !== chain) return undefined;
    const points = token.marketPreview?.movement;
    return validMovement(points) ? points : undefined;
  }
  return sampleMovements.get(tokenChainKey(token));
}

/** Hourly fixture movement is a token illustration, never a personal P&L value. */
export function tokenMovementChange(
  points: readonly SampleTokenMovement[],
  period: SampleTokenPeriod,
): number | undefined {
  // Direct consumers receive the same strict window contract as token previews.
  // Never calculate a return from duplicate/reordered hours or a partial bad path.
  if (!validMovement(points, false) || !Object.hasOwn(periodHours, period))
    return undefined;
  const latest = points[points.length - 1];
  if (!latest) return undefined;
  const reference = points.find(
    (point) => point.step === latest.step - periodHours[period],
  );
  if (
    !reference ||
    !Number.isFinite(reference.movement) ||
    reference.movement <= 0 ||
    !Number.isFinite(latest.movement)
  )
    return undefined;
  const change =
    ((latest.movement - reference.movement) / reference.movement) * 100;
  return Number.isFinite(change) ? change : undefined;
}

export function sampleTokenChange(
  token: TokenHistoryIdentity,
  period: SampleTokenPeriod,
): number | undefined {
  const points = sampleTokenMovement(token);
  return points ? tokenMovementChange(points, period) : undefined;
}

export function tokenChangeDirection(
  change: number | undefined,
): "up" | "down" | "flat" {
  if (
    change === undefined ||
    !Number.isFinite(change) ||
    Math.abs(change) < 0.005
  )
    return "flat";
  return change < 0 ? "down" : "up";
}
