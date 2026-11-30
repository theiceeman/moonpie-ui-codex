"use client";

import { useLocale } from "@/components/layout/locale-provider";

/** Translate server-rendered static copy without adding a DOM wrapper. */
export function LocalizedText({ message }: { message: string }) {
  const { t } = useLocale();
  return t(message);
}
