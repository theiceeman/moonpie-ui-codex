"use client";

import { useEffect } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { Button } from "@/components/ui/button";

/** Keep the shared product shell; an unverified route must not open a fixture. */
export function TokenDataUnavailable({ onRetry }: { onRetry?: () => void }) {
  const { t: tr } = useLocale();
  const pageTitle = `${tr("Token")} | MoonPie`;
  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);
  return (
    <section className="mx-auto my-16 max-w-lg px-6 text-center">
      <h1 className="font-semibold text-card-foreground text-xl">
        {tr("Token data is unavailable")}
      </h1>
      <p className="mt-3 text-muted-foreground text-sm">
        {tr(
          onRetry
            ? "Try again, or return to Explore."
            : "This token has not been verified for the selected environment.",
        )}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <Button onClick={onRetry} size="sm">
            {tr("Try again")}
          </Button>
        )}
        <Link
          className="inline-block rounded-full bg-accent px-5 py-2 text-sm hover:text-primary"
          href="/"
        >
          {tr("Explore tokens")}
        </Link>
      </div>
    </section>
  );
}
