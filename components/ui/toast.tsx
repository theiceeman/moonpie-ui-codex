"use client";

import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import {
  CheckCircle,
  CloseCircle,
  DangerCircle,
  InfoCircle,
} from "@solar-icons/react-perf/BoldDuotone";
import { type ReactNode, useCallback } from "react";
import ImageComponent from "@/components/image-component";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import styles from "./toast.module.css";

export type ToastVariant = "success" | "error" | "info";
type ToastSurface = "default" | "swap";
type ToastData = { thumbnail?: Readonly<{ src: string; alt?: string }> };
export type ToastOptions = {
  title: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
  id?: string;
  thumbnail?: ToastData["thumbnail"];
};

export function useToast() {
  const { add, close } = ToastPrimitive.useToastManager<ToastData>();
  const toast = useCallback(
    ({
      title,
      description,
      variant = "info",
      duration = 4000,
      id,
      thumbnail,
    }: ToastOptions) =>
      add({
        id,
        title,
        description,
        type: variant,
        timeout: duration,
        priority: "low",
        data: thumbnail ? { thumbnail } : undefined,
      }),
    [add],
  );
  return { toast, dismiss: close };
}

function ToastList({
  surface,
  active,
}: {
  surface: ToastSurface;
  active: boolean;
}) {
  const { t } = useLocale();
  const animation = useOptionalAnimationPreferences();
  const { toasts } = ToastPrimitive.useToastManager<ToastData>();
  if (!active) return null;
  return (
    <ToastPrimitive.Portal>
      <ToastPrimitive.Viewport
        aria-label={t("Notifications")}
        className={styles.viewport}
      >
        {toasts.map((toast) => {
          const StatusIcon =
            toast.type === "success"
              ? CheckCircle
              : toast.type === "error"
                ? DangerCircle
                : InfoCircle;
          return (
            <ToastPrimitive.Root
              className={styles.toast}
              data-launchpad-ui={animation ? true : undefined}
              data-motion-disabled={
                animation ? !animation.allowed("entrances") : undefined
              }
              data-swap-ui={surface === "swap" || undefined}
              key={toast.id}
              swipeDirection={["up"]}
              toast={toast}
            >
              <ToastPrimitive.Content className={styles.content}>
                {toast.data?.thumbnail ? (
                  <span className={styles.thumbnail}>
                    <ImageComponent
                      alt={toast.data.thumbnail.alt ?? ""}
                      height={38}
                      src={toast.data.thumbnail.src}
                      width={38}
                    />

                    <StatusIcon
                      aria-hidden="true"
                      className={`${styles.icon} ${styles.thumbnailStatus}`}
                      size={18}
                    />
                  </span>
                ) : (
                  <StatusIcon
                    aria-hidden="true"
                    className={styles.icon}
                    size={21}
                  />
                )}
                <div className={styles.copy}>
                  <ToastPrimitive.Title className={styles.title}>
                    {typeof toast.title === "string"
                      ? t(toast.title)
                      : toast.title}
                  </ToastPrimitive.Title>
                  {toast.description ? (
                    <ToastPrimitive.Description className={styles.description}>
                      {typeof toast.description === "string"
                        ? t(toast.description)
                        : toast.description}
                    </ToastPrimitive.Description>
                  ) : null}
                </div>
                <ToastPrimitive.Close
                  aria-label={t("Dismiss notification")}
                  className={styles.close}
                >
                  <CloseCircle aria-hidden="true" size={18} />
                </ToastPrimitive.Close>
              </ToastPrimitive.Content>
            </ToastPrimitive.Root>
          );
        })}
      </ToastPrimitive.Viewport>
    </ToastPrimitive.Portal>
  );
}

/** Mount once inside locale/theme/animation preferences around app content. */
export function ToastProvider({
  children,
  surface = "default",
  active = true,
}: {
  children: ReactNode;
  surface?: ToastSurface;
  active?: boolean;
}) {
  return (
    <ToastPrimitive.Provider limit={3} timeout={4000}>
      {children}
      <ToastList active={active} surface={surface} />
    </ToastPrimitive.Provider>
  );
}
