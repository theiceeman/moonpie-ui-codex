import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Tokens } from "@/constants";
import { ProfileLoading } from "@/features/profile/profile-loading";
import { ProfileWorkspace } from "@/features/profile/profile-workspace";
import { accountDisplay } from "@/lib/account-display";
import { findCreator } from "@/lib/record-identity";

export async function generateMetadata({
  params,
  searchParams,
}: PageProps<"/profile/[profileId]">) {
  const [{ profileId }, query] = await Promise.all([params, searchParams]);
  const profile = findCreator(Tokens, profileId);
  const address =
    profile?.address ??
    (query.preview === "local" && /^0x[0-9a-f]{40}$/i.test(profileId)
      ? profileId
      : undefined);
  return {
    title: address
      ? `${accountDisplay(address).label} | MoonPie`
      : "Creator not found | MoonPie",
  };
}

export default async function ProfilePage({
  params,
  searchParams,
}: PageProps<"/profile/[profileId]">) {
  const [{ profileId }, query] = await Promise.all([params, searchParams]);
  const profile = findCreator(Tokens, profileId);
  if (
    !profile &&
    !(query.preview === "local" && /^0x[0-9a-f]{40}$/i.test(profileId))
  )
    notFound();
  return (
    <Suspense fallback={<ProfileLoading />}>
      <ProfileWorkspace
        address={profile?.address ?? profileId}
        initialTokens={profile?.createdTokens}
        key={profileId.toLowerCase()}
      />
    </Suspense>
  );
}
