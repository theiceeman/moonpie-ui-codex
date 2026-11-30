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
import { generateWalletAvatar } from "@/lib/generate-avatar";
import {
  isProfileAvatar,
  PROFILE_AVATAR_MAX_BYTES,
  PROFILE_AVATAR_TYPES,
  PROFILE_DISPLAY_NAME_MAX_LENGTH,
  profileIdentityKey,
} from "@/lib/profile-identity";
import styles from "./profile-edit.module.css";
import {
  readProfileIdentity,
  saveProfileIdentity,
} from "./use-profile-identity";

type Props = {
  address: string;
  source: "demo" | "wallet";
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** The caller owns account authorization; every edit session is address-bound. */
export function ProfileEditDialog(props: Props) {
  const key = profileIdentityKey(props.address);
  return key ? <ProfileEditSession key={key} {...props} /> : null;
}

function ProfileEditSession({ address, source, open, onOpenChange }: Props) {
  const { t: tr } = useLocale();

  const [displayName, setDisplayName] = useState("");
  // Preserve older bios when this name/photo-only editor saves the identity.
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState<string>();
  const [reading, setReading] = useState(false);
  const [imageError, setImageError] = useState("");
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const serial = useRef(0);
  const reader = useRef<FileReader | undefined>(undefined);
  const decoding = useRef<HTMLImageElement | undefined>(undefined);
  const currentOpen = useRef(open);
  currentOpen.current = open;
  const savingRef = useRef(false);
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
      const saved = readProfileIdentity(address, source);
      setDisplayName(saved?.displayName ?? "");
      setBio(saved?.bio ?? "");
      setAvatar(saved?.avatar);
      setImageError("");
    }
    return cancelImage;
  }, [address, source, open, cancelImage]);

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
      if (current()) setAvatar(data);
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
        if (!next) cancelImage();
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
            if (source !== "demo" || reading || savingRef.current) return;
            savingRef.current = true;
            setSaving(true);
            try {
              saveProfileIdentity(
                address,
                { displayName, avatar, bio },
                source,
              );
              toast({
                title: "Profile updated",
                variant: "success",
              });
              onOpenChange(false);
            } catch {
              toast({
                title: "Could not save profile",
                description:
                  "Browser storage may be full or unavailable. Your changes are still here.",
                variant: "error",
              });
            } finally {
              savingRef.current = false;
              setSaving(false);
            }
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
                    onClick={() => input.current?.click()}
                    size="sm"
                    type="button"
                    variant="secondary"
                  >
                    {avatar ? tr("Replace photo") : tr("Upload photo")}
                  </Button>
                  {avatar && (
                    <Button
                      onClick={() => {
                        cancelImage();
                        setAvatar(undefined);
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
            {source !== "demo" && (
              <InfoNotice>
                {tr("Wallet verification is required to save your profile.")}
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
              disabled={source !== "demo" || reading || saving}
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
