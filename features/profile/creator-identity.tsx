"use client";

import type { ComponentProps } from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import { creatorPresentation } from "@/lib/creator-presentation";
import { generateWalletAvatar } from "@/lib/generate-avatar";
import { tokenCreatorHref } from "@/lib/record-identity";
import { useProfileIdentity } from "./use-profile-identity";

export function useCreatorPresentation(
  address: string,
  trustedDisplayName?: string,
) {
  const demo = useLaunchpadDemo();
  const wallet = useWallet();
  const sameAccount = demo.account?.toLowerCase() === address.toLowerCase();
  const source = sameAccount ? (wallet.address ? "wallet" : "demo") : "public";
  const saved = useProfileIdentity(address, source);
  const identity = creatorPresentation({
    address,
    source,
    trustedDisplayName: trustedDisplayName ?? saved?.displayName,
  });
  return {
    ...identity,
    avatar: saved?.avatar ?? generateWalletAvatar(identity.avatarSeed),
  };
}

/** Noninteractive actor label, safe inside an existing token/activity link. */
export function CreatorName({
  address,
  className,
  trustedDisplayName,
}: {
  address: string;
  className?: string;
  trustedDisplayName?: string;
}) {
  const identity = useCreatorPresentation(address, trustedDisplayName);
  return (
    <Tooltip>
      <TooltipTrigger className={className} render={<span />}>
        {identity.label}
      </TooltipTrigger>
      <TooltipContent sideOffset={7}>{identity.shortAddress}</TooltipContent>
    </Tooltip>
  );
}

export function CreatorLink({
  token,
  className,
  labelClassName,
  avatarClassName,
  avatarSize = 18,
}: {
  token: Pick<Token, "id" | "owner" | "name" | "testnet">;
  className?: string;
  labelClassName?: string;
  avatarClassName?: ComponentProps<"img">["className"];
  avatarSize?: number;
}) {
  const { t } = useLocale();
  const identity = useCreatorPresentation(
    token.owner,
    token.testnet?.creatorName,
  );
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={`${t("Creator of")} ${token.name}: ${identity.label}`}
        className={className}
        render={<Link href={tokenCreatorHref(token)} />}
      >
        <ImageComponent
          alt=""
          className={avatarClassName}
          height={avatarSize}
          src={token.testnet?.creatorImage ?? identity.avatar}
          width={avatarSize}
        />

        <span className={labelClassName}>{identity.label}</span>
      </TooltipTrigger>
      <TooltipContent sideOffset={7}>{identity.shortAddress}</TooltipContent>
    </Tooltip>
  );
}
