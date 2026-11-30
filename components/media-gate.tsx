"use client";

import type { ReactNode } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";

type Props = {
  query: Parameters<typeof useMediaQuery>[0];
  fallback?: ReactNode;
  children: ReactNode;
};

export default function MediaGate({ query, fallback = null, children }: Props) {
  const matches = useMediaQuery(query);
  return matches ? children : fallback;
}
