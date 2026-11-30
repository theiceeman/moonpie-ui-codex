import { TESTNET_CHAIN_IDS, TESTNET_MARKETS } from "./testnet/config.ts";

export type ExecutionMode = "demo" | "testnet" | "mainnet";
export const DEFAULT_EXECUTION_MODE: ExecutionMode = "testnet";
export const EXECUTION_STORAGE_PREFIX = "moonpie:launchpad:execution:v1";
export const EXECUTION_MODE_STORAGE_KEY = `${EXECUTION_STORAGE_PREFIX}:mode`;
export const TESTNET_CHAIN_ID = TESTNET_CHAIN_IDS.assetchain;
export const TESTNET_FACTORY = TESTNET_MARKETS.assetchain.factory.toLowerCase();

export type StorageLike = Pick<Storage, "getItem" | "setItem">;
export type StorageResult<T> = {
  status:
    | "ok"
    | "empty"
    | "invalid"
    | "unavailable"
    | "error"
    | "conflict"
    | "full";
  value?: T;
};
export type ExecutionContext = Readonly<{
  mode: ExecutionMode;
  chainId: number;
  deployment: string;
  providerId: string;
  account: string;
  sourceId: string;
}>;
export type ExecutionContextInput = Omit<ExecutionContext, "sourceId"> & {
  sourceId?: string;
};

function record(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function address(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^0x[\da-f]{40}$/i.test(value) &&
    !/^0x0{40}$/i.test(value)
  );
}
function identity(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-z\d][a-z\d_.:-]{0,127}$/i.test(value) &&
    !["__proto__", "constructor", "prototype"].includes(value)
  );
}
function timestamp(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 4_102_444_800_000
  );
}
function quantity(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(?:0|[1-9]\d{0,77})$/.test(value) &&
    BigInt(value) <= (BigInt(1) << BigInt(256)) - BigInt(1)
  );
}
function hash(value: unknown): value is string {
  return typeof value === "string" && /^0x[\da-f]{64}$/i.test(value);
}
function hexQuantity(value: unknown): value is string {
  return (
    typeof value === "string" && /^0x(?:0|[1-9a-f][\da-f]{0,63})$/i.test(value)
  );
}

/** A saved choice overrides the Launchpad's initial Testnet view. */
export function parseExecutionMode(value: unknown): ExecutionMode {
  return value === "demo" || value === "mainnet"
    ? value
    : DEFAULT_EXECUTION_MODE;
}
export function getStoredExecutionMode(storage?: StorageLike): ExecutionMode {
  try {
    return parseExecutionMode(storage?.getItem(EXECUTION_MODE_STORAGE_KEY));
  } catch {
    return DEFAULT_EXECUTION_MODE;
  }
}
export function saveExecutionMode(
  storage: StorageLike | undefined,
  mode: ExecutionMode,
): StorageResult<ExecutionMode> {
  if (!storage) return { status: "unavailable", value: mode };
  if (!["demo", "testnet", "mainnet"].includes(mode))
    return { status: "invalid" };
  try {
    storage.setItem(EXECUTION_MODE_STORAGE_KEY, mode);
    return { status: "ok", value: mode };
  } catch {
    return { status: "error", value: mode };
  }
}

/** Mainnet has no executable or persisted financial context in this batch. */
export function parseExecutionContext(
  value: unknown,
): ExecutionContext | undefined {
  if (!record(value) || (value.mode !== "demo" && value.mode !== "testnet"))
    return undefined;
  const sourceId = value.sourceId ?? "assetchain-testnet-v3";
  if (
    !Number.isSafeInteger(value.chainId) ||
    (value.chainId as number) <= 0 ||
    (value.chainId as number) > 2_147_483_647 ||
    !address(value.deployment) ||
    !address(value.account) ||
    !identity(value.providerId) ||
    !identity(sourceId) ||
    (value.mode === "testnet" &&
      (TESTNET_MARKETS.assetchain.configurationError ||
        value.chainId !== TESTNET_CHAIN_ID ||
        value.deployment.toLowerCase() !== TESTNET_FACTORY))
  )
    return undefined;
  return Object.freeze({
    mode: value.mode,
    chainId: value.chainId as number,
    deployment: value.deployment.toLowerCase(),
    providerId: value.providerId,
    account: value.account.toLowerCase(),
    sourceId,
  });
}
export function executionFingerprint(value: unknown): string | undefined {
  const context = parseExecutionContext(value);
  if (!context) return undefined;
  return [
    context.mode,
    String(context.chainId),
    context.deployment,
    context.sourceId,
    context.providerId,
    context.account,
  ]
    .map(encodeURIComponent)
    .join(":");
}
export function canExecuteContext(value: unknown): boolean {
  return parseExecutionContext(value)?.mode === "testnet";
}

const DRAFT_FIELDS = [
  "name",
  "symbol",
  "description",
  "website",
  "telegram",
  "twitter",
  "discord",
  "amount",
  "initialPurchase",
  "tokenAddress",
  "exchangeAddress",
] as const;
export type DraftField = (typeof DRAFT_FIELDS)[number];
export type ExecutionDraft = Readonly<{
  version: 1;
  context: ExecutionContext;
  savedAt: number;
  fields: Partial<Record<DraftField, string>>;
}>;
export function parseExecutionDraft(
  value: unknown,
): ExecutionDraft | undefined {
  if (
    !record(value) ||
    value.version !== 1 ||
    !timestamp(value.savedAt) ||
    !record(value.fields)
  )
    return undefined;
  const context = parseExecutionContext(value.context);
  if (!context) return undefined;
  const fields: Partial<Record<DraftField, string>> = {};
  for (const key of DRAFT_FIELDS) {
    const field = value.fields[key];
    if (field === undefined) continue;
    const limit =
      key === "description"
        ? 10_000
        : key === "amount" || key === "initialPurchase"
          ? 256
          : 2048;
    if (typeof field !== "string" || field.length > limit) return undefined;
    fields[key] = field;
  }
  return { version: 1, context, savedAt: value.savedAt, fields };
}

function key(
  context: unknown,
  suffix: "draft" | "operations",
): string | undefined {
  const fingerprint = executionFingerprint(context);
  return fingerprint && `${EXECUTION_STORAGE_PREFIX}:${fingerprint}:${suffix}`;
}
function readJson(
  storage: StorageLike | undefined,
  storageKey: string,
  max: number,
): StorageResult<unknown> {
  if (!storage) return { status: "unavailable" };
  try {
    const raw = storage.getItem(storageKey);
    if (raw === null) return { status: "empty" };
    if (raw.length > max) return { status: "invalid" };
    try {
      return { status: "ok", value: JSON.parse(raw) };
    } catch {
      return { status: "invalid" };
    }
  } catch {
    return { status: "error" };
  }
}
function writeJson<T>(
  storage: StorageLike | undefined,
  storageKey: string,
  value: T,
): StorageResult<T> {
  if (!storage) return { status: "unavailable", value };
  try {
    storage.setItem(storageKey, JSON.stringify(value));
    return { status: "ok", value };
  } catch {
    return { status: "error", value };
  }
}
export function readExecutionDraft(
  storage: StorageLike | undefined,
  context: unknown,
): StorageResult<ExecutionDraft> {
  const storageKey = key(context, "draft");
  if (!storageKey) return { status: "invalid" };
  const result = readJson(storage, storageKey, 32_768);
  if (result.status !== "ok") return { status: result.status };
  const draft = parseExecutionDraft(result.value);
  if (
    !draft ||
    executionFingerprint(draft.context) !== executionFingerprint(context)
  )
    return { status: "invalid" };
  return { status: "ok", value: draft };
}
export function saveExecutionDraft(
  storage: StorageLike | undefined,
  value: unknown,
): StorageResult<ExecutionDraft> {
  const draft = parseExecutionDraft(value);
  if (!draft) return { status: "invalid" };
  return writeJson(storage, key(draft.context, "draft") as string, draft);
}

export type OperationIntent = Readonly<{
  kind: "create" | "approve" | "buy" | "sell";
  to: string;
  amount: string;
  token?: string;
  minimumOutput?: string;
  deadline?: number;
}>;
export type OperationStatus = "pending" | "confirmed" | "reverted" | "unknown";
export type SubmittedOperation = Readonly<{
  version: 1;
  context: ExecutionContext;
  hash: string;
  intent: OperationIntent;
  submittedAt: number;
  status: OperationStatus;
  receipt?: Readonly<{ blockNumber: string; blockHash: string }>;
}>;
function parseIntent(value: unknown): OperationIntent | undefined {
  if (
    !record(value) ||
    !["create", "approve", "buy", "sell"].includes(value.kind as string) ||
    !address(value.to) ||
    !quantity(value.amount)
  )
    return undefined;
  if (value.token !== undefined && !address(value.token)) return undefined;
  if (value.minimumOutput !== undefined && !quantity(value.minimumOutput))
    return undefined;
  if (value.deadline !== undefined && !timestamp(value.deadline))
    return undefined;
  return Object.freeze({
    kind: value.kind as OperationIntent["kind"],
    to: value.to.toLowerCase(),
    amount: value.amount,
    ...(value.token === undefined
      ? {}
      : { token: (value.token as string).toLowerCase() }),
    ...(value.minimumOutput === undefined
      ? {}
      : { minimumOutput: value.minimumOutput as string }),
    ...(value.deadline === undefined
      ? {}
      : { deadline: value.deadline as number }),
  });
}
export function parseSubmittedOperation(
  value: unknown,
): SubmittedOperation | undefined {
  if (
    !record(value) ||
    value.version !== 1 ||
    !hash(value.hash) ||
    !timestamp(value.submittedAt) ||
    !["pending", "confirmed", "reverted", "unknown"].includes(
      value.status as string,
    )
  )
    return undefined;
  const context = parseExecutionContext(value.context),
    intent = parseIntent(value.intent);
  if (context?.mode !== "testnet" || !intent) return undefined;
  let receipt: SubmittedOperation["receipt"];
  if (value.receipt !== undefined) {
    if (
      !record(value.receipt) ||
      !hexQuantity(value.receipt.blockNumber) ||
      !hash(value.receipt.blockHash)
    )
      return undefined;
    receipt = Object.freeze({
      blockNumber: value.receipt.blockNumber.toLowerCase(),
      blockHash: value.receipt.blockHash.toLowerCase(),
    });
  }
  if (
    (value.status === "confirmed" || value.status === "reverted") !==
    Boolean(receipt)
  )
    return undefined;
  return Object.freeze({
    version: 1,
    context,
    intent,
    hash: value.hash.toLowerCase(),
    submittedAt: value.submittedAt,
    status: value.status as OperationStatus,
    ...(receipt ? { receipt } : {}),
  });
}
export function createSubmittedOperation(
  context: unknown,
  transactionHash: unknown,
  intent: unknown,
  submittedAt = Date.now(),
): SubmittedOperation | undefined {
  return parseSubmittedOperation({
    version: 1,
    context,
    hash: transactionHash,
    intent,
    submittedAt,
    status: "pending",
  });
}
const MAX_OPERATIONS = 200;
export function readSubmittedOperations(
  storage: StorageLike | undefined,
  context: unknown,
): StorageResult<readonly SubmittedOperation[]> {
  const storageKey = key(context, "operations");
  if (!storageKey || !canExecuteContext(context)) return { status: "invalid" };
  const result = readJson(storage, storageKey, 250_000);
  if (result.status !== "ok") return { status: result.status };
  if (!Array.isArray(result.value) || result.value.length > MAX_OPERATIONS)
    return { status: "invalid" };
  const values: SubmittedOperation[] = [],
    hashes = new Set<string>();
  for (const raw of result.value) {
    const operation = parseSubmittedOperation(raw);
    if (
      !operation ||
      executionFingerprint(operation.context) !==
        executionFingerprint(context) ||
      hashes.has(operation.hash)
    )
      return { status: "invalid" };
    hashes.add(operation.hash);
    values.push(operation);
  }
  return { status: "ok", value: values };
}
function operationsForWrite(
  storage: StorageLike | undefined,
  context: unknown,
): StorageResult<readonly SubmittedOperation[]> {
  const result = readSubmittedOperations(storage, context);
  return result.status === "empty" ? { status: "ok", value: [] } : result;
}
/** Save using the context captured before signing, regardless of current UI mode. */
export function recordSubmittedOperation(
  storage: StorageLike | undefined,
  value: unknown,
): StorageResult<SubmittedOperation> {
  const operation = parseSubmittedOperation(value);
  if (!operation || operation.status !== "pending")
    return { status: "invalid" };
  const result = operationsForWrite(storage, operation.context);
  if (result.status !== "ok")
    return { status: result.status, value: operation };
  const values = result.value ?? [],
    existing = values.find((item) => item.hash === operation.hash);
  if (existing) {
    const same =
      JSON.stringify(existing.intent) === JSON.stringify(operation.intent) &&
      existing.submittedAt === operation.submittedAt;
    return { status: same ? "ok" : "conflict", value: existing };
  }
  if (values.length >= MAX_OPERATIONS)
    return { status: "full", value: operation };
  const write = writeJson(
    storage,
    key(operation.context, "operations") as string,
    [...values, operation],
  );
  return { status: write.status, value: operation };
}

/** An unavailable RPC observation never turns an unresolved operation into failure. */
export function markOperationUnknown(
  storage: StorageLike | undefined,
  context: unknown,
  transactionHash: string,
): StorageResult<SubmittedOperation> {
  return updateOperation(storage, context, transactionHash, (operation) =>
    operation.receipt ? operation : { ...operation, status: "unknown" },
  );
}
function updateOperation(
  storage: StorageLike | undefined,
  context: unknown,
  transactionHash: string,
  change: (operation: SubmittedOperation) => SubmittedOperation | undefined,
): StorageResult<SubmittedOperation> {
  const result = operationsForWrite(storage, context);
  if (result.status !== "ok") return { status: result.status };
  const values = result.value ?? [],
    index = values.findIndex(
      (item) => item.hash === transactionHash.toLowerCase(),
    );
  if (index < 0) return { status: "empty" };
  const changed = change(values[index]);
  if (!changed) return { status: "invalid", value: values[index] };
  const operation = parseSubmittedOperation(changed);
  if (!operation) return { status: "invalid", value: values[index] };
  const write = writeJson(
    storage,
    key(context, "operations") as string,
    values.map((item, at) => (at === index ? operation : item)),
  );
  return { status: write.status, value: operation };
}
/** Call only after the reader validates its RPC chain and required confirmations. */
export function recordReceiptObservation(
  storage: StorageLike | undefined,
  context: unknown,
  transactionHash: string,
  receipt: unknown,
): StorageResult<SubmittedOperation> {
  return updateOperation(storage, context, transactionHash, (operation) => {
    if (receipt === null)
      return operation.receipt
        ? operation
        : { ...operation, status: "pending" };
    if (
      !record(receipt) ||
      !hash(receipt.transactionHash) ||
      receipt.transactionHash.toLowerCase() !== operation.hash ||
      !address(receipt.from) ||
      receipt.from.toLowerCase() !== operation.context.account ||
      !address(receipt.to) ||
      receipt.to.toLowerCase() !== operation.intent.to ||
      !hexQuantity(receipt.blockNumber) ||
      !hash(receipt.blockHash) ||
      (receipt.status !== "0x0" && receipt.status !== "0x1")
    )
      return undefined;
    return {
      ...operation,
      status: receipt.status === "0x1" ? "confirmed" : "reverted",
      receipt: {
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
      },
    };
  });
}

/** Invalidates unsubmitted async work; submitted hashes keep their original context. */
export function createExecutionEpoch() {
  let revision = 0;
  return {
    invalidate: () => {
      revision += 1;
    },
    capture: (context: unknown) => ({
      revision,
      fingerprint: executionFingerprint(context),
    }),
    isCurrent: (
      token: { revision: number; fingerprint?: string },
      context: unknown,
    ) =>
      token.revision === revision &&
      token.fingerprint !== undefined &&
      token.fingerprint === executionFingerprint(context),
  };
}
