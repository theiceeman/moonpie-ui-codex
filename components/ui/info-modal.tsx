"use client";

import { ArrowRightUp } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { InfoCircle } from "@solar-icons/react-perf/category/ui/BoldDuotone";
import { type ReactNode, useRef } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { PRODUCT_LINKS } from "@/constants/links";
import { Button, buttonVariants } from "./button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./dialog";
import styles from "./info-modal.module.css";
import { OverlayCloseButton } from "./overlay-close-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/** Reusable product explanation; its parent owns the domain-specific copy. */
export function InfoModal({
  title,
  triggerLabel,
  children,
  guideHref = PRODUCT_LINKS.documentation,
  guideLabel = "Read more",
}: {
  title: string;
  triggerLabel: string;
  children: ReactNode;
  guideHref?: string;
  guideLabel?: string;
}) {
  const { t: tr } = useLocale();

  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog>
      <Tooltip>
        <DialogTrigger
          render={
            <TooltipTrigger
              render={
                <Button
                  aria-label={tr(triggerLabel)}
                  className="text-muted-foreground"
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                />
              }
            />
          }
        >
          <InfoCircle aria-hidden="true" size={16} />
        </DialogTrigger>
        <TooltipContent>{tr(triggerLabel)}</TooltipContent>
      </Tooltip>
      <DialogContent
        className={styles.popup}
        initialFocus={titleRef}
        mobileSheet
      >
        <DialogClose
          className={styles.close}
          render={
            <OverlayCloseButton
              aria-label={tr("Close {value0}", { value0: title })}
            />
          }
        />

        <div className={styles.heading}>
          <InfoCircle aria-hidden="true" className={styles.icon} size={40} />
          <DialogTitle className={styles.title} ref={titleRef} tabIndex={-1}>
            {tr(title)}
          </DialogTitle>
        </div>
        <DialogDescription className={styles.description} render={<div />}>
          {children}
        </DialogDescription>
        <div className={styles.actions}>
          <DialogClose render={<Button size="sm" type="button" />}>
            {tr("Got it")}
          </DialogClose>
          <a
            className={buttonVariants({
              variant: "outline",
              size: "sm",
              className: styles.guide,
            })}
            href={guideHref}
            rel="noopener noreferrer"
            target="_blank"
          >
            {tr(guideLabel)}
            <ArrowRightUp aria-hidden="true" size={16} />
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
