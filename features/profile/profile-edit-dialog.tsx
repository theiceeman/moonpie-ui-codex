"use client";

import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogActions } from "@/components/ui/dialog-actions";
import { InfoNotice } from "@/components/ui/info-notice";
import { Input } from "@/components/ui/input";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { useToast } from "@/components/ui/toast";
import { useRewardAccount } from "@/features/creator-reward/reward-session-provider";
import { generateWalletAvatar } from "@/lib/generate-avatar";
import {
  defaultProfileName,
  profileDisplayNameChange,
} from "@/lib/profile-default-name";
import {
  isProfileAvatar,
  PROFILE_AVATAR_MAX_BYTES,
  PROFILE_AVATAR_TYPES,
  PROFILE_DISPLAY_NAME_MAX_LENGTH,
  type ProfileIdentity,
  profileIdentityKey,
} from "@/lib/profile-identity";
import { uploadTestnetProfilePhoto } from "@/lib/testnet/launch-image";
import {
  TestnetProfileError,
  updateTestnetProfile,
} from "@/lib/testnet/profile-client";
import { RewardSessionError } from "@/lib/testnet/reward-session";
import styles from "./profile-edit.module.css";
import {
  readProfileIdentity,
  saveProfileIdentity,
} from "./use-profile-identity";
import {
  publishTestnetProfile,
  useTestnetProfile,
} from "./use-testnet-profile";

type Props = {
  address: string;
  source: "demo" | "wallet";
  testnet: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** The caller owns account authorization; every edit session is address-bound. */
export function ProfileEditDialog(props: Props) {
  const key = profileIdentityKey(props.address);
  return key ? <ProfileEditSession key={key} {...props} /> : null;
}

function ProfileEditSession({
  address,
  source,
  testnet,
  open,
  onOpenChange,
}: Props) {
  const { t: tr } = useLocale();
  const auth = useRewardAccount();
  const profile = useTestnetProfile(address, testnet && open);
  const [baseline, setBaseline] = useState<ProfileIdentity>();
  const defaultName = defaultProfileName(address) ?? "";

  const [displayName, setDisplayName] = useState("");
  // Preserve older bios when this name/photo-only editor saves the identity.
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState<string>();
  const [photo, setPhoto] = useState<File>();
  const [reading, setReading] = useState(false);
  const [imageError, setImageError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const { toast } = useToast();
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const serial = useRef(0);
  const reader = useRef<FileReader | undefined>(undefined);
  const decoding = useRef<HTMLImageElement | undefined>(undefined);
  const currentOpen = useRef(open);
  currentOpen.current = open;
  const pendingSave = useRef<AbortController>(undefined);
  const uploadedPhoto = useRef<{ file: File; url: string }>(undefined);
  const fallbackAvatar = useMemo(
    () => generateWalletAvatar(address.toLowerCase(), 160, undefined, "circle"),
    [address],
  );

  const cancelImage = useCallback(() => {
    ++serial.current;
    reader.current?.abort();
    reader.current = undefined;
    if (decoding.current) decoding.current.src = "";
    decoding.current = undefined;
  }, []);
  useLayoutEffect(() => {
    cancelImage();
    setReading(false);
    if (open) {
      const saved = testnet ? undefined : readProfileIdentity(address, source);
      setDisplayName(saved?.displayName ?? defaultName);
      setBio(saved?.bio ?? "");
      setAvatar(saved?.avatar);
      setBaseline(undefined);
      setPhoto(undefined);
      setImageError("");
      setSaveError("");
      setSaving(false);
    }
    return () => {
      cancelImage();
      pendingSave.current?.abort();
      pendingSave.current = undefined;
      uploadedPhoto.current = undefined;
    };
  }, [address, source, testnet, open, defaultName, cancelImage]);

  const loaded = profile.record?.profile;
  useLayoutEffect(() => {
    if (!open || !testnet || baseline || !loaded) return;
    setBaseline(loaded);
    setDisplayName(loaded.displayName ?? defaultName);
    setAvatar(loaded.avatar);
  }, [open, testnet, baseline, loaded, defaultName]);

  const canSave = Boolean(
    auth && baseline && profile.status === "ready" && profile.record?.canSave,
  );
  const nextName = profileDisplayNameChange(
    address,
    displayName,
    baseline?.displayName,
  );
  const nameChanged = nextName !== undefined;
  const avatarChanged = avatar !== baseline?.avatar;
  const canEdit = source === "demo" || (testnet && canSave);

  async function save() {
    if (!canEdit || reading || pendingSave.current) return;
    if (testnet && !nameChanged && !avatarChanged) return;
    const request = new AbortController();
    pendingSave.current = request;
    const isCurrent = () =>
      currentOpen.current &&
      pendingSave.current === request &&
      !request.signal.aborted;
    setSaving(true);
    setSaveError("");
    let uploadingPhoto = false;
    try {
      if (source === "demo") {
        saveProfileIdentity(address, { displayName, avatar, bio }, source);
      } else if (testnet && auth) {
        if (!auth.authenticated) await auth.verifyWallet();
        if (!isCurrent()) return;
        const account = address.toLowerCase();
        let nextAvatar: string | null | undefined = avatarChanged
          ? null
          : undefined;
        if (avatarChanged && photo) {
          uploadingPhoto = true;
          const previous = uploadedPhoto.current;
          const url =
            previous?.file === photo
              ? previous.url
              : await auth.runAuthenticated((session, signal) => {
                  if (
                    session.scope.account.toLowerCase() !== account ||
                    !isCurrent()
                  )
                    throw new RewardSessionError("changed");
                  return uploadTestnetProfilePhoto(photo, {
                    isCurrent,
                    signal: AbortSignal.any([request.signal, signal]),
                  });
                });
          if (!isCurrent()) return;
          uploadingPhoto = false;
          uploadedPhoto.current = { file: photo, url };
          nextAvatar = url;
        }
        const saved = await auth.runAuthenticated(async (session, signal) => {
          const operation = AbortSignal.any([request.signal, signal]);
          if (session.scope.account.toLowerCase() !== account || !isCurrent())
            throw new RewardSessionError("changed");
          operation.throwIfAborted();
          try {
            return await updateTestnetProfile(
              account,
              session.token,
              {
                displayName: nextName,
                avatar: nextAvatar,
              },
              operation,
            );
          } catch (error) {
            if (error instanceof TestnetProfileError && error.status === 401)
              throw new RewardSessionError("expired");
            throw error;
          }
        });
        if (!isCurrent()) return;
        publishTestnetProfile(account, saved);
      }
      toast({ title: "Profile updated", variant: "success" });
      onOpenChange(false);
    } catch (error) {
      if (!isCurrent()) return;
      if (testnet) {
        setSaveError(
          error instanceof RewardSessionError
            ? error.message
            : uploadingPhoto
              ? "Your profile photo could not be uploaded. Try again."
              : error instanceof TestnetProfileError && error.status === 409
                ? "That display name is already taken."
                : error instanceof TestnetProfileError &&
                    [501, 503].includes(error.status)
                  ? "Testnet profile saving is unavailable right now."
                  : "These profile details could not be saved.",
        );
      } else {
        toast({
          title: "Could not save profile",
          description:
            "Browser storage may be full or unavailable. Your changes are still here.",
          variant: "error",
        });
      }
    } finally {
      if (isCurrent()) {
        pendingSave.current = undefined;
        setSaving(false);
      }
    }
  }

  const choosePhoto = async (file: File | undefined) => {
    if (!file) return;
    cancelImage();
    const selected = serial.current;
    const current = () => selected === serial.current && currentOpen.current;
    setImageError("");
    if (
      !PROFILE_AVATAR_TYPES.includes(
        file.type as (typeof PROFILE_AVATAR_TYPES)[number],
      ) ||
      file.size <= 0 ||
      file.size > PROFILE_AVATAR_MAX_BYTES
    ) {
      setReading(false);
      setImageError("Choose a JPEG, PNG or WebP image up to 2 MB.");
      return;
    }
    setReading(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const pending = new FileReader();
        reader.current = pending;
        pending.onload = () =>
          typeof pending.result === "string"
            ? resolve(pending.result)
            : reject(new Error("This image could not be read."));
        pending.onerror = () =>
          reject(new Error("This image could not be read."));
        pending.onabort = () => reject(new Error("Image selection cancelled."));
        pending.readAsDataURL(file);
      });
      if (!current()) return;
      if (!isProfileAvatar(data))
        throw new Error("Choose a valid JPEG, PNG or WebP image.");
      await new Promise<void>((resolve, reject) => {
        const image = new Image();
        decoding.current = image;
        image.onload = () => resolve();
        image.onerror = () =>
          reject(
            new Error("This image could not be opened. Try another photo."),
          );
        image.src = data;
      });
      if (current()) {
        setAvatar(data);
        setPhoto(file);
        uploadedPhoto.current = undefined;
      }
    } catch (error) {
      if (current())
        setImageError(
          error instanceof Error
            ? error.message
            : "This image could not be opened.",
        );
    } finally {
      if (current()) {
        reader.current = undefined;
        decoding.current = undefined;
        setReading(false);
      }
    }
  };

  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next) {
          cancelImage();
          pendingSave.current?.abort();
        }
        onOpenChange(next);
      }}
      open={open}
    >
      <DialogContent className={styles.dialog} initialFocus={title}>
        <header className={styles.header}>
          <div>
            <DialogTitle className={styles.title} ref={title} tabIndex={-1}>
              {tr("Edit profile")}
            </DialogTitle>
            <DialogDescription className={styles.description}>
              {tr("Add a name and photo to your profile.")}
            </DialogDescription>
          </div>
          <DialogClose
            render={
              <OverlayCloseButton aria-label={tr("Close profile editor")} />
            }
          />
        </header>
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className={styles.body}>
            <section
              aria-label={tr("Profile photo")}
              className={styles.photoSection}
            >
              <ImageComponent
                alt={tr("Your avatar preview")}
                className={styles.avatar}
                height={80}
                src={avatar ?? fallbackAvatar}
                width={80}
              />

              <div className={styles.photoOptions}>
                <div className={styles.photoActions}>
                  <Button
                    disabled={!canEdit || saving}
                    onClick={() => input.current?.click()}
                    size="sm"
                    type="button"
                    variant="secondary"
                  >
                    {avatar ? tr("Replace photo") : tr("Upload photo")}
                  </Button>
                  {avatar && (
                    <Button
                      disabled={!canEdit || saving}
                      onClick={() => {
                        cancelImage();
                        setAvatar(undefined);
                        setPhoto(undefined);
                        uploadedPhoto.current = undefined;
                        setReading(false);
                        setImageError("");
                      }}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      {tr("Remove")}
                    </Button>
                  )}
                </div>
                <p className={styles.hint}>
                  {tr("JPEG, PNG or WebP. Up to 2 MB.")}
                </p>
                {reading && (
                  <output className={styles.hint}>
                    {tr("Preparing photo…")}
                  </output>
                )}
                {imageError && (
                  <p className={styles.error} role="alert">
                    {imageError}
                  </p>
                )}
                <input
                  accept={PROFILE_AVATAR_TYPES.join(",")}
                  aria-label={tr("Choose profile photo")}
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    void choosePhoto(file);
                  }}
                  ref={input}
                  tabIndex={-1}
                  type="file"
                />
              </div>
            </section>
            <div className={styles.field}>
              <label htmlFor={`${id}-name`}>
                {tr("Display name")}{" "}
                <span>
                  {displayName.length}/{PROFILE_DISPLAY_NAME_MAX_LENGTH}
                </span>
              </label>
              <Input
                aria-describedby={`${id}-name-help`}
                autoComplete="nickname"
                disabled={!canEdit || saving}
                id={`${id}-name`}
                maxLength={PROFILE_DISPLAY_NAME_MAX_LENGTH}
                onChange={(event) => setDisplayName(event.target.value)}
                value={displayName}
                variant="modal"
              />

              <p className={styles.hint} id={`${id}-name-help`}>
                {tr("Leave blank to use your default username.")}
              </p>
            </div>
            {testnet && !baseline && profile.status === "loading" && (
              <InfoNotice pending role="status">
                {tr("Loading profile")}
              </InfoNotice>
            )}
            {testnet && profile.status === "error" && (
              <InfoNotice role="alert" variant="warning">
                {tr("Testnet profile data could not load.")}{" "}
                <button
                  className="underline"
                  onClick={profile.refresh}
                  type="button"
                >
                  {tr("Retry")}
                </button>
              </InfoNotice>
            )}
            {testnet &&
              profile.status === "ready" &&
              !profile.record?.canSave && (
                <InfoNotice>
                  {tr("Testnet profile saving is unavailable right now.")}
                </InfoNotice>
              )}
            {source !== "demo" &&
              (!testnet || (canSave && !auth?.authenticated)) && (
                <InfoNotice>
                  {tr("Wallet verification is required to save your profile.")}
                </InfoNotice>
              )}
            {saveError && (
              <InfoNotice role="alert" variant="warning">
                {tr(saveError)}
              </InfoNotice>
            )}
          </div>
          <DialogActions layout="pair">
            <DialogClose
              render={<Button size="sm" type="button" variant="outline" />}
            >
              {tr("Cancel")}
            </DialogClose>
            <Button
              disabled={
                !canEdit ||
                reading ||
                saving ||
                (testnet && !nameChanged && !avatarChanged)
              }
              size="sm"
              type="submit"
            >
              {saving ? tr("Saving…") : tr("Save profile")}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
