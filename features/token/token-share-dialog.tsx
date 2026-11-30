"use client";

import { Copy, Share } from "@solar-icons/react-perf/BoldDuotone";
import { useEffect, useId, useRef, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { useToast } from "@/components/ui/toast";
import type { Token } from "@/constants/types";
import { tokenHref } from "@/lib/record-identity";
import styles from "./token-detail.module.css";

export function TokenShareDialog({
  token,
  open,
  onOpenChange,
}: {
  token: Token;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t: tr } = useLocale();

  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [origin, setOrigin] = useState("");
  const { toast } = useToast();
  useEffect(() => {
    if (open) setOrigin(window.location.origin);
  }, [open]);
  const url = origin ? `${origin}${tokenHref(token)}` : "";
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={styles.shareDialog} initialFocus={title}>
        <DialogClose
          render={
            <OverlayCloseButton
              aria-label={tr("Close token sharing")}
              className={styles.shareClose}
            />
          }
        />

        <div className={styles.shareBody}>
          <span className={styles.shareIcon}>
            <Share aria-hidden="true" size={24} />
          </span>
          <DialogTitle className={styles.shareTitle} ref={title} tabIndex={-1}>
            {tr("Share ")}
            {token.name}
          </DialogTitle>
          <DialogDescription className={styles.shareDescription}>
            {tr("Bring your crew along. Copy this token’s link to share.")}
          </DialogDescription>
          <div className={styles.shareField}>
            <label htmlFor={id}>{tr("Token link")}</label>
            <Input id={id} readOnly value={url} variant="modal" />
          </div>
        </div>
        <DialogActions layout="single">
          <Button
            disabled={!url}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                toast({ title: "Token link copied", variant: "success" });
              } catch {
                toast({ title: "Could not copy token link", variant: "error" });
              }
            }}
          >
            <Copy aria-hidden="true" size={16} />
            {tr("Copy link")}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
