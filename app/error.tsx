"use client";

import { useTransition } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { NavigationContent } from "@/components/layout/navigation-content";
import Link from "@/components/layout/navigation-link";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t: tr } = useLocale();

  const [pending, startTransition] = useTransition();
  return (
    <NavigationContent className="mx-auto flex min-h-[60svh] w-full max-w-xl flex-col items-center justify-center gap-5 px-6 py-12 text-center">
      <h1 className="font-heading text-2xl text-card-foreground">
        {tr("This page could not load")}
      </h1>
      <p className="text-muted-foreground">
        {tr("Try again, or return to Explore.")}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button
          aria-busy={pending || undefined}
          disabled={pending}
          onClick={() => startTransition(retry)}
        >
          {pending ? tr("Trying again…") : tr("Try again")}
        </Button>
        <Button render={<Link href="/" />} variant="outline">
          {tr("Explore tokens")}
        </Button>
      </div>
    </NavigationContent>
  );
}
