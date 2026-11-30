"use client";

import { Magnifer } from "@solar-icons/react-perf/category/search/BoldDuotone";
import { CloseCircle } from "@solar-icons/react-perf/category/ui/BoldDuotone";
import { useLocale } from "@/components/layout/locale-provider";
import { Input, InputSurface } from "@/components/ui/input";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useCreatorPresentation } from "@/features/profile/creator-identity";
import { creatorPresentation } from "@/lib/creator-presentation";
import styles from "./token-community.module.css";

/** Same identity source as row presentation, including the edited sample account. */
export function useTokenWalletLabel() {
  const { account } = useLaunchpadDemo();
  const own = useCreatorPresentation(account ?? "");
  return (address: string | undefined) =>
    address
      ? account?.toLowerCase() === address.toLowerCase()
        ? own.label
        : creatorPresentation({ address, source: "public" }).label
      : "";
}

export function TokenWalletSearch({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const { t: tr } = useLocale();

  return (
    <InputSurface className={styles.walletSearch}>
      <Magnifer aria-hidden="true" />
      <Input
        aria-label={label}
        autoComplete="off"
        className={styles.walletSearchInput}
        maxLength={100}
        onChange={(event) => onChange(event.target.value)}
        placeholder={tr("Wallet address or trader")}
        type="search"
        value={value}
      />

      {value && (
        <button
          aria-label={tr("Clear {value0}", { value0: label.toLowerCase() })}
          className={styles.iconButton}
          onClick={() => onChange("")}
          type="button"
        >
          <CloseCircle aria-hidden="true" />
        </button>
      )}
    </InputSurface>
  );
}
