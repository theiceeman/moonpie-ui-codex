import { ArrowLeft } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import type { ComponentProps, ReactNode } from "react";
import Link from "@/components/layout/navigation-link";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

type PageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  backHref?: ComponentProps<typeof Link>["href"];
  backLabel?: string;
  actions?: ReactNode;
  className?: string;
};

/** A page title with optional navigation, supporting copy and trailing actions. */
export function PageHeader({
  title,
  description,
  backHref,
  backLabel = "Back",
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      {backHref !== undefined && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Link
                aria-label={backLabel}
                className={buttonVariants({ variant: "ghost", size: "icon" })}
                href={backHref}
              />
            }
          >
            <ArrowLeft aria-hidden="true" size={20} />
          </TooltipTrigger>
          <TooltipContent>{backLabel}</TooltipContent>
        </Tooltip>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="font-heading font-medium text-base text-foreground leading-snug">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-muted-foreground text-sm leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
