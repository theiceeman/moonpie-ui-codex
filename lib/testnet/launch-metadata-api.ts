import { fetchTestnetBackend } from "./backend-fetch.ts";
import {
  type ActiveTestnetFactoryProfile,
  requireTestnetApiOrigin,
  requireTestnetFactoryProfile,
  requireTestnetIndexerOrigin,
  TestnetFactoryProfileMismatchError,
} from "./config.ts";
import {
  inspectTestnetLaunchSubmission,
  type TestnetLaunchDeployment,
  type TestnetLaunchSubmission,
} from "./launchpad-create.ts";
import {
  type MarketRecord,
  parseBackendToken,
  parseIndexedMarketRecord,
} from "./market-api.ts";
import { isAddress, isTestnetLaunchHash } from "./market-deployment.ts";
import {
  parseRewardBearer,
  parseRewardIdentity,
  RewardApiError,
} from "./reward-account-api.ts";

const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
export class LaunchMetadataError extends Error {
  readonly status: 400 | 401 | 403 | 409 | 503;
  constructor(status: LaunchMetadataError["status"] = 503) {
    super(
      status === 400
        ? "Invalid launch details."
        : "The token details could not be saved. Your deployment remains available to recover.",
    );
    this.name = "LaunchMetadataError";
    this.status = status;
  }
}
const fail = (status: LaunchMetadataError["status"] = 503): never => {
  throw new LaunchMetadataError(status);
};
type SavedLaunch = Readonly<{
  status: "saved";
  backendId: string;
  tokenAddress: string;
  exchangeAddress: string;
  chain: "assetchain" | "bnb";
  record: MarketRecord;
}>;
export type LaunchMetadataResult =
  | SavedLaunch
  | Readonly<{
      status: "checking" | "not-saved";
      message?: string;
      queued?: true;
    }>;
/** Coalesce identical writes within this process. The protected backend also locks the canonical row. */
const writes = new Map<string, Promise<LaunchMetadataResult>>();

async function coalesceWrite(
  key: string,
  work: () => Promise<LaunchMetadataResult>,
) {
  const existing = writes.get(key);
  if (existing) return existing;
  const pending = work();
  writes.set(key, pending);
  try {
    return await pending;
  } finally {
    if (writes.get(key) === pending) writes.delete(key);
  }
}
function normalizedRecord(value: unknown) {
  const row = object(value),
    creator = object(row.creator);
  return {
    ...row,
    chain: row.chain,
    unique_id: row.unique_id ?? row.uniqueId,
    contract_address: row.contract_address ?? row.contractAddress,
    contract_version: row.contract_version ?? row.contractVersion,
    payment_token: row.payment_token ?? row.paymentToken,
    creator_id: row.creator_id ?? row.creatorId,
    created_at: row.created_at ?? row.createdAt,
    logo_url: row.logo_url ?? row.logoUrl,
    social_links: row.social_links ?? row.socialLinks,
    wallet_address: row.wallet_address ?? row.walletAddress,
    creator: {
      ...creator,
      wallet_address: creator.wallet_address ?? creator.walletAddress,
    },
  };
}
function metadataFields(value: Record<string, unknown>) {
  if (
    typeof value.logoUrl !== "string" ||
    value.logoUrl.length > 255 ||
    (value.checkOnly !== undefined && typeof value.checkOnly !== "boolean")
  )
    return fail(400);
  let logo: URL;
  try {
    logo = new URL(value.logoUrl);
  } catch {
    return fail(400);
  }
  if (
    logo.protocol !== "https:" ||
    logo.username ||
    logo.password ||
    logo.href.length > 255
  )
    return fail(400);
  if (
    value.description !== undefined &&
    (typeof value.description !== "string" || value.description.length > 10_000)
  )
    return fail(400);
  if (
    value.socialLinks !== undefined &&
    (!value.socialLinks ||
      typeof value.socialLinks !== "object" ||
      Array.isArray(value.socialLinks))
  )
    return fail(400);
  const socials = object(value.socialLinks),
    socialLinks: Record<string, string> = {};
  for (const key of ["website", "twitter", "telegram", "discord"]) {
    const text = socials[key];
    if (text !== undefined && (typeof text !== "string" || text.length > 1000))
      return fail(400);
    if (typeof text === "string" && text.trim()) {
      let url: URL;
      try {
        url = new URL(text.trim());
      } catch {
        return fail(400);
      }
      if (
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        !url.hostname.includes(".")
      )
        return fail(400);
      socialLinks[key] = text.trim();
    }
  }
  return {
    logoUrl: logo.href,
    socialLinks,
    description: typeof value.description === "string" ? value.description : "",
  };
}

async function saveProtectedMetadata({
  origin,
  config,
  submission,
  deployed,
  fields,
  bearer,
  budget,
  fetcher,
}: {
  origin: string;
  config: ActiveTestnetFactoryProfile;
  submission: TestnetLaunchSubmission;
  deployed?: TestnetLaunchDeployment;
  fields: ReturnType<typeof metadataFields>;
  bearer: string;
  budget: (ms: number) => AbortSignal;
  fetcher: typeof fetch;
}): Promise<LaunchMetadataResult> {
  const { chain, account, name, symbol } = submission.context;
  const transactionHash = submission.hash.toLowerCase();
  const query = new URLSearchParams({ chain: config.apiChain });
  const description = fields.description.trim();
  const checking = { status: "checking" } as const,
    queued = { status: "checking", queued: true } as const;
  const options = {
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  } as const;

  const readIndexed = async (
    tokenAddress: string,
    exchangeAddress: string,
    backendId: string,
  ): Promise<LaunchMetadataResult> => {
    let row: Record<string, unknown>;
    try {
      const response = await fetchTestnetBackend(
        fetcher,
        `${requireTestnetIndexerOrigin()}/api/launchpad/markets/${tokenAddress}?${query}`,
        { ...options, signal: budget(8_000) },
      );
      if (!response.ok) return queued;
      row = object(object(await response.json()).result);
    } catch {
      return queued;
    }
    let record: MarketRecord;
    try {
      record = parseIndexedMarketRecord(row, chain);
    } catch {
      return queued;
    }
    if (
      record.backendId !== backendId ||
      row.generation !== "protected" ||
      record.factory !== config.factory.toLowerCase() ||
      record.launchHash !== transactionHash ||
      record.tokenAddress !== tokenAddress ||
      record.exchangeAddress !== exchangeAddress ||
      record.paymentToken !== config.payment.toLowerCase() ||
      record.name !== name ||
      record.symbol !== symbol ||
      (deployed &&
        (String(row.launchBlockNumber) !== deployed.blockNumber ||
          record.decimals !== deployed.decimals ||
          row.totalSupply !== deployed.totalSupply))
    )
      return fail(400);
    if (record.owner !== account.toLowerCase()) return fail(403);
    const storedSocials = object(row.socialLinks);
    if (
      record.image !== fields.logoUrl ||
      (row.description ?? "") !== description ||
      Object.keys(storedSocials).length !==
        Object.keys(fields.socialLinks).length ||
      !Object.entries(fields.socialLinks).every(
        ([key, link]) => storedSocials[key] === link,
      )
    )
      return queued;
    return {
      status: "saved",
      backendId,
      tokenAddress,
      exchangeAddress,
      chain,
      record,
    };
  };

  const work = async (): Promise<LaunchMetadataResult> => {
    let response: Response;
    let result: Record<string, unknown>;
    try {
      response = await fetchTestnetBackend(
        fetcher,
        `${origin}/api/launchpad/metadata/${transactionHash}?${query}`,
        {
          ...options,
          headers: deployed
            ? { Authorization: bearer, "Content-Type": "application/json" }
            : { Authorization: bearer },
          ...(deployed && {
            method: "PUT",
            body: JSON.stringify({
              tokenAddress: deployed.tokenAddress,
              exchangeAddress: deployed.exchangeAddress,
              factory: config.factory,
              paymentToken: deployed.paymentToken,
              blockNumber: deployed.blockNumber,
              logoUrl: fields.logoUrl,
              socialLinks: fields.socialLinks,
              description,
            }),
          }),
          signal: budget(20_000),
        },
      );
    } catch {
      return checking;
    }
    const { status } = response;
    if (status === 400 || status === 401 || status === 403 || status === 409)
      return fail(status);
    if (!response.ok && (status !== 404 || deployed)) return checking;
    try {
      result = object(await response.json());
    } catch {
      return checking;
    }
    if (status === 404)
      return result.error === true &&
        result.code === 404 &&
        result.data === "Launch metadata submission was not found."
        ? { status: "not-saved" }
        : checking;
    if (status === 202 && result.status === "pending") return queued;
    if (
      status !== 200 ||
      result.status !== "applied" ||
      !isAddress(result.tokenAddress) ||
      !isAddress(result.exchangeAddress) ||
      typeof result.backendId !== "string" ||
      !/^[a-zA-Z0-9-]{1,100}$/.test(result.backendId)
    )
      return checking;
    const tokenAddress = result.tokenAddress.toLowerCase();
    const exchangeAddress = result.exchangeAddress.toLowerCase();
    if (
      tokenAddress === exchangeAddress ||
      (deployed &&
        (tokenAddress !== deployed.tokenAddress.toLowerCase() ||
          exchangeAddress !== deployed.exchangeAddress.toLowerCase()))
    )
      return fail(400);
    return readIndexed(tokenAddress, exchangeAddress, result.backendId);
  };

  if (!deployed) return work();
  const key = JSON.stringify([
    origin,
    config.chainId,
    transactionHash,
    deployed.exchangeAddress.toLowerCase(),
    deployed.creator.toLowerCase(),
    fields.logoUrl,
    description,
    fields.socialLinks,
  ]);
  return coalesceWrite(key, work);
}

/** Financial identity comes from the canonical receipt, never metadata fields. */
export async function saveTestnetLaunchMetadata(
  value: unknown,
  authorization: string | null,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
  inspect: typeof inspectTestnetLaunchSubmission = inspectTestnetLaunchSubmission,
): Promise<LaunchMetadataResult> {
  const input = object(value),
    submission = input.submission as TestnetLaunchSubmission;
  if (
    !submission ||
    submission.mode !== "testnet" ||
    submission.route !== "launch" ||
    submission.action !== "create" ||
    !isTestnetLaunchHash(submission.hash) ||
    !submission.context ||
    !isAddress(submission.context.account) ||
    !["assetchain", "bnb"].includes(submission.context.chain)
  )
    return fail(400);
  const fields = metadataFields(input),
    origin = requireTestnetApiOrigin();
  let config: ActiveTestnetFactoryProfile | undefined;
  try {
    config = requireTestnetFactoryProfile(
      submission.context.chain,
      typeof submission.factory === "string" ? submission.factory : "",
    );
  } catch (error) {
    if (!(error instanceof TestnetFactoryProfileMismatchError)) throw error;
  }
  let bearer: string;
  try {
    bearer = parseRewardBearer(authorization);
  } catch {
    return fail(401);
  }
  const budget = (ms: number) =>
      AbortSignal.any([signal, AbortSignal.timeout(ms)]),
    initialBudget = budget(35_000);
  if (config?.profileId === "protected-v1" && input.checkOnly === true)
    return saveProtectedMetadata({
      origin,
      config,
      submission,
      fields,
      bearer,
      budget,
      fetcher,
    });
  const get = async (
    path: string,
    requestSignal: AbortSignal,
    authenticated = false,
  ) => {
    const response = await fetchTestnetBackend(
      fetcher,
      `${origin}/api/${path}`,
      {
        headers: authenticated ? { Authorization: bearer } : {},
        signal: requestSignal,
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
      },
    );
    if (!response.ok)
      return fail(
        response.status === 401 || response.status === 403 ? 401 : 503,
      );
    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      return fail();
    }
    const envelope = object(parsed);
    if (envelope.error !== false)
      return fail(
        Number(envelope.code) === 401 || Number(envelope.code) === 403
          ? 401
          : 503,
      );
    return envelope;
  };
  let identity: ReturnType<typeof parseRewardIdentity>;
  try {
    identity = parseRewardIdentity(
      await get("user/me", initialBudget, true),
      submission.context.account,
    );
  } catch (error) {
    if (error instanceof RewardApiError && error.status === 401)
      return fail(401);
    throw error;
  }
  if (!config) return fail(400);
  const inspected = await inspect(submission, {
    fetcher,
    signal: initialBudget,
  });
  const isProtected = config.profileId === "protected-v1";
  if (
    isProtected &&
    (inspected.status === "pending" || inspected.reason === "rpc-unavailable")
  )
    return { status: "checking" };
  if (inspected.status !== "confirmed" || !inspected.deployment)
    return fail(400);
  const deployed = inspected.deployment;
  if (
    deployed.profileId !== config.profileId ||
    deployed.chainId !== config.chainId ||
    deployed.transactionHash !== submission.hash ||
    deployed.creator.toLowerCase() !== submission.context.account.toLowerCase()
  )
    return fail(400);
  if (isProtected)
    return saveProtectedMetadata({
      origin,
      config,
      submission,
      deployed,
      fields,
      bearer,
      budget,
      fetcher,
    });

  const key = `${origin}:${deployed.chainId}:${deployed.exchangeAddress.toLowerCase()}:${deployed.creator.toLowerCase()}`;
  const savedRow = (
    row: unknown,
    deployed: TestnetLaunchDeployment,
  ): Omit<SavedLaunch, "status"> | undefined => {
    const normalized = normalizedRecord(row);
    if (
      typeof normalized.contract_address !== "string" ||
      normalized.contract_address.toLowerCase() !==
        deployed.exchangeAddress.toLowerCase()
    )
      return;
    let parsed: ReturnType<typeof parseBackendToken>;
    try {
      parsed = parseBackendToken(normalized, submission.context.chain);
    } catch {
      return fail();
    }
    if (
      parsed.owner.toLowerCase() !== deployed.creator.toLowerCase() ||
      parsed.name !== deployed.name ||
      parsed.symbol !== deployed.symbol ||
      (normalized.payment_token !== undefined &&
        normalized.payment_token !== null &&
        String(normalized.payment_token).toLowerCase() !==
          deployed.paymentToken.toLowerCase())
    )
      return fail();
    return {
      backendId: parsed.backendId,
      tokenAddress: deployed.tokenAddress,
      exchangeAddress: deployed.exchangeAddress,
      chain: submission.context.chain,
      record: {
        ...parsed,
        tokenAddress: deployed.tokenAddress,
        exchangeAddress: deployed.exchangeAddress,
        paymentToken: deployed.paymentToken,
        decimals: deployed.decimals,
        blockNumber: deployed.blockNumber,
      },
    };
  };
  const find = async (requestSignal: AbortSignal) => {
    let pages = 1,
      expectedTotal: number | undefined,
      perPage: number | undefined;
    const seen = new Set<string>();
    for (let page = 1; page <= pages; page++) {
      const query = new URLSearchParams({
        chain: config.apiChain,
        page: String(page),
        perPage: "100",
      });
      if (config.contractVersion !== undefined)
        query.set("contractVersion", config.contractVersion);
      const envelope = await get(`tokens?${query}`, requestSignal);
      const result = object(envelope.result),
        meta = object(result.meta),
        rows = result.data;
      const total = meta.total,
        currentPage = meta.current_page ?? meta.currentPage,
        last = meta.last_page ?? meta.lastPage,
        size = meta.per_page ?? meta.perPage;
      if (
        !Array.isArray(rows) ||
        !Number.isSafeInteger(total) ||
        Number(total) < 0 ||
        !Number.isSafeInteger(last) ||
        Number(last) < 1 ||
        Number(last) > 20 ||
        currentPage !== page ||
        !Number.isSafeInteger(size) ||
        Number(size) < 1 ||
        Number(size) > 100 ||
        rows.length > Number(size) ||
        Number(last) !== Math.max(1, Math.ceil(Number(total) / Number(size))) ||
        (expectedTotal !== undefined && total !== expectedTotal) ||
        (perPage !== undefined && size !== perPage)
      )
        return fail();
      expectedTotal = Number(total);
      perPage = Number(size);
      pages = Number(last);
      for (const row of rows) {
        const matched = savedRow(row, deployed);
        if (matched) return matched;
        const item = normalizedRecord(row),
          id = item.unique_id;
        if (
          typeof id !== "string" ||
          !id ||
          seen.has(id) ||
          item.chain !== config.apiChain
        )
          return fail();
        seen.add(id);
      }
    }
    if (seen.size !== expectedTotal) return fail();
  };
  const work = async (): Promise<LaunchMetadataResult> => {
    const existing = await find(initialBudget);
    if (existing) return { status: "saved", ...existing };
    if (input.checkOnly === true) return { status: "not-saved" };
    const payload = {
      name: deployed.name,
      symbol: deployed.symbol,
      totalSupply: deployed.totalSupply,
      logoUrl: fields.logoUrl,
      contractAddress: deployed.exchangeAddress,
      chain: config.apiChain,
      paymentToken: deployed.paymentToken,
      socialLinks: fields.socialLinks,
      description: fields.description,
    };
    let failure: LaunchMetadataError | undefined;
    let postedId: string | undefined;
    try {
      const response = await fetchTestnetBackend(
        fetcher,
        `${origin}/api/tokens`,
        {
          method: "POST",
          headers: {
            Authorization: bearer,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: budget(20_000),
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
        },
      );
      let envelope: Record<string, unknown> = {};
      try {
        envelope = object(await response.json());
      } catch {}
      if (response.ok && envelope.error === false) {
        const row = normalizedRecord(envelope.result);
        if (
          typeof row.unique_id === "string" &&
          /^[a-zA-Z0-9-]{1,100}$/.test(row.unique_id)
        )
          postedId = row.unique_id;
        // A persisted create response can omit the preloaded creator relation.
        // Match its foreign key to the authenticated wallet before projecting it.
        if (postedId && row.creator_id === identity.userId) {
          try {
            const saved = savedRow(
              {
                ...row,
                wallet_address: row.wallet_address ?? identity.account,
              },
              deployed,
            );
            if (saved) return { status: "saved", ...saved };
          } catch {
            // A partial or conflicting write reply needs an authoritative read.
          }
        }
      } else
        failure = new LaunchMetadataError(
          response.status === 401 ||
            response.status === 403 ||
            Number(envelope.code) === 401
            ? 401
            : response.status >= 400 && response.status < 500
              ? 400
              : 503,
        );
    } catch {
      failure = new LaunchMetadataError();
    }
    const reconciliationBudget = budget(20_000);
    if (postedId) {
      try {
        const reply = await get(
          `tokens/${encodeURIComponent(postedId)}`,
          budget(5_000),
        );
        const rows = Array.isArray(reply.result)
          ? reply.result
          : [reply.result];
        if (rows.length === 1) {
          const saved = savedRow(rows[0], deployed);
          if (saved?.backendId === postedId)
            return { status: "saved", ...saved };
        }
      } catch {
        // Keep bounded catalogue recovery for missing, partial or conflicting rows.
      }
    }
    // The controller may insert before timing out. A new GET budget can still reconcile it.
    try {
      const saved = await find(reconciliationBudget);
      if (saved) return { status: "saved", ...saved };
    } catch {
      return {
        status: "checking",
        message:
          "The deployment is confirmed. Check whether its details have been saved before retrying.",
      };
    }
    if (failure?.status === 400 || failure?.status === 401) throw failure;
    return {
      status: "checking",
      message:
        "The deployment is confirmed. Check whether its details have been saved before retrying.",
    };
  };
  return input.checkOnly === true ? work() : coalesceWrite(key, work);
}
