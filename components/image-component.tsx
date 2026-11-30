"use client";

import type { ComponentPropsWithoutRef, CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { legacyIpfsImageFallback } from "@/lib/ipfs-image";
import { cn } from "@/lib/utils";
import { MoonPieInactiveIcon } from "@/public/icons/moonpie-inactive";
import styles from "./image-component.module.css";

type ImageProps = Omit<
  ComponentPropsWithoutRef<"img">,
  "src" | "width" | "height"
> & {
  src?: string;
  width?: number;
  height?: number;
  fill?: boolean;
  critical?: boolean;
};

/** One reserved frame for pending, loaded and failed content images. */
export default function ImageComponent(props: ImageProps) {
  return (
    <ImageFrame
      key={JSON.stringify([
        props.src ?? "",
        props.srcSet ?? "",
        props.sizes ?? "",
      ])}
      {...props}
    />
  );
}

function ImageFrame({
  src,
  alt = "",
  width,
  height,
  fill = false,
  critical = false,
  className,
  style,
  loading,
  onLoad,
  onError,
  "aria-hidden": ariaHidden,
  ...imageProps
}: ImageProps) {
  const hasSource = Boolean(src || imageProps.srcSet);
  const [state, setState] = useState<"loading" | "loaded" | "failed">(
    hasSource ? "loading" : "failed",
  );
  const [usingFallback, setUsingFallback] = useState(false);
  const fallback = imageProps.srcSet ? undefined : legacyIpfsImageFallback(src);
  const imageSource = usingFallback ? fallback : src;
  const image = useRef<HTMLImageElement>(null);
  const preferences = useOptionalAnimationPreferences();
  useEffect(() => {
    const current = image.current;
    if (!current?.complete) return;
    if (current.naturalWidth > 0) setState("loaded");
    else if (fallback && !usingFallback) setUsingFallback(true);
    else setState("failed");
  }, [fallback, usingFallback]);
  const frameStyle = {
    "--media-width": fill ? "100%" : width ? `${width}px` : undefined,
    "--media-height": fill ? "100%" : height ? `${height}px` : undefined,
    ...style,
  } as CSSProperties;
  return (
    <span
      aria-busy={state === "loading" || undefined}
      aria-hidden={ariaHidden ?? (alt ? undefined : true)}
      aria-label={alt || undefined}
      className={cn(styles.frame, className)}
      data-image-frame=""
      data-image-state={state}
      data-motion-disabled={
        (preferences && !preferences.allowed("updates")) || undefined
      }
      data-page-pending={(critical && state === "loading") || undefined}
      role="img"
      style={frameStyle}
    >
      <span aria-hidden="true" className={styles.placeholder}>
        <MoonPieInactiveIcon />
      </span>
      {hasSource && state !== "failed" ? (
        <img
          {...imageProps}
          alt=""
          aria-hidden="true"
          className={styles.image}
          height={height}
          key={imageSource}
          loading={loading ?? (critical ? "eager" : "lazy")}
          onError={(event) => {
            if (event.currentTarget !== image.current) return;
            if (fallback && !usingFallback) {
              setState("loading");
              setUsingFallback(true);
              return;
            }
            setState("failed");
            onError?.(event);
          }}
          onLoad={(event) => {
            if (event.currentTarget !== image.current) return;
            setState(
              event.currentTarget.naturalWidth > 0 ? "loaded" : "failed",
            );
            onLoad?.(event);
          }}
          ref={image}
          src={imageSource}
          width={width}
        />
      ) : null}
    </span>
  );
}
