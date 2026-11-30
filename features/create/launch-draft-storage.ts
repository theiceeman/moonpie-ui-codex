import {
  type InitialBuyUnit,
  type LaunchFormInput,
  MAX_TOKEN_IMAGE_BYTES,
  TOKEN_IMAGE_TYPES,
  tokenImageSchema,
} from "../../lib/validations/token-schema.ts";

export type LaunchDraftMode = "quick" | "structured";
export type LaunchUnitDrafts = Partial<Record<InitialBuyUnit, string>>;
type ImageMetadata = {
  name: string;
  type: string;
  size: number;
  lastModified: number;
  revision?: string;
};
type DraftFields = {
  name: string;
  symbol: string;
  description: string;
  socialLinks: {
    telegram: string;
    twitter: string;
    website: string;
    discord: string;
  };
  liquidityAmount?: string;
  initialBuyUnit?: InitialBuyUnit;
  percentage?: "" | "10" | "20" | "30" | "40" | "50";
};
export type StoredLaunchDraft = {
  version: 1;
  mode: LaunchDraftMode;
  fields: DraftFields;
  unitDrafts: LaunchUnitDrafts;
  image?: ImageMetadata;
};
export type RestoredLaunchDraft = {
  values: LaunchFormInput;
  unitDrafts: LaunchUnitDrafts;
};
type CapturedLaunchDraft = { draft: StoredLaunchDraft; image?: File };

const databaseName = "MoonPie-launch-drafts";
// Presence with an undefined value is an intentional cleared draft. Keep this
// tombstone while its IndexedDB deletion waits behind earlier writes.
const memory = new Map<string, RestoredLaunchDraft | undefined>();
const queues = new Map<string, Promise<unknown>>();
const revisions = new Map<string, number>();
const imageRevisions = new WeakMap<File, string>();
let database: Promise<IDBDatabase> | undefined;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function text(value: unknown, max: number): string | undefined {
  return value === undefined
    ? ""
    : typeof value === "string" && value.length <= max
      ? value
      : undefined;
}

/** Bounds editable drafts without requiring a complete or submittable form. */
export function parseStoredLaunchDraft(
  value: unknown,
): StoredLaunchDraft | undefined {
  if (
    !record(value) ||
    value.version !== 1 ||
    (value.mode !== "quick" && value.mode !== "structured") ||
    !record(value.fields)
  )
    return undefined;
  const fields = value.fields;
  const name = text(fields.name, 30);
  const symbol = text(fields.symbol, 10);
  const description = text(fields.description, 10_000);
  const social = fields.socialLinks ?? {};
  if (!record(social)) return undefined;
  const telegram = text(social.telegram, 2048);
  const twitter = text(social.twitter, 2048);
  const website = text(social.website, 2048);
  const discord = text(social.discord, 2048);
  if (
    name === undefined ||
    symbol === undefined ||
    description === undefined ||
    telegram === undefined ||
    twitter === undefined ||
    website === undefined ||
    discord === undefined
  )
    return undefined;
  const result: StoredLaunchDraft = {
    version: 1,
    mode: value.mode,
    fields: {
      name,
      symbol,
      description,
      socialLinks: { telegram, twitter, website, discord },
    },
    unitDrafts: {},
  };
  if (value.mode === "quick") {
    const amount = text(fields.liquidityAmount, 256);
    const unit = fields.initialBuyUnit ?? "payment";
    if (amount === undefined || (unit !== "payment" && unit !== "token"))
      return undefined;
    result.fields.liquidityAmount = amount;
    result.fields.initialBuyUnit = unit;
    const drafts = value.unitDrafts ?? {};
    if (!record(drafts)) return undefined;
    for (const key of ["payment", "token"] as const) {
      if (drafts[key] === undefined) continue;
      const amount = text(drafts[key], 256);
      if (amount === undefined) return undefined;
      result.unitDrafts[key] = amount;
    }
  } else {
    const percentage = fields.percentage ?? "";
    if (
      percentage !== "" &&
      percentage !== "10" &&
      percentage !== "20" &&
      percentage !== "30" &&
      percentage !== "40" &&
      percentage !== "50"
    )
      return undefined;
    result.fields.percentage = percentage;
  }
  if (value.image !== undefined) {
    const image = value.image;
    if (
      !record(image) ||
      typeof image.name !== "string" ||
      image.name.length > 255 ||
      typeof image.type !== "string" ||
      !TOKEN_IMAGE_TYPES.includes(image.type) ||
      typeof image.size !== "number" ||
      !Number.isInteger(image.size) ||
      image.size <= 0 ||
      image.size > MAX_TOKEN_IMAGE_BYTES ||
      typeof image.lastModified !== "number" ||
      !Number.isSafeInteger(image.lastModified) ||
      image.lastModified < 0
    )
      return undefined;
    result.image = {
      name: image.name,
      type: image.type,
      size: image.size,
      lastModified: image.lastModified,
    };
    if (image.revision !== undefined) {
      if (
        typeof image.revision !== "string" ||
        !/^[a-zA-Z0-9-]{8,80}$/.test(image.revision)
      )
        return undefined;
      result.image.revision = image.revision;
    }
  }
  return result;
}

export function captureLaunchDraft(
  values: unknown,
  unitDrafts: LaunchUnitDrafts = {},
): CapturedLaunchDraft | undefined {
  if (!record(values)) return undefined;
  const image = values.image;
  if (image != null && !tokenImageSchema.safeParse(image).success)
    return undefined;
  const file = image instanceof File ? image : undefined;
  const draft = parseStoredLaunchDraft({
    version: 1,
    mode: values.mode,
    fields: values,
    unitDrafts,
    image: file
      ? {
          name: file.name,
          type: file.type,
          size: file.size,
          lastModified: file.lastModified,
        }
      : undefined,
  });
  return draft ? { draft, image: file } : undefined;
}

export function restoreLaunchDraft(
  draft: StoredLaunchDraft,
  blob?: unknown,
): RestoredLaunchDraft {
  let image: File | undefined;
  if (
    draft.image &&
    blob instanceof Blob &&
    blob.size === draft.image.size &&
    blob.type === draft.image.type
  ) {
    const file =
      blob instanceof File &&
      blob.name === draft.image.name &&
      blob.lastModified === draft.image.lastModified
        ? blob
        : new File([blob], draft.image.name, {
            type: draft.image.type,
            lastModified: draft.image.lastModified,
          });
    if (tokenImageSchema.safeParse(file).success) image = file;
  }
  const common = {
    name: draft.fields.name,
    symbol: draft.fields.symbol,
    description: draft.fields.description,
    socialLinks: { ...draft.fields.socialLinks },
    image: image as File,
  };
  return {
    values:
      draft.mode === "quick"
        ? {
            ...common,
            mode: "quick",
            initialBuyUnit: draft.fields.initialBuyUnit ?? "payment",
            liquidityAmount: draft.fields.liquidityAmount ?? "",
          }
        : {
            ...common,
            mode: "structured",
            percentage: draft.fields.percentage ?? "",
          },
    unitDrafts: { ...draft.unitDrafts },
  };
}

export function isEmptyLaunchDraft(draft: StoredLaunchDraft) {
  const f = draft.fields;
  return (
    !draft.image &&
    !f.name &&
    !f.symbol &&
    !f.description &&
    Object.values(f.socialLinks).every((value) => !value) &&
    (draft.mode === "quick"
      ? !f.liquidityAmount &&
        f.initialBuyUnit === "payment" &&
        Object.values(draft.unitDrafts).every((value) => !value)
      : f.percentage === "")
  );
}

function openDatabase(): Promise<IDBDatabase> {
  if (database) return database;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Browser draft storage is unavailable."));
      return;
    }
    const request = indexedDB.open(databaseName, 1);
    let failed = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("drafts"))
        db.createObjectStore("drafts");
      if (!db.objectStoreNames.contains("images"))
        db.createObjectStore("images");
    };
    request.onerror = () => {
      failed = true;
      reject(request.error ?? new Error("Draft storage failed."));
    };
    request.onblocked = () => {
      failed = true;
      reject(new Error("Draft storage is blocked."));
    };
    request.onsuccess = () => {
      if (failed) {
        request.result.close();
        return;
      }
      request.result.onversionchange = () => {
        request.result.close();
        database = undefined;
      };
      resolve(request.result);
    };
  });
  database = pending;
  void pending.catch(() => {
    if (database === pending) database = undefined;
  });
  return pending;
}
function completed(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () =>
      reject(transaction.error ?? new Error("Draft transaction failed."));
  });
}
function requested<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Draft read failed."));
  });
}
/** The legacy Demo slots stay unchanged; real environment drafts never read them. */
export function launchDraftStorageKey(
  mode: LaunchDraftMode,
  namespace?: string,
) {
  if (namespace === undefined) return mode;
  if (
    !namespace ||
    namespace.length > 768 ||
    Array.from(namespace).some((character) => character.charCodeAt(0) < 32)
  )
    throw new Error("Invalid launch draft namespace.");
  return `execution:v1:${namespace}:${mode}`;
}

function enqueue(keys: string[], action: () => Promise<void>) {
  const next = Promise.allSettled(keys.map((key) => queues.get(key))).then(
    action,
  );
  for (const key of keys) queues.set(key, next);
  void next
    .finally(() => {
      for (const key of keys) {
        if (queues.get(key) === next) queues.delete(key);
      }
    })
    .catch(() => {});
  return next;
}

export function memoryLaunchDraft(mode: LaunchDraftMode, namespace?: string) {
  return memory.get(launchDraftStorageKey(mode, namespace));
}

export async function loadLaunchDraft(
  mode: LaunchDraftMode,
  namespace?: string,
): Promise<RestoredLaunchDraft | undefined> {
  const key = launchDraftStorageKey(mode, namespace);
  if (memory.has(key)) return memory.get(key);
  const revision = revisions.get(key) ?? 0;
  const db = await openDatabase();
  const tx = db.transaction(["drafts", "images"], "readonly");
  const done = completed(tx);
  const [raw, image] = await Promise.all([
    requested(tx.objectStore("drafts").get(key)),
    requested(tx.objectStore("images").get(key)),
    done,
  ]);
  const parsed = parseStoredLaunchDraft(raw);
  if (revision !== (revisions.get(key) ?? 0)) return memory.get(key);
  if (!parsed || parsed.mode !== mode) return undefined;
  const restored = restoreLaunchDraft(parsed, image);
  memory.set(key, restored);
  if (restored.values.image && parsed.image?.revision)
    imageRevisions.set(restored.values.image, parsed.image.revision);
  return restored;
}

/** Compare the committed revision, not a tab-local assumption about stored bytes. */
export function draftImageNeedsWrite(
  stored: unknown,
  revision: string | undefined,
) {
  const current = parseStoredLaunchDraft(stored);
  return revision
    ? current?.image?.revision !== revision
    : Boolean(current?.image);
}

function revisionFor(image: File) {
  const existing = imageRevisions.get(image);
  if (existing) return existing;
  const revision =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  imageRevisions.set(image, revision);
  return revision;
}

function withImageRevision(draft: StoredLaunchDraft, revision?: string) {
  return revision && draft.image
    ? { ...draft, image: { ...draft.image, revision } }
    : draft;
}

export function matchesSavedLaunchDraft(
  stored: unknown,
  expected: StoredLaunchDraft,
) {
  const current = parseStoredLaunchDraft(stored);
  return Boolean(
    current && JSON.stringify(current) === JSON.stringify(expected),
  );
}

export function saveLaunchDraft(
  draft: StoredLaunchDraft,
  image: File | undefined,
  namespace?: string,
) {
  const key = launchDraftStorageKey(draft.mode, namespace);
  if (isEmptyLaunchDraft(draft)) return clearLaunchDraft(draft.mode, namespace);
  return writeLaunchDraft(draft, image, key);
}

/** Consume the anonymous draft after a direct wallet connection. */
export function adoptLaunchDraft(
  draft: StoredLaunchDraft,
  image: File | undefined,
  fromNamespace: string,
  toNamespace: string,
) {
  const source = launchDraftStorageKey(draft.mode, fromNamespace);
  const target = launchDraftStorageKey(draft.mode, toNamespace);
  if (source === target || isEmptyLaunchDraft(draft)) return Promise.resolve();
  return writeLaunchDraft(draft, image, target, source);
}

function writeLaunchDraft(
  draft: StoredLaunchDraft,
  image: File | undefined,
  key: string,
  source?: string,
) {
  const imageRevision = image ? revisionFor(image) : undefined;
  const saved = withImageRevision(draft, imageRevision);
  revisions.set(key, (revisions.get(key) ?? 0) + 1);
  memory.set(key, restoreLaunchDraft(saved, image));
  if (source) {
    revisions.set(source, (revisions.get(source) ?? 0) + 1);
    memory.set(source, undefined);
  }
  return enqueue(source ? [key, source] : [key], async () => {
    const db = await openDatabase();
    const tx = db.transaction(["drafts", "images"], "readwrite");
    const done = completed(tx);
    const current = tx.objectStore("drafts").get(key);
    current.onsuccess = () => {
      // Read/check/write are in one cross-tab-serialized transaction. A metadata
      // edit rewrites the Blob only if another tab replaced its image revision.
      if (draftImageNeedsWrite(current.result, imageRevision)) {
        if (image) tx.objectStore("images").put(image, key);
        else tx.objectStore("images").delete(key);
      }
      tx.objectStore("drafts").put(saved, key);
      if (source) {
        tx.objectStore("drafts").delete(source);
        tx.objectStore("images").delete(source);
      }
    };
    await done;
  });
}

export function clearLaunchDraft(
  mode: LaunchDraftMode,
  namespace?: string,
  expected?: CapturedLaunchDraft,
) {
  const key = launchDraftStorageKey(mode, namespace);
  const storedVersion = ({ draft, image }: CapturedLaunchDraft) =>
    withImageRevision(draft, image && imageRevisions.get(image));
  const target = expected && storedVersion(expected);
  const cached = memory.get(key);
  if (target && cached) {
    const snapshot = captureLaunchDraft(cached.values, cached.unitDrafts);
    if (snapshot && !matchesSavedLaunchDraft(storedVersion(snapshot), target))
      return Promise.resolve();
  }
  const revision = (revisions.get(key) ?? 0) + 1;
  revisions.set(key, revision);
  memory.set(key, undefined);
  return enqueue([key], async () => {
    const db = await openDatabase();
    const tx = db.transaction(["drafts", "images"], "readwrite");
    const done = completed(tx);
    const drafts = tx.objectStore("drafts");
    const remove = () => {
      drafts.delete(key);
      tx.objectStore("images").delete(key);
    };
    if (target) {
      const current = drafts.get(key);
      current.onsuccess = () => {
        if (matchesSavedLaunchDraft(current.result, target)) remove();
        else if (
          current.result !== undefined &&
          revisions.get(key) === revision
        )
          memory.delete(key);
      };
    } else remove();
    await done;
  });
}
