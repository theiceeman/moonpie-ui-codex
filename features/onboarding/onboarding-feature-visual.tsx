"use client";

import { AltArrowRight, Moon, Sun } from "@solar-icons/react-perf/BoldDuotone";
import Image from "next/image";
import { useLocale } from "@/components/layout/locale-provider";
import { BRIDGE_DESTINATION, BRIDGE_SOURCES } from "@/lib/bridge-networks";
import styles from "./product-onboarding.module.css";

/** A route illustration, with real brand assets and no invented wallet or quote. */
function BridgeVisual({ label }: { label: string }) {
  const { t } = useLocale();
  return (
    <figure aria-label={label} className={styles.bridgeVisual}>
      <svg
        aria-hidden="true"
        className={styles.bridgePaths}
        fill="none"
        preserveAspectRatio="none"
        viewBox="0 0 680 280"
      >
        <path className={styles.bridgeRouteGlow} d="M190 140H490" />
        <path className={styles.bridgeRouteLine} d="M190 140H490" />
        <circle className={styles.bridgeOrbit} cx="340" cy="140" r="73" />
        <circle className={styles.bridgeOrbitOuter} cx="340" cy="140" r="102" />
      </svg>
      <div className={`${styles.bridgeCard} ${styles.bridgeSources}`}>
        <p className={styles.bridgeKicker}>{t("Supported networks")}</p>
        <div className={styles.bridgeNetworkGrid}>
          {BRIDGE_SOURCES.map((network) => (
            <span
              className={styles.bridgeNetwork}
              data-network={network.id}
              data-wordmark={network.id === "bitlayer" || undefined}
              key={network.id}
            >
              <Image
                alt=""
                className={styles.bridgeNetworkIcon}
                height={24}
                src={network.icon}
                unoptimized
                width={network.id === "bitlayer" ? 68 : 24}
              />

              {network.id !== "bitlayer" && <span>{network.name}</span>}
            </span>
          ))}
        </div>
        <div aria-hidden="true" className={styles.bridgeTokens}>
          <Image
            alt=""
            height={20}
            src="/assets/bridge/tokens/usdc.svg"
            unoptimized
            width={20}
          />

          <Image
            alt=""
            height={20}
            src="/assets/bridge/tokens/usdt.svg"
            unoptimized
            width={20}
          />

          <Image
            alt=""
            height={20}
            src="/assets/bridge/tokens/btc.png"
            unoptimized
            width={20}
          />
        </div>
      </div>
      <div aria-hidden="true" className={styles.bridgeCenter}>
        <span className={styles.bridgeEmblem}>
          <Image
            alt=""
            height={54}
            src="/assets/bridge/bridge-emblem.svg"
            unoptimized
            width={63}
          />
        </span>
        <span>MoonPie Bridge</span>
      </div>
      <div className={`${styles.bridgeCard} ${styles.bridgeDestination}`}>
        <p className={styles.bridgeKicker}>{t("Destination")}</p>
        <span className={styles.bridgeDestinationBrand}>
          <Image
            alt={BRIDGE_DESTINATION.name}
            height={42}
            src={BRIDGE_DESTINATION.icon}
            unoptimized
            width={150}
          />
        </span>
        <div className={styles.bridgeRoutePreview}>
          <span aria-hidden="true" className={styles.bridgePreviewMark} />
          {t("Route preview")}
          <AltArrowRight aria-hidden="true" size={14} />
        </div>
      </div>
    </figure>
  );
}

function ThemeVisual({ label }: { label: string }) {
  const { t } = useLocale();
  return (
    <figure aria-label={label} className={styles.themeComparison}>
      <div className={`${styles.themePane} ${styles.themeLight}`}>
        <span className={styles.themeLabel}>
          <Sun aria-hidden="true" size={15} /> {t("Light")}
        </span>
        <span className={styles.themeCard}>
          <Image
            alt=""
            fill
            sizes="(max-width: 767px) calc(100vw - 108px), 315px"
            src="/assets/onboarding/theme-light.webp"
            unoptimized
          />
        </span>
      </div>
      <div className={`${styles.themePane} ${styles.themeDark}`}>
        <span className={styles.themeLabel}>
          <Moon aria-hidden="true" size={15} /> {t("Dark")}
        </span>
        <span className={styles.themeCard}>
          <Image
            alt=""
            fill
            sizes="(max-width: 767px) calc(100vw - 108px), 315px"
            src="/assets/onboarding/theme-dark.webp"
            unoptimized
          />
        </span>
      </div>
      <span aria-hidden="true" className={styles.themeDivider} />
    </figure>
  );
}

export function OnboardingFeatureVisual({
  id,
  alt,
}: {
  id: string;
  alt: string;
}) {
  const { t } = useLocale();
  return (
    <div className={styles.screenshot} data-feature={id}>
      {id === "bridge" ? (
        <BridgeVisual label={t(alt)} />
      ) : id === "settings" ? (
        <ThemeVisual label={t(alt)} />
      ) : (
        <>
          <Image
            alt={t(alt)}
            className={styles.lightShot}
            fill
            sizes="(max-width: 767px) calc(100vw - 40px), 682px"
            src={`/assets/onboarding/${id}-light.webp`}
            unoptimized
          />

          <Image
            alt={t(alt)}
            className={styles.darkShot}
            fill
            sizes="(max-width: 767px) calc(100vw - 40px), 682px"
            src={`/assets/onboarding/${id}-dark.webp`}
            unoptimized
          />
        </>
      )}
    </div>
  );
}
