"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { LaunchCelebration } from "@/components/ui/launch-celebration";
import { useToast } from "@/components/ui/toast";
import { useRewardAccount } from "@/features/creator-reward/reward-session-provider";
import { LaunchpadWalletControl } from "@/features/demo/launchpad-wallet-control";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useTestnetMarkets } from "@/features/execution/testnet-market-provider";
import { useOptionalTestnetAssets } from "@/features/profile/testnet-assets-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import { bridgeAmountFromUnits } from "@/lib/bridge-amount";
import {
  type ArtworkIntentHint,
  type ArtworkIntentStatus,
  clearArtworkIntentHint,
  readArtworkIntentHint,
  requestArtworkIntent,
  retainArtworkIntentHint,
} from "@/lib/testnet/launch-artwork-intent";
import { uploadTestnetTokenImage } from "@/lib/testnet/launch-image";
import {
  discardTestnetLaunch as discard,
  restoreTestnetLaunch as restore,
  retainTestnetLaunch as retain,
} from "@/lib/testnet/launch-journal";
import type { LaunchMetadataResult } from "@/lib/testnet/launch-metadata-api";
import {
  approveTestnetLaunch,
  executeTestnetLaunch,
  inspectTestnetLaunchSubmission,
  quoteTestnetLaunch,
  type TestnetLaunchDeployment,
  TestnetLaunchError,
  type TestnetLaunchInput,
  type TestnetLaunchQuote,
  type TestnetLaunchSubmission,
  testnetLaunchIntentKey,
} from "@/lib/testnet/launchpad-create";
import { RewardSessionError } from "@/lib/testnet/reward-session";
import { formatLaunchAmount } from "@/lib/token-amount-format";
import { appendTokenRouteQuery } from "@/lib/token-contract-identity";
import {
  connectSelectedWallet,
  testnetWalletNetwork,
} from "@/lib/wallet/network";
import { CreationFee } from "./creation-fee";
import type { LaunchReviewProps } from "./launch-review";
import styles from "./launch-review.module.css";
import { TestnetLaunchDialogContent } from "./testnet-launch-dialog-content";

const progressCopy: Record<string, string | undefined> = {
  uploading: "Uploading your token image",
  approving: "Waiting for token approval",
  "approval-confirming": "Confirming approval…",
  "checking-metadata": "Check saved details",
  "saving-metadata": "Saving token details",
  "saving-artwork": "Saving your token artwork",
  confirming: "Confirming transaction…",
  verifying: "Verifying wallet…",
  switching: "Switching network…",
  deploying: "Creating your token",
};
const indexedSaveRetryDelays = [1_000, 2_000, 4_000, 6_000];

function waitForIndexedSave(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    signal.addEventListener("abort", abort, { once: true });
  });
}

/** A changed review cannot inherit another wallet's pending deployment or saved image. */
export function TestnetLaunchReview(props: LaunchReviewProps) {
  const wallet = useWallet();
  const [identity, setIdentity] = useState({
    provider: wallet.provider,
    epoch: 0,
  });
  if (identity.provider !== wallet.provider)
    setIdentity({ provider: wallet.provider, epoch: identity.epoch + 1 });
  const details = props.details;
  const key = JSON.stringify([
    props.chain,
    wallet.address?.toLowerCase(),
    wallet.walletId,
    wallet.chainId,
    identity.epoch,
    details.name,
    details.symbol,
    details.mode,
    details.mode === "quick" ? details.liquidityAmount : details.percentage,
    details.mode === "quick" ? details.initialBuyUnit : "payment",
    details.image.name,
    details.image.size,
    details.image.lastModified,
    details.description,
    details.socialLinks,
  ]);
  return <TestnetLaunchReviewBody key={key} {...props} />;
}

function TestnetLaunchReviewBody({
  chain,
  details,
  active,
  onEdit,
  onReset,
  onComplete,
  onLockChange,
  returnFocusRef,
  open,
  onOpenChange,
}: LaunchReviewProps) {
  const { t: tr } = useLocale(),
    wallet = useWallet(),
    mode = useExecutionMode();
  const auth = useRewardAccount(),
    markets = useTestnetMarkets(),
    assets = useOptionalTestnetAssets();
  const { toast } = useToast();
  const network = testnetWalletNetwork(chain);
  const [phase, setPhase] = useState("review"),
    [error, setError] = useState("");
  const [quote, setQuote] = useState<TestnetLaunchQuote>(),
    [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false),
    [imageUrl, setImageUrl] = useState<string>();
  const [hostedImage, setHostedImage] = useState<string>();
  const [submission, setSubmission] = useState<TestnetLaunchSubmission>();
  const [deployment, setDeployment] = useState<TestnetLaunchDeployment>();
  const [metadataAttempted, setMetadataAttempted] = useState(false);
  const [metadataQueued, setMetadataQueued] = useState(false);
  const [artwork, setArtwork] = useState<ArtworkIntentHint>();
  const [appliedArtwork, setAppliedArtwork] =
    useState<Extract<ArtworkIntentStatus, { status: "applied" }>>();
  const busyRef = useRef(false),
    generation = useRef(0);
  const closeHandled = useRef(false);
  const input: TestnetLaunchInput | undefined = wallet.address
    ? {
        chain,
        chainId: network.id as 42421 | 97,
        account: wallet.address,
        providerId: wallet.walletId,
        name: details.name,
        symbol: details.symbol,
        initialPurchaseAmount:
          details.mode === "quick" ? details.liquidityAmount || "0" : "0",
        initialPurchaseUnit:
          details.mode === "quick"
            ? (details.initialBuyUnit ?? "payment")
            : "payment",
        teamAllocation:
          details.mode === "structured"
            ? ((Number(details.percentage) / 10) as 1 | 2 | 3 | 4 | 5)
            : 0,
        draftKey: JSON.stringify([
          details.image.name,
          details.image.size,
          details.image.lastModified,
        ]).slice(0, 240),
      }
    : undefined;
  const intentKey = input ? testnetLaunchIntentKey(input) : undefined;
  const artworkKey =
    input && intentKey
      ? JSON.stringify([
          input.chainId,
          input.account.toLowerCase(),
          input.name,
          input.symbol,
          input.initialPurchaseAmount,
          input.initialPurchaseUnit,
          input.teamAllocation,
          input.draftKey,
          details.description,
          Object.entries(details.socialLinks ?? {})
            .filter(([, value]) => value)
            .sort(([first], [second]) => first.localeCompare(second)),
        ])
      : undefined;
  const latest = useRef({
    mode,
    intentKey,
    provider: wallet.provider,
    account: wallet.address,
    chainId: wallet.chainId,
    active,
    open,
  });
  useLayoutEffect(() => {
    latest.current = {
      mode,
      intentKey,
      provider: wallet.provider,
      account: wallet.address,
      chainId: wallet.chainId,
      active,
      open,
    };
  }, [
    mode,
    intentKey,
    wallet.provider,
    wallet.address,
    wallet.chainId,
    active,
    open,
  ]);
  useEffect(() => {
    const url = URL.createObjectURL(details.image);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [details.image]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const current = (
    key: string | undefined,
    provider: typeof wallet.provider,
    serial: number,
  ) =>
    latest.current.mode === "testnet" &&
    latest.current.active &&
    latest.current.open &&
    latest.current.intentKey === key &&
    latest.current.provider === provider &&
    latest.current.chainId === network.id &&
    generation.current === serial;
  const options = (key: string | undefined, serial: number, url?: string) => ({
    provider: wallet.provider as NonNullable<typeof wallet.provider>,
    mode: () => latest.current.mode,
    currentIntent: () => latest.current.intentKey,
    isCurrent: () => current(key, wallet.provider, serial),
    onStatus: (status: string) => {
      if (current(key, wallet.provider, serial) && status !== "quoting")
        setPhase(status);
    },
    onSubmitted: (value: TestnetLaunchSubmission) => {
      retain({
        submission: value,
        logoUrl: url ?? hostedImage,
        metadataAttempted: false,
      });
      if (current(key, wallet.provider, serial)) setSubmission(value);
    },
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentKey binds the complete immutable review input.
  useEffect(() => {
    if (
      !open ||
      !active ||
      !input ||
      !intentKey ||
      !wallet.provider ||
      wallet.chainId !== network.id ||
      mode !== "testnet" ||
      busyRef.current
    )
      return;
    let alive = true;
    const serial = generation.current;
    const artworkHint = artworkKey
      ? readArtworkIntentHint(artworkKey)
      : undefined;
    if (artworkHint) {
      setArtwork(artworkHint);
      if (artworkHint.walletAsked) {
        const saved = restore(intentKey);
        if (
          saved?.submission.action === "create" &&
          saved.submission.hash === artworkHint.hash
        )
          setSubmission(saved.submission);
        setPhase("checking");
        setLoading(false);
        return;
      }
    }
    const saved = restore(intentKey);
    if (saved) {
      setSubmission(saved.submission);
      setHostedImage(saved.logoUrl);
      setMetadataAttempted(saved.metadataAttempted ?? false);
      setMetadataQueued(saved.metadataQueued ?? false);
      setPhase("checking");
      setError("");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    quoteTestnetLaunch(input, options(intentKey, serial))
      .then((value) => {
        if (alive && current(intentKey, wallet.provider, serial))
          setQuote(value);
      })
      .catch((failure) => {
        if (alive && current(intentKey, wallet.provider, serial))
          setError(
            failure instanceof Error
              ? failure.message
              : "A launch quote could not be loaded.",
          );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [
    intentKey,
    open,
    active,
    wallet.provider,
    wallet.chainId,
    network.id,
    mode,
    revision,
  ]);
  const progressMessage = progressCopy[phase];
  const pending = Boolean(progressMessage);
  useEffect(() => {
    onLockChange(
      pending || Boolean(submission) || artwork?.walletAsked === true,
    );
    return () => onLockChange(false);
  }, [pending, submission, onLockChange, artwork?.walletAsked]);
  useEffect(() => {
    if (open) closeHandled.current = false;
  }, [open]);
  const wrongNetwork = Boolean(wallet.address && wallet.chainId !== network.id);
  const matchingQuote = quote?.intentKey === intentKey ? quote : undefined;
  const protectedLaunch = deployment?.profileId === "protected-v1";
  const artworkPending = artwork?.walletAsked === true;
  const report = (
    title: string,
    description: string,
    variant: "success" | "error" | "info",
  ) => toast({ title: tr(title), description, variant });

  async function checkArtwork(
    hint: ArtworkIntentHint,
    isCurrent: () => boolean,
    afterConfirmation = false,
  ) {
    if (!auth || !input) throw Error("Verify your wallet to continue.");
    setPhase("checking-metadata");
    const state = await auth.runAuthenticated(async (session, signal) => {
      if (
        session.scope.account.toLowerCase() !== input.account.toLowerCase() ||
        session.scope.chainId !== input.chainId ||
        !isCurrent()
      )
        throw Error("Reconnect the wallet that submitted this launch.");
      const read = () =>
        requestArtworkIntent(
          chain,
          session.token,
          {
            method: "GET",
            id: hint.id,
          },
          signal,
        );
      let result = await read();
      if (result.status === "prepared" && hint.hash) {
        result = await requestArtworkIntent(
          chain,
          session.token,
          {
            method: "PUT",
            id: hint.id,
            body: { transactionHash: hint.hash },
          },
          signal,
        );
      }
      if (afterConfirmation) {
        for (const delay of indexedSaveRetryDelays) {
          if (result.status !== "submitted" || !isCurrent()) break;
          await waitForIndexedSave(delay, signal);
          result = await read();
        }
      }
      return result;
    });
    if (!isCurrent()) return;
    showArtworkStatus(state);
  }

  function showArtworkStatus(state: ArtworkIntentStatus) {
    if (state.status === "applied") {
      setAppliedArtwork(state);
      setPhase("success");
      markets.refresh();
      assets?.refresh();
      void onComplete().catch(() => {});
      report(
        "Token created",
        tr("{name} ({symbol}) is ready.", {
          name: details.name,
          symbol: details.symbol,
        }),
        "success",
      );
      return;
    }
    setPhase("checking");
    if (state.status === "prepared") {
      setError(
        "Waiting for your wallet transaction. Check your wallet activity and then check again.",
      );
    } else if (state.status === "submitted") {
      setError(
        "Your artwork is saved. We’re waiting for the launch to be indexed.",
      );
      markets.refresh();
      assets?.refresh();
    } else {
      setError(
        state.status === "expired"
          ? "This saved launch expired. Check your wallet activity before starting a new launch."
          : "The indexed transaction did not match this launch. Check your wallet activity before starting a new launch.",
      );
    }
  }

  function allowAfterRevert(
    hint: ArtworkIntentHint,
    hintKey: string,
    record: TestnetLaunchSubmission,
  ) {
    discard(record.hash);
    setSubmission(undefined);
    setArtwork(
      retainArtworkIntentHint(hintKey, {
        id: crypto.randomUUID(),
        logoUrl: hint.logoUrl,
      }),
    );
    setPhase("review");
    setError(
      "The launch transaction reverted. Review the quote before trying again.",
    );
    setRevision((value) => value + 1);
  }

  async function createWithArtwork(
    freshReview: TestnetLaunchQuote,
    key: string,
    serial: number,
    hintKey: string,
  ) {
    if (!auth || !input) throw Error("Verify your wallet to continue.");
    const isCurrent = () => current(key, wallet.provider, serial);
    const launchAuth = auth;
    const run = async () => {
      if (!isCurrent()) return;
      let hint = readArtworkIntentHint(hintKey) ?? { id: crypto.randomUUID() };
      const saveHint = (patch: Partial<ArtworkIntentHint>) => {
        hint = retainArtworkIntentHint(hintKey, { ...hint, ...patch });
        if (isCurrent()) setArtwork(hint);
      };
      if (hint.walletAsked) {
        setArtwork(hint);
        await checkArtwork(hint, isCurrent);
        return;
      }
      saveHint({});
      let bearer: string | undefined;
      let knownStatus: ArtworkIntentStatus | undefined;
      let metadataSaveStarted = false;
      const launchOptions = options(key, serial);
      try {
        const result = await executeTestnetLaunch(freshReview, {
          ...launchOptions,
          beforeCreate: async (fresh) => {
            try {
              return await launchAuth.runAuthenticated(
                async (session, signal) => {
                  if (
                    session.scope.account.toLowerCase() !==
                      fresh.input.account.toLowerCase() ||
                    session.scope.chainId !== fresh.input.chainId
                  )
                    throw Error("Verify the wallet creating this token.");
                  let logoUrl = hint.logoUrl;
                  if (!logoUrl) {
                    setPhase("uploading");
                    logoUrl = await uploadTestnetTokenImage(details.image, {
                      isCurrent,
                      signal,
                    });
                    saveHint({ logoUrl });
                  }
                  if (!isCurrent())
                    throw Error(
                      "Your wallet or launch details changed. Review again.",
                    );
                  setPhase("saving-artwork");
                  const state = await requestArtworkIntent(
                    chain,
                    session.token,
                    {
                      method: "POST",
                      body: {
                        requestId: hint.id,
                        factory: fresh.factory,
                        paymentToken: fresh.paymentToken,
                        data: fresh.data,
                        name: fresh.input.name,
                        symbol: fresh.input.symbol,
                        logoUrl,
                        description: details.description,
                        socialLinks: details.socialLinks,
                      },
                    },
                    signal,
                  );
                  if (state.status !== "prepared") {
                    knownStatus = state;
                    throw Error("This launch already has saved details.");
                  }
                  bearer = session.token;
                  return state.calldataSuffix;
                },
              );
            } catch (error) {
              throw new TestnetLaunchError(
                "intent-unavailable",
                error instanceof Error
                  ? error.message
                  : "Your token artwork could not be saved. Try again before launching.",
              );
            }
          },
          beforeWallet: () => {
            const latestHint = readArtworkIntentHint(hintKey);
            if (latestHint?.id !== hint.id || latestHint.walletAsked)
              throw new TestnetLaunchError(
                "intent-already-submitted",
                "This launch is open in another tab. Check its status there.",
              );
            saveHint({ walletAsked: true });
          },
          onSubmitted: (record) => {
            saveHint({ walletAsked: true, hash: record.hash });
            launchOptions.onSubmitted(record);
            if (bearer) {
              // Start the authenticated handoff even if the review closes before the receipt.
              return requestArtworkIntent(chain, bearer, {
                method: "PUT",
                id: hint.id,
                body: { transactionHash: record.hash },
              }).then((state) => {
                knownStatus = state;
              });
            }
          },
        });
        if (!isCurrent()) return;
        if (result.status === "reverted" && result.submission) {
          allowAfterRevert(hint, hintKey, result.submission);
          return;
        }
        if (result.deployment && result.submission) {
          metadataSaveStarted = true;
          setDeployment(result.deployment);
          await persistConfirmedLaunch(
            result.deployment,
            result.submission,
            hint.logoUrl,
            serial,
            key,
            wallet.provider,
          );
          return;
        }
        if (knownStatus?.status === "applied") showArtworkStatus(knownStatus);
        else await checkArtwork(hint, isCurrent, result.status === "confirmed");
      } catch (error) {
        if (knownStatus && !metadataSaveStarted) {
          if (
            knownStatus.status === "submitted" ||
            knownStatus.status === "applied"
          )
            saveHint({ walletAsked: true, hash: knownStatus.transactionHash });
          if (isCurrent()) showArtworkStatus(knownStatus);
          return;
        }
        if (
          error instanceof TestnetLaunchError &&
          error.code === "wallet-rejected"
        )
          saveHint({ walletAsked: false });
        throw error;
      }
    };
    if (navigator.locks) {
      await navigator.locks.request(
        `moonpie-launch-artwork:${hintKey}`,
        { ifAvailable: true },
        async (lock) => {
          if (!lock)
            throw Error(
              "This launch is open in another tab. Check its status there.",
            );
          await run();
        },
      );
    } else await run();
  }

  async function saveMetadata(
    value: TestnetLaunchDeployment,
    record: TestnetLaunchSubmission,
    url: string,
    checkOnly: boolean,
  ) {
    if (!auth) throw Error("Verify your wallet to continue.");
    const serial = generation.current,
      key = intentKey,
      provider = wallet.provider;
    if (!current(key, provider, serial))
      throw Error("Your wallet or launch details changed. Review again.");
    setPhase(checkOnly ? "checking-metadata" : "saving-metadata");
    retain({
      submission: record,
      logoUrl: url,
      metadataAttempted: true,
      tokenAddress: value.tokenAddress,
    });
    setMetadataAttempted(true);
    const result = await auth.runAuthenticated(async (session, signal) => {
      if (
        session.scope.account.toLowerCase() !== value.creator.toLowerCase() ||
        session.scope.chainId !== value.chainId
      )
        throw Error("Reconnect the wallet that created this token.");
      const request = async (check: boolean): Promise<LaunchMetadataResult> => {
        if (!current(key, provider, serial))
          throw Error("Your wallet or launch details changed. Review again.");
        let response: Response;
        try {
          response = await fetch("/api/launchpad/testnet/launch/metadata", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${session.token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              submission: record,
              logoUrl: url,
              description: details.description,
              socialLinks: details.socialLinks,
              checkOnly: check,
            }),
            signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
            cache: "no-store",
            credentials: "omit",
            redirect: "error",
          });
        } catch (failure) {
          if (signal.aborted || value.profileId !== "protected-v1")
            throw failure;
          return { status: "checking" };
        }
        if (response.status === 401) throw new RewardSessionError("expired");
        if (response.status === 403)
          throw Error("Reconnect the wallet that created this token.");
        if (response.status === 409)
          throw Error("The saved details do not match the indexed launch.");
        if (response.status >= 500 && value.profileId === "protected-v1")
          return { status: "checking" };
        if (!response.ok)
          throw Error(
            "The token details could not be saved. Your deployment remains available to recover.",
          );
        return response.json() as Promise<LaunchMetadataResult>;
      };
      let result = await request(checkOnly);
      if (value.profileId === "protected-v1" && !checkOnly) {
        for (const delay of indexedSaveRetryDelays) {
          if (result.status !== "checking" || result.queued) break;
          await waitForIndexedSave(delay, signal);
          result = await request(true);
          if (
            result.status === "not-saved" ||
            (result.status === "checking" && !result.queued)
          )
            result = await request(false);
        }
      }
      return result;
    });
    if (!current(key, provider, serial)) return;
    if (result.status !== "saved") {
      if (result.status === "checking" && result.queued) {
        retain({
          submission: record,
          logoUrl: url,
          tokenAddress: value.tokenAddress,
          metadataQueued: true,
        });
        setMetadataQueued(true);
        setPhase("checking");
        markets.refresh();
        void onComplete().catch(() => {});
        return;
      }
      if (result.status === "not-saved") {
        retain({
          submission: record,
          logoUrl: url,
          metadataAttempted: false,
          metadataQueued: false,
          tokenAddress: value.tokenAddress,
        });
        setMetadataAttempted(false);
        setMetadataQueued(false);
        setError(
          "Your deployment is confirmed. Retry saving its details to finish without creating another token.",
        );
      } else
        setError(
          value.profileId === "protected-v1"
            ? "Your token was created. Its artwork and details are still waiting to be saved."
            : (result.message ??
                "The deployment is confirmed. Check whether its details have been saved before retrying."),
        );
      setPhase("checking");
      return;
    }
    // The saved, receipt-validated record is available before paginated discovery refreshes.
    if (
      !result.record ||
      result.record.tokenAddress.toLowerCase() !==
        value.tokenAddress.toLowerCase() ||
      result.record.exchangeAddress.toLowerCase() !==
        value.exchangeAddress.toLowerCase() ||
      result.record.owner.toLowerCase() !== value.creator.toLowerCase() ||
      result.record.chain !== chain ||
      result.record.chainId !== value.chainId
    )
      throw Error(
        "The token details could not be saved. Your deployment remains available to recover.",
      );
    retain({
      submission: record,
      logoUrl: url,
      tokenAddress: value.tokenAddress,
      metadataSaved: true,
    });
    markets.publishSavedLaunch(result.record);
    setPhase("success");
    markets.refresh();
    assets?.refresh();
    void onComplete().catch(() => {});
    report(
      "Token created",
      tr("{name} ({symbol}) is ready.", {
        name: value.name,
        symbol: value.symbol,
      }),
      "success",
    );
  }

  async function persistConfirmedLaunch(
    value: TestnetLaunchDeployment,
    record: TestnetLaunchSubmission,
    knownLogo: string | undefined,
    serial: number,
    key: string | undefined,
    provider: typeof wallet.provider,
  ) {
    let url = knownLogo || hostedImage || artwork?.logoUrl;
    if (!url) {
      setPhase("uploading");
      url = await uploadTestnetTokenImage(details.image, {
        isCurrent: () => current(key, provider, serial),
      });
      setHostedImage(url);
    }
    await saveMetadata(value, record, url, false);
  }

  async function action() {
    if (busyRef.current) return;
    if (!wallet.provider || !wallet.address || !intentKey) return;
    busyRef.current = true;
    setError("");
    if (wrongNetwork) {
      setPhase("switching");
      try {
        await connectSelectedWallet({
          provider: wallet.provider,
          network,
          isCurrent: () =>
            latest.current.mode === "testnet" &&
            latest.current.active &&
            latest.current.open &&
            latest.current.provider === wallet.provider &&
            latest.current.account?.toLowerCase() ===
              wallet.address?.toLowerCase(),
        });
        setPhase("review");
        setRevision((v) => v + 1);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "The network could not be selected.",
        );
        setPhase("error");
      } finally {
        busyRef.current = false;
      }
      return;
    }
    // An existing public hash can be checked without a private backend session.
    const savedArtwork = artworkKey
      ? readArtworkIntentHint(artworkKey)
      : undefined;
    if (
      !auth?.authenticated &&
      (!submission || deployment || savedArtwork?.walletAsked)
    ) {
      setPhase("verifying");
      try {
        await auth?.verifyWallet();
        setPhase(savedArtwork?.walletAsked ? "checking" : "review");
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Verify your wallet to continue.",
        );
        setPhase("error");
      } finally {
        busyRef.current = false;
      }
      return;
    }
    const serial = generation.current,
      key = intentKey,
      provider = wallet.provider;
    let refreshQuote = false;
    try {
      const isCurrent = () => current(key, provider, serial);
      if (savedArtwork?.walletAsked) {
        setArtwork(savedArtwork);
        if (
          submission?.action === "create" &&
          submission.hash === savedArtwork.hash &&
          artworkKey
        ) {
          const verified = await inspectTestnetLaunchSubmission(submission);
          if (!isCurrent()) return;
          if (verified.status === "reverted") {
            allowAfterRevert(savedArtwork, artworkKey, submission);
            return;
          }
          if (verified.deployment) {
            setDeployment(verified.deployment);
            await persistConfirmedLaunch(
              verified.deployment,
              submission,
              savedArtwork.logoUrl,
              serial,
              key,
              provider,
            );
            return;
          }
          await checkArtwork(savedArtwork, isCurrent, false);
          return;
        }
        await checkArtwork(savedArtwork, isCurrent, Boolean(deployment));
        return;
      }
      if (deployment && submission?.action === "create") {
        let url = hostedImage || artwork?.logoUrl;
        if (!url) {
          setPhase("uploading");
          url = await uploadTestnetTokenImage(details.image, {
            isCurrent: () => current(key, provider, serial),
          });
          setHostedImage(url);
        }
        await saveMetadata(
          deployment,
          submission,
          url,
          protectedLaunch ? metadataQueued : metadataAttempted,
        );
        return;
      }
      if (submission) {
        setPhase(
          submission.action === "approve"
            ? "approval-confirming"
            : "confirming",
        );
        const inspected = await inspectTestnetLaunchSubmission(submission);
        if (!current(key, provider, serial)) return;
        if (
          inspected.status === "confirmed" &&
          submission.action === "approve"
        ) {
          discard(submission.hash);
          setSubmission(undefined);
          setPhase("approved");
          refreshQuote = true;
          report(
            "Approval complete",
            tr("Your token approval is ready. Continue to create your token."),
            "success",
          );
        } else if (inspected.status === "confirmed" && inspected.deployment) {
          setDeployment(inspected.deployment);
          assets?.refresh();
          retain({
            submission,
            logoUrl: hostedImage || artwork?.logoUrl,
            metadataAttempted,
            metadataQueued,
            tokenAddress: inspected.deployment.tokenAddress,
          });
          if (!auth?.authenticated) {
            setPhase("checking");
            return;
          }
          await saveMetadata(
            inspected.deployment,
            submission,
            hostedImage ||
              artwork?.logoUrl ||
              (await uploadTestnetTokenImage(details.image, {
                isCurrent: () => current(key, provider, serial),
              })),
            inspected.deployment.profileId === "protected-v1"
              ? metadataQueued
              : metadataAttempted,
          );
        } else if (inspected.status === "reverted") {
          discard(submission.hash);
          setSubmission(undefined);
          refreshQuote = true;
          throw Error(
            "The transaction reverted. Check its receipt before trying again.",
          );
        } else setPhase("checking");
        return;
      }
      if (!matchingQuote || !matchingQuote.balanceSufficient) return;
      if (!matchingQuote.approvalRequired) {
        if (!artworkKey) throw Error("Verify your wallet to continue.");
        await createWithArtwork(matchingQuote, key, serial, artworkKey);
        return;
      }
      const result = await approveTestnetLaunch(
        matchingQuote,
        options(key, serial),
      );
      if (!current(key, provider, serial)) return;
      if (result.submission) setSubmission(result.submission);
      if (result.status === "confirmed" || result.status === "not-required") {
        if (result.submission) discard(result.submission.hash);
        setSubmission(undefined);
        setPhase("approved");
        refreshQuote = true;
        report(
          "Approval complete",
          tr("Your token approval is ready. Continue to create your token."),
          "success",
        );
      } else if (result.status === "reverted") {
        if (result.submission) discard(result.submission.hash);
        setSubmission(undefined);
        refreshQuote = true;
        throw Error(
          "The transaction reverted. Check its receipt before trying again.",
        );
      } else setPhase("checking");
    } catch (e) {
      if (current(key, provider, serial)) {
        if (
          e &&
          typeof e === "object" &&
          "code" in e &&
          e.code === "quote-changed"
        ) {
          setQuote(undefined);
          refreshQuote = true;
        }
        const message =
          e instanceof Error
            ? e.message
            : "The launch could not be completed. Please try again.";
        setError(message);
        setPhase("error");
        report("Launch interrupted", tr(message), "error");
      }
    } finally {
      busyRef.current = false;
      if (current(key, provider, serial) && refreshQuote)
        setRevision((v) => v + 1);
    }
  }
  const close = () => {
    if (pending || busyRef.current) return;
    onOpenChange(false);
  };
  const complete = phase === "success";
  const draftCompleted = complete || metadataQueued;
  const resultToken = appliedArtwork?.tokenAddress ?? deployment?.tokenAddress;
  const resultHash =
    appliedArtwork?.transactionHash ?? submission?.hash ?? artwork?.hash;
  const resetCompleted = () => {
    if (artworkKey && artworkPending) clearArtworkIntentHint(artworkKey);
    if (artworkPending && submission) discard(submission.hash);
    onReset();
  };
  const reviewing =
    !pending && !complete && !submission && !deployment && !artworkPending;
  const title = complete
    ? "Launch complete"
    : phase === "verifying"
      ? "Verify wallet"
      : phase === "switching"
        ? "Switch network"
        : pending
          ? "Launching your token"
          : deployment
            ? "Token created"
            : submission || artworkPending
              ? "Check transaction"
              : "Review token details";
  const explorer = resultHash ? network.blockExplorerUrls[0] : undefined;
  const nativeFee = matchingQuote?.transactionFeeNative;
  const platformAllocation = matchingQuote
    ? BigInt(matchingQuote.platformFeePercentageRaw)
    : BigInt(0);
  const buttonLabel = wrongNetwork
    ? "Switch network"
    : artworkPending
      ? auth?.authenticated
        ? "Check saved details"
        : "Verify wallet"
      : submission && !deployment
        ? "Check transaction"
        : !auth?.authenticated
          ? "Verify wallet"
          : submission
            ? deployment
              ? (protectedLaunch ? metadataQueued : metadataAttempted)
                ? "Check saved details"
                : "Retry saving details"
              : "Check transaction"
            : loading
              ? "Waiting for quote"
              : matchingQuote && !matchingQuote.balanceSufficient
                ? "Insufficient balance"
                : matchingQuote?.approvalRequired
                  ? "Approve token"
                  : !matchingQuote
                    ? "Retry quote"
                    : "Launch token";
  return (
    <>
      <Dialog
        disablePointerDismissal={pending}
        onOpenChange={(next, event) => {
          if (!next) {
            if (pending || busyRef.current) event.cancel();
            else close();
          }
        }}
        onOpenChangeComplete={(next) => {
          if (next || open || closeHandled.current) return;
          closeHandled.current = true;
          if (draftCompleted) resetCompleted();
          else if (!submission && !artworkPending) onEdit();
        }}
        open={open && active}
      >
        <TestnetLaunchDialogContent
          actions={
            <>
              {resultToken && resultHash ? (
                <>
                  <Link
                    className={buttonVariants({ size: "sm" })}
                    href={appendTokenRouteQuery(
                      `/token/${chain}:${resultToken}`,
                      { launch: resultHash },
                    )}
                    onNavigate={draftCompleted ? resetCompleted : undefined}
                  >
                    {tr("View token")}
                  </Link>
                  {!complete && (
                    <Button
                      disabled={auth?.verifying}
                      onClick={() => void action()}
                      size="sm"
                      variant="outline"
                    >
                      {tr(buttonLabel)}
                    </Button>
                  )}
                  {draftCompleted && (
                    <Button
                      onClick={resetCompleted}
                      size="sm"
                      variant="outline"
                    >
                      {tr("Launch another token")}
                    </Button>
                  )}
                </>
              ) : !wallet.address ? (
                <LaunchpadWalletControl />
              ) : (
                <Button
                  disabled={
                    auth?.verifying ||
                    (!wrongNetwork &&
                      auth?.authenticated &&
                      !deployment &&
                      !submission &&
                      !artworkPending &&
                      (loading ||
                        Boolean(
                          matchingQuote && !matchingQuote.balanceSufficient,
                        )))
                  }
                  onClick={() => {
                    if (
                      !matchingQuote &&
                      !submission &&
                      !artworkPending &&
                      auth?.authenticated &&
                      !wrongNetwork
                    ) {
                      setRevision((v) => v + 1);
                      return;
                    }
                    void action();
                  }}
                  size="sm"
                >
                  {tr(buttonLabel)}
                </Button>
              )}
              {reviewing && (
                <Button onClick={close} size="sm" variant="outline">
                  {tr("Edit details")}
                </Button>
              )}
            </>
          }
          complete={Boolean(resultToken)}
          description={tr(
            complete
              ? "Your token details have been saved."
              : metadataQueued
                ? "Your token details are saved and will appear when indexing finishes."
                : deployment
                  ? "Your token was created on-chain. Its catalogue details are pending."
                  : reviewing
                    ? "Confirm your token and launch costs."
                    : "Follow the launch progress below.",
          )}
          imageUrl={imageUrl}
          name={details.name}
          pendingLabel={progressMessage ? tr(progressMessage) : undefined}
          receipt={
            resultHash && explorer
              ? {
                  href: `${explorer}/tx/${resultHash}`,
                  hash: resultHash,
                }
              : undefined
          }
          returnFocusRef={returnFocusRef}
          reviewing={reviewing}
          symbol={details.symbol}
          title={tr(title)}
        >
          {reviewing ? (
            <dl className={styles.details}>
              <div>
                <dt>{tr("Blockchain")}</dt>
                <dd>{network.chainName}</dd>
              </div>
              <div>
                <dt>{tr("Launch type")}</dt>
                <dd>
                  {tr(
                    details.mode === "quick"
                      ? "Quick Launch"
                      : "Structured Launch",
                  )}
                </dd>
              </div>
              <div>
                <dt>
                  {tr(
                    details.mode === "quick"
                      ? "Initial buy"
                      : "Team allocation",
                  )}
                </dt>
                <dd>
                  {details.mode === "structured"
                    ? `${details.percentage}%`
                    : `${formatLaunchAmount(details.liquidityAmount || "0")} ${details.initialBuyUnit === "token" ? details.symbol : (matchingQuote?.paymentSymbol ?? "TKN")}`}
                </dd>
              </div>
              <div>
                <dt>{tr("Creation fee")}</dt>
                <dd>
                  <CreationFee
                    amount={matchingQuote?.creationFeeAmount}
                    loading={loading}
                    symbol={matchingQuote?.creationFeeSymbol}
                  />
                </dd>
              </div>
              {platformAllocation > BigInt(0) && (
                <div>
                  <dt>{tr("Platform allocation")}</dt>
                  <dd>
                    {formatLaunchAmount(
                      bridgeAmountFromUnits(platformAllocation, 18),
                    )}
                    %
                  </dd>
                </div>
              )}
              <div>
                <dt>{tr("Token purchase")}</dt>
                <dd>
                  {matchingQuote
                    ? `${formatLaunchAmount(matchingQuote.paymentRequiredAmount)} ${matchingQuote.paymentSymbol}`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>{tr("Transaction fee")}</dt>
                <dd>
                  {nativeFee !== undefined
                    ? `${formatLaunchAmount(nativeFee)} ${matchingQuote?.nativeSymbol}`
                    : matchingQuote?.approvalRequired
                      ? tr("Calculated after approval")
                      : "—"}
                </dd>
              </div>
              <div className={styles.total}>
                <dt>{tr("Estimated total")}</dt>
                <dd>
                  {matchingQuote
                    ? `${formatLaunchAmount(matchingQuote.paymentRequiredAmount)} ${matchingQuote.paymentSymbol}${nativeFee !== undefined ? ` + ${formatLaunchAmount(nativeFee)} ${matchingQuote.nativeSymbol}` : ""}`
                    : "—"}
                </dd>
              </div>
            </dl>
          ) : null}
          {reviewing &&
          matchingQuote &&
          BigInt(matchingQuote.initialPurchaseRaw) > BigInt(0) ? (
            <p className={styles.notice}>
              {tr(
                "An initial buy during creation has no minimum token output or deadline.",
              )}
            </p>
          ) : null}
          {matchingQuote?.problem && reviewing ? (
            <p className={styles.error} role="alert">
              {tr(matchingQuote.problem)}
            </p>
          ) : null}
          {error ? (
            <p className={styles.error} role="alert">
              {tr(error)}
            </p>
          ) : null}
        </TestnetLaunchDialogContent>
      </Dialog>
      {resultToken && resultHash && !pending ? (
        <LaunchCelebration resultKey={resultHash} />
      ) : null}
    </>
  );
}
