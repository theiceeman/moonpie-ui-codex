"use client";

import { type ReactNode, useCallback, useState } from "react";
import { ProductOnboarding } from "@/features/onboarding/product-onboarding";
import { PrivacyProvider } from "@/features/privacy/privacy-provider";

/** Sequence first-visit guidance and privacy without stacking their overlays. */
export function ProductExperience({ children }: { children: ReactNode }) {
  const [welcomeReady, setWelcomeReady] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const ready = useCallback(() => setWelcomeReady(true), []);
  return (
    <PrivacyProvider defer={!welcomeReady || welcomeOpen}>
      {children}
      <ProductOnboarding onOpenChange={setWelcomeOpen} onReady={ready} />
    </PrivacyProvider>
  );
}
