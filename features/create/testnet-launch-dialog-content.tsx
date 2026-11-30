"use client";

import { ArrowRightUp, CheckCircle } from "@solar-icons/react-perf/BoldDuotone";
import { type ReactNode, type RefObject, useRef } from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { InfoNotice } from "@/components/ui/info-notice";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { LaunchProgress } from "./launch-progress";
import styles from "./launch-review.module.css";

export function TestnetLaunchDialogContent({
  title,
  description,
  name,
  symbol,
  imageUrl,
  pendingLabel,
  complete,
  reviewing,
  receipt,
  actions,
  returnFocusRef,
  children,
}: {
  title: string;
  description: string;
  name: string;
  symbol: string;
  imageUrl?: string;
  pendingLabel?: string;
  complete: boolean;
  reviewing: boolean;
  receipt?: { href: string; hash: string };
  actions: ReactNode;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const receiptRow = receipt ? (
    <dl className={styles.receiptHash}>
      <dt>{t("Transaction hash")}</dt>
      <dd>
        <a
          aria-label={t(
            "View transaction {value0} on explorer (opens in a new tab)",
            {
              value0: receipt.hash,
            },
          )}
          className={styles.receiptLink}
          href={receipt.href}
          rel="noreferrer"
          target="_blank"
        >
          <span dir="ltr">
            {receipt.hash.slice(0, 8)}…{receipt.hash.slice(-6)}
          </span>
          <ArrowRightUp aria-hidden="true" size={14} />
        </a>
      </dd>
    </dl>
  ) : null;

  return (
    <DialogContent
      className={`${styles.popup} ${styles.testnetPopup}`}
      finalFocus={returnFocusRef}
      initialFocus={heading}
      mobileSheet
    >
      <DialogClose
        className={styles.close}
        disabled={Boolean(pendingLabel)}
        render={<OverlayCloseButton aria-label={t("Close token launch")} />}
      />
      <header className={styles.heading}>
        <DialogTitle className={styles.title} ref={heading} tabIndex={-1}>
          {title}
        </DialogTitle>
        <DialogDescription
          className={pendingLabel ? "sr-only" : styles.description}
        >
          {pendingLabel ?? description}
        </DialogDescription>
      </header>
      <div className={styles.testnetBody}>
        {pendingLabel ? (
          <LaunchProgress
            footer={receiptRow}
            imageUrl={imageUrl}
            stageLabel={pendingLabel}
            symbol={symbol}
          />
        ) : (
          <div className={receiptRow ? styles.receiptCard : undefined}>
            <div className={`${styles.identity} ${styles.testnetIdentity}`}>
              <div className={styles.artwork}>
                {imageUrl && (
                  <ImageComponent
                    alt=""
                    height={64}
                    src={imageUrl}
                    width={64}
                  />
                )}
              </div>
              <div className={styles.tokenName}>
                <strong>{name}</strong>
                <span>${symbol}</span>
              </div>
              {complete && (
                <CheckCircle
                  aria-hidden="true"
                  className={styles.successIcon}
                  size={24}
                />
              )}
            </div>
            {receiptRow}
          </div>
        )}
        {children}
      </div>
      {!pendingLabel && <footer className={styles.actions}>{actions}</footer>}
      {reviewing && (
        <InfoNotice>
          {t(
            "Once created, your token’s name, ticker and other on-chain details cannot be edited. Review them carefully.",
          )}
        </InfoNotice>
      )}
    </DialogContent>
  );
}
