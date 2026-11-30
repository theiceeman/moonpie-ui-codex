"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import type { ReactElement, ReactNode } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { DialogContent, DialogTitle } from "./dialog";
import { OverlayCloseButton } from "./overlay-close-button";
import styles from "./responsive-panel.module.css";

type ResponsivePanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** A button or Base UI TooltipTrigger, rendered as the actual trigger. */
  trigger: ReactElement;
  children: ReactNode;
  className?: string;
  headerClassName?: string;
  /** Raise a desktop panel above its containing modal when used inside one. */
  positionerClassName?: string;
  /** Keep interaction-heavy panels modal on tablets and compact desktops too. */
  sheetBreakpoint?: 768 | 1024 | 1280;
};

/** A desktop dropdown that becomes a focus-trapped bottom sheet on phones. */
export function ResponsivePanel({
  open,
  onOpenChange,
  title,
  trigger,
  children,
  className,
  headerClassName,
  positionerClassName,
  sheetBreakpoint = 768,
}: ResponsivePanelProps) {
  const mobile = useMediaQuery(`(max-width: ${sheetBreakpoint - 1}px)`);
  const animation = useOptionalAnimationPreferences();
  const { t } = useLocale();
  const motion = animation?.allowed("entrances") ?? true;
  const closeLabel = `${t("Close")} ${title}`;

  if (mobile) {
    return (
      <DialogPrimitive.Root onOpenChange={onOpenChange} open={open}>
        <DialogPrimitive.Trigger render={trigger} />
        <DialogContent
          className={cn(styles.panel, styles.sheet, className)}
          data-launchpad-ui={animation ? true : undefined}
          mobileSheet
          sheetBreakpoint={sheetBreakpoint}
        >
          <div className={cn(styles.header, headerClassName)}>
            <DialogTitle className={styles.title}>{t(title)}</DialogTitle>
            <DialogPrimitive.Close
              render={<OverlayCloseButton aria-label={closeLabel} />}
            />
          </div>
          <div className={styles.body}>{children}</div>
        </DialogContent>
      </DialogPrimitive.Root>
    );
  }

  return (
    <Popover.Root onOpenChange={onOpenChange} open={open}>
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner
          align="end"
          className={cn(styles.positioner, positionerClassName)}
          collisionPadding={12}
          sideOffset={8}
        >
          <Popover.Popup
            className={cn(styles.panel, styles.dropdown, className)}
            data-launchpad-ui={animation ? true : undefined}
            data-motion={motion}
          >
            <div className={cn(styles.header, headerClassName)}>
              <Popover.Title className={styles.title} data-launchpad-heading>
                {t(title)}
              </Popover.Title>
              <Popover.Close
                render={<OverlayCloseButton aria-label={closeLabel} />}
              />
            </div>
            <div className={styles.body}>{children}</div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
