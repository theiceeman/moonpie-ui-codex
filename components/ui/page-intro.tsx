import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { LocalizedText } from "./localized-text";
import styles from "./page-intro.module.css";

/** The existing launch-page introduction, shared without its page layout. */
export function PageIntro({
  title,
  description,
  className,
}: {
  title: ReactNode;
  description: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(styles.intro, className)}>
      <h2>
        {typeof title === "string" ? <LocalizedText message={title} /> : title}
      </h2>
      <p>
        {typeof description === "string" ? (
          <LocalizedText message={description} />
        ) : (
          description
        )}
      </p>
    </div>
  );
}
