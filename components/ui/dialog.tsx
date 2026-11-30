"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ComponentProps } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { cn } from "@/lib/utils";
import styles from "./dialog.module.css";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogDescription(
  props: ComponentProps<typeof DialogPrimitive.Description>,
) {
  return (
    <DialogPrimitive.Description data-slot="dialog-description" {...props} />
  );
}

export function DialogTitle(
  props: ComponentProps<typeof DialogPrimitive.Title>,
) {
  return <DialogPrimitive.Title data-launchpad-heading {...props} />;
}

export function DialogContent({
  children,
  className,
  mobileSheet = true,
  sheetBreakpoint = 768,
  ...props
}: DialogPrimitive.Popup.Props & {
  /** Mobile dialogs use sheets; fullscreen consumers may extend their height. */ mobileSheet?: true;
  sheetBreakpoint?: 768 | 1024 | 1280;
}) {
  const animation = useOptionalAnimationPreferences();
  const motionDisabled = animation ? !animation.allowed("entrances") : false;
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop
        className={cn(
          "dialog-backdrop fixed inset-0 z-50 bg-black/70 backdrop-blur-[3px]",
          styles.backdrop,
        )}
        data-motion-disabled={motionDisabled || undefined}
        data-slot="dialog-backdrop"
      />

      <DialogPrimitive.Popup
        className={cn(
          "dialog-popup fixed z-50 overflow-hidden outline-none",
          styles.popup,
          className,
        )}
        data-launchpad-dialog={animation ? true : undefined}
        data-launchpad-ui={animation ? true : undefined}
        data-mobile-sheet={mobileSheet || undefined}
        data-motion-disabled={motionDisabled || undefined}
        data-sheet-breakpoint={mobileSheet ? sheetBreakpoint : undefined}
        data-slot="dialog-popup"
        {...props}
      >
        {children}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}
