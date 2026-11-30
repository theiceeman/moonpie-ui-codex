"use client";

import type { ComponentProps } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { NavigationPending } from "@/components/layout/navigation-content";

/** Inline data updates keep the page interactive; only initial critical work blocks readiness. */
export function LoadingRegion({
  label,
  critical = false,
  children,
  ...props
}: ComponentProps<"div"> & { label: string; critical?: boolean }) {
  const { t } = useLocale();
  if (critical)
    return (
      <NavigationPending {...props} label={t(label)}>
        {children}
      </NavigationPending>
    );

  return (
    <div {...props} aria-busy="true">
      <output className="sr-only">{t(label)}</output>
      {children}
    </div>
  );
}

export function PageLoading(props: ComponentProps<"div"> & { label: string }) {
  return <LoadingRegion {...props} critical />;
}
