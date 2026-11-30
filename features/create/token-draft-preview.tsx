"use client";

import { Gallery } from "@solar-icons/react-perf/BoldDuotone";
import { useEffect, useState } from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import type { TokenChain } from "@/constants/types";
import { TokenChainIcon } from "@/features/explore/token-chain-badge";
import { TOKEN_CHAINS } from "@/lib/token-chains";
import styles from "./create.module.css";

export function TokenDraftPreview({
  name,
  symbol,
  description,
  image,
  chain,
}: {
  name?: string;
  symbol?: string;
  description?: string;
  image?: File | null;
  chain: TokenChain;
}) {
  const { t: tr } = useLocale();

  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!image) {
      setPreview(undefined);
      return;
    }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  return (
    <section aria-label={tr("Token preview")} className={styles.preview}>
      <div className={styles.previewLabel}>
        <span>{tr("Token preview")}</span>
        <TokenChainIcon chain={chain} size={22} />
      </div>
      <div className={styles.previewIdentity}>
        <span className={styles.previewImage}>
          {preview ? (
            <ImageComponent alt={tr("Your token artwork")} fill src={preview} />
          ) : (
            <Gallery aria-hidden="true" size={28} />
          )}
        </span>
        <div className={styles.previewName}>
          <strong>{name?.trim() || tr("Your token name")}</strong>
          <span>${symbol?.trim() || tr("TICKER")}</span>
        </div>
      </div>
      <p className={styles.previewDescription}>
        {description?.trim() ||
          tr("Your token’s story starts on {value0}.", {
            value0: TOKEN_CHAINS[chain].name,
          })}
      </p>
    </section>
  );
}
