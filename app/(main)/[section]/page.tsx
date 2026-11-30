import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PRODUCT_LINKS } from "@/constants/links";
import InfoPage, {
  type InformationPage,
  informationPages,
} from "@/features/navigation/info-page";

// This route is an explicit information-page allowlist, not user-created content.
// Reject unknown sections before a loading boundary can start a streamed200 response.
export const dynamicParams = false;

function isInformationPage(section: string): section is InformationPage {
  return Object.hasOwn(informationPages, section);
}

export function generateStaticParams() {
  return Object.keys(informationPages)
    .filter((section) => section !== "reward")
    .map((section) => ({ section }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[section]">): Promise<Metadata> {
  const { section } = await params;
  return {
    title: isInformationPage(section)
      ? `${informationPages[section].title} | MoonPie`
      : "Page not found | MoonPie",
  };
}

export default async function InformationRoute({
  params,
}: PageProps<"/[section]">) {
  const { section } = await params;
  if (section === "leaderboard") redirect("/reward#leaderboard");
  if (!isInformationPage(section)) notFound();
  if (section === "terms") redirect(PRODUCT_LINKS.terms);
  if (section === "feedback") redirect(PRODUCT_LINKS.feedback);
  return <InfoPage section={section} />;
}
