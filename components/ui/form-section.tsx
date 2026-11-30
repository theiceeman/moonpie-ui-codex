import { type ComponentProps, type ReactNode, useId } from "react";
import { LocalizedText } from "@/components/ui/localized-text";
import { cn } from "@/lib/utils";
import styles from "./form-section.module.css";

type FormSectionProps = Omit<
  ComponentProps<"section">,
  "title" | "children"
> & {
  title: ReactNode;
  description?: ReactNode;
  step?: number | string;
  optional?: boolean;
  actions?: ReactNode;
  children: ReactNode;
};

/** Shared form grouping; field state and validation remain with the form. */
export function FormSection({
  title,
  description,
  step,
  optional,
  actions,
  children,
  className,
  ...props
}: FormSectionProps) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <section
      aria-describedby={description ? descriptionId : undefined}
      aria-labelledby={titleId}
      className={cn(
        "min-w-0 rounded-(--radius-panel) border border-border bg-card p-4 text-card-foreground sm:p-6",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-wrap items-start gap-3">
        {step !== undefined && (
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 font-medium text-primary text-xs",
              styles.meta,
            )}
          >
            {step}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2
            className="font-heading font-medium text-sm leading-6 sm:text-base"
            id={titleId}
          >
            {title}
            {optional && (
              <span
                className={cn(
                  "ml-2 inline-block align-middle font-normal font-sans text-muted-foreground text-xs",
                  styles.meta,
                )}
              >
                <LocalizedText message="Optional" />
              </span>
            )}
          </h2>
          {description && (
            <p
              className={cn(
                "mt-1 text-muted-foreground text-sm leading-relaxed",
                styles.description,
              )}
              id={descriptionId}
            >
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        )}
      </div>
      <div className="mt-5 min-w-0">{children}</div>
    </section>
  );
}
