import Link from "@/components/layout/navigation-link";
import Shell from "@/components/shell";
import { buttonVariants } from "@/components/ui/button";
import { LocalizedText } from "@/components/ui/localized-text";

export default function RecordNotFound({
  kind,
}: {
  kind: "Token" | "Creator";
}) {
  return (
    <Shell as="main" className="mx-auto mb-24 max-w-3xl gap-6 px-5 py-10">
      <h1 className="font-heading text-3xl text-card-foreground">
        {kind}
        <LocalizedText message=" not found" />
      </h1>
      <p className="max-w-prose text-muted-foreground leading-relaxed">
        <LocalizedText message="This " />
        {kind.toLowerCase()}
        <LocalizedText message=" is not available in the current token records." />
      </p>
      <div className="flex flex-wrap gap-3">
        <Link className={buttonVariants()} href="/">
          <LocalizedText message="Explore tokens" />
        </Link>
      </div>
    </Shell>
  );
}
