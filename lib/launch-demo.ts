import type { TokenChain } from "../constants/types.ts";
import {
  demoLaunchBalanceMessage,
  estimateDemoLaunch,
  launchInitialBuyUnits,
} from "./launch-estimate-demo.ts";
import {
  type LaunchFormValues,
  launchFormSchema,
} from "./validations/token-schema.ts";

export type LaunchDemoScenario =
  | "success"
  | "wallet-rejected"
  | "upload-error"
  | "deploy-error"
  | "metadata-error";

export type LaunchDemoInput = {
  chain: TokenChain;
  details: LaunchFormValues;
  account: string;
  paymentBalance?: string;
};
export { launchInitialBuyUnits } from "./launch-estimate-demo.ts";

/** A local simulation checkpoint, never a contract address or transaction hash. */
export type DemoLaunchDeployment = Readonly<{
  source: "demo";
  id: string;
  requestKey: string;
  account: string;
  chain: TokenChain;
  createdAt: number;
}>;

export type DemoLaunchProgress =
  | {
      stage:
        | "checking-network"
        | "signing-in"
        | "uploading"
        | "checking-access"
        | "awaiting-approval"
        | "deploying";
    }
  | {
      stage: "deployed" | "saving-metadata" | "completed";
      deployment: DemoLaunchDeployment;
    };

export type DemoLaunchResult = {
  source: "demo";
  deployment: DemoLaunchDeployment;
  completedAt: number;
};

export type DemoLaunchRequest = {
  input: LaunchDemoInput;
  signal: AbortSignal;
  onProgress: (event: DemoLaunchProgress) => void;
  recovery?: DemoLaunchDeployment;
};
export type DemoLaunchExecutor = (
  request: DemoLaunchRequest,
) => Promise<DemoLaunchResult>;

export class LaunchDemoError extends Error {
  readonly code:
    | Exclude<LaunchDemoScenario, "success">
    | "invalid-input"
    | "configuration-unavailable"
    | "insufficient-balance";
  readonly deployment?: DemoLaunchDeployment;

  constructor(
    code:
      | Exclude<LaunchDemoScenario, "success">
      | "invalid-input"
      | "configuration-unavailable"
      | "insufficient-balance",
    message: string,
    deployment?: DemoLaunchDeployment,
  ) {
    super(message);
    this.name = "LaunchDemoError";
    this.code = code;
    this.deployment = deployment;
  }
}

const imageIds = new WeakMap<File, number>();
const deployments = new WeakMap<DemoLaunchDeployment, string>();
const completedLaunches = new WeakMap<DemoLaunchResult, string>();
let sequence = 0;

/** Only a completed local run can become a discoverable local token. */
export function isCompletedDemoLaunch(
  result: DemoLaunchResult,
  input: LaunchDemoInput,
): boolean {
  const key = launchDemoInputKey(input);
  return Boolean(
    key &&
      completedLaunches.get(result) === key &&
      deployments.get(result.deployment) === key,
  );
}

/** Bind recovery to the selected chain, details, account, and exact file. */
export function launchDemoInputKey(input: LaunchDemoInput): string | undefined {
  const parsed = launchFormSchema.safeParse(input.details);
  if (
    !parsed.success ||
    !/^0x[\da-f]{40}$/i.test(input.account) ||
    (input.chain !== "assetchain" && input.chain !== "bnb")
  )
    return;
  const details = parsed.data;
  if (
    details.mode === "quick" &&
    input.chain === "assetchain" &&
    launchInitialBuyUnits(details.liquidityAmount) === undefined
  )
    return;
  let imageId = imageIds.get(details.image);
  if (imageId === undefined) {
    imageId = ++sequence;
    imageIds.set(details.image, imageId);
  }
  return JSON.stringify([
    input.account.toLowerCase(),
    input.chain,
    details.mode,
    details.name,
    details.symbol,
    details.description ?? "",
    imageId,
    details.socialLinks.telegram ?? "",
    details.socialLinks.twitter ?? "",
    details.socialLinks.website ?? "",
    details.socialLinks.discord ?? "",
    details.mode === "quick"
      ? [
          details.initialBuyUnit ?? "payment",
          input.chain === "assetchain"
            ? launchInitialBuyUnits(details.liquidityAmount)?.toString()
            : (details.liquidityAmount ?? ""),
        ]
      : details.percentage,
  ]);
}

/** V1 ordering as a local preview. No upload, signature, RPC, or API is made. */
export function createDemoLaunchExecutor(
  scenario: LaunchDemoScenario = "success",
): DemoLaunchExecutor {
  return (request) =>
    new Promise((resolve, reject) => {
      const { signal, onProgress } = request;
      if (signal.aborted) {
        reject(new DOMException("Launch cancelled.", "AbortError"));
        return;
      }
      const input: LaunchDemoInput = {
        chain: request.input.chain,
        account: request.input.account,
        paymentBalance: request.input.paymentBalance,
        details: {
          ...request.input.details,
          socialLinks: { ...request.input.details.socialLinks },
        },
      };
      const requestKey = launchDemoInputKey(input);
      let deployment = request.recovery;
      if (
        !requestKey ||
        (deployment && deployments.get(deployment) !== requestKey)
      ) {
        reject(
          new LaunchDemoError(
            "invalid-input",
            "Review the token details and wallet before continuing.",
          ),
        );
        return;
      }
      let needsApproval = false;
      // An accepted deployment already spent its launch cost. Recovery only saves metadata.
      if (!deployment) {
        if (input.chain !== "assetchain") {
          reject(
            new LaunchDemoError(
              "configuration-unavailable",
              "BNB Chain launch estimates and execution are unavailable.",
            ),
          );
          return;
        }
        try {
          const estimate = estimateDemoLaunch(
            input.details,
            input.paymentBalance,
          );
          needsApproval =
            (launchInitialBuyUnits(estimate.totalCost) ?? BigInt(0)) >
            BigInt(0);
          if (!estimate.affordable) {
            reject(
              new LaunchDemoError(
                "insufficient-balance",
                demoLaunchBalanceMessage(estimate),
              ),
            );
            return;
          }
        } catch {
          reject(
            new LaunchDemoError(
              "invalid-input",
              "The payment balance or launch estimate is unavailable.",
            ),
          );
          return;
        }
      }
      const timers = new Set<ReturnType<typeof setTimeout>>();
      let settled = false;
      const cleanup = () => {
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
        signal.removeEventListener("abort", cancel);
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };
      const cancel = () =>
        fail(new DOMException("Launch cancelled.", "AbortError"));
      const emit = (event: DemoLaunchProgress) => {
        if (settled || signal.aborted) return;
        try {
          onProgress(event);
        } catch (error) {
          fail(error);
        }
      };
      const schedule = (after: number, action: () => void) => {
        const timer = setTimeout(() => {
          timers.delete(timer);
          if (!settled && !signal.aborted) action();
        }, after);
        timers.add(timer);
      };
      const save = () => {
        if (!deployment) return;
        if (scenario === "metadata-error") {
          fail(
            new LaunchDemoError(
              "metadata-error",
              "Token details could not be saved. Retry saving without deploying again.",
              deployment,
            ),
          );
          return;
        }
        const result: DemoLaunchResult = Object.freeze({
          source: "demo",
          deployment,
          completedAt: Date.now(),
        });
        settled = true;
        cleanup();
        try {
          onProgress({ stage: "completed", deployment });
          completedLaunches.set(result, requestKey);
          resolve(result);
        } catch (error) {
          reject(error);
        }
      };
      signal.addEventListener("abort", cancel, { once: true });
      if (deployment) {
        schedule(1400, save);
        emit({ stage: "saving-metadata", deployment });
        return;
      }
      schedule(650, () => emit({ stage: "signing-in" }));
      schedule(1300, () => emit({ stage: "uploading" }));
      schedule(2400, () => {
        if (scenario === "upload-error") {
          fail(
            new LaunchDemoError(
              "upload-error",
              "Image upload failed. Your selected image is still available to retry.",
            ),
          );
        } else emit({ stage: "checking-access" });
      });
      if (needsApproval)
        schedule(3000, () => emit({ stage: "awaiting-approval" }));
      schedule(3800, () => {
        if (scenario === "wallet-rejected") {
          fail(
            new LaunchDemoError(
              "wallet-rejected",
              "The launch request was declined. No deployment was completed.",
            ),
          );
        } else emit({ stage: "deploying" });
      });
      schedule(5200, () => {
        if (scenario === "deploy-error") {
          fail(
            new LaunchDemoError(
              "deploy-error",
              "The deployment did not complete. Review your details and try again.",
            ),
          );
          return;
        }
        deployment = Object.freeze({
          source: "demo",
          id: `demo-launch-${Date.now()}-${++sequence}`,
          requestKey,
          account: input.account,
          chain: input.chain,
          createdAt: Date.now(),
        });
        deployments.set(deployment, requestKey);
        emit({ stage: "deployed", deployment });
      });
      schedule(5600, () => {
        if (deployment) emit({ stage: "saving-metadata", deployment });
      });
      schedule(7000, save);
      emit({ stage: "checking-network" });
    });
}
