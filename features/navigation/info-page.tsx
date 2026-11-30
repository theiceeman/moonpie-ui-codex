import Link from "@/components/layout/navigation-link";
import Shell from "@/components/shell";
import { buttonVariants } from "@/components/ui/button";
import { LocalizedText } from "@/components/ui/localized-text";
import {
  NavigationItems,
  SecondaryNavigationItems,
} from "@/constants/navigation";

export const informationPages = {
  leaderboard: {
    title: "Creator Reward",
    description:
      "Trading rewards, referrals and the community leaderboard share one Creator Reward page.",
  },
  reward: {
    title: "Creator Reward",
    description:
      "Trading rewards, referrals and the community leaderboard share one Creator Reward page.",
  },
  documentation: {
    title: "Documentation",
    description:
      "Read MoonPie's official documentation for getting started, launching tokens, trading, and using the platform.",
  },
  feedback: {
    title: "Feedback",
    description:
      "Share feedback through MoonPie's official community channels. Include the page and what you expected to happen.",
  },
  terms: {
    title: "Terms of use",
    description:
      "Approved terms of use have not been published in this preview. No legal terms are presented for acceptance here.",
  },
  "how-it-works": {
    title: "How does it work?",
    description:
      "Explore tokens, inspect their details, connect an installed wallet, or prepare a token launch for review. Token launches and trades are pending integration.",
  },
  menu: {
    title: "Menu",
    description: "Find launchpad pages, help, and MoonPie community links.",
  },
} as const;

export type InformationPage = keyof typeof informationPages;

export default function InfoPage({ section }: { section: InformationPage }) {
  const page = informationPages[section];
  const links =
    section === "menu"
      ? [...NavigationItems, ...SecondaryNavigationItems]
      : section === "documentation"
        ? SecondaryNavigationItems.filter(
            (item) => item.path === "https://docs.moonpie.fun",
          )
        : section === "feedback"
          ? SecondaryNavigationItems.filter((item) =>
              ["Telegram", "X (Twitter)"].includes(item.title),
            )
          : [];
  return (
    <Shell as="main" className="mx-auto mb-24 max-w-3xl gap-6 px-5 py-10">
      <h1
        className="font-heading text-3xl text-card-foreground"
        id={`info-${section}-title`}
      >
        <LocalizedText message={page.title} />
      </h1>
      <p className="max-w-prose text-muted-foreground leading-relaxed">
        <LocalizedText message={page.description} />
      </p>
      {section === "how-it-works" && (
        <ol className="list-decimal space-y-3 pl-5 text-foreground">
          <li>
            <LocalizedText message="Explore tokens. Search by name, ticker, or creator address and narrow the sample list with filters." />
          </li>
          <li>
            <LocalizedText message="Prepare your token. Add a name, ticker, image, and optional description and social links." />
          </li>
          <li>
            <LocalizedText message="Review the details. Check your inputs and chosen launch type. No token is created by this review." />
          </li>
        </ol>
      )}
      {links.length > 0 && (
        <nav
          aria-labelledby={`info-${section}-title`}
          className="grid gap-2 sm:grid-cols-2"
        >
          {links
            .filter((item) => item.path !== `/assets/${section}`)
            .map((item) => (
              <Link
                className="rounded-xl border p-4 text-foreground hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
                href={item.path}
                key={item.title}
                rel={
                  /^https?:/.test(item.path) || item.opensNewTab
                    ? "noopener noreferrer"
                    : undefined
                }
                target={
                  /^https?:/.test(item.path) || item.opensNewTab
                    ? "_blank"
                    : undefined
                }
              >
                <LocalizedText message={item.title} />
                {/^https?:/.test(item.path) || item.opensNewTab ? (
                  <LocalizedText message=" (opens in a new tab)" />
                ) : (
                  ""
                )}
              </Link>
            ))}
        </nav>
      )}
      <div className="flex flex-wrap gap-3">
        <Link className={buttonVariants()} href="/">
          <LocalizedText message="Explore tokens" />
        </Link>
        <Link
          className={buttonVariants({ variant: "outline" })}
          href={section === "documentation" ? "/how-it-works" : "/create"}
        >
          <LocalizedText
            message={
              section === "documentation" ? "How it works" : "Prepare a token"
            }
          />
        </Link>
      </div>
    </Shell>
  );
}
