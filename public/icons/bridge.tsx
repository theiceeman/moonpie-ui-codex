import type { SVGProps } from "react";

/** A bridge silhouette, distinct from the two-arrow Swap action. */
export function BridgeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24" {...props}>
      <path d="M4 15h16v5H4z" fill="currentColor" opacity=".25" />
      <path
        d="M2 15h20M6 5v15M18 5v15M2 12c2 0 4-3 4-5 0 4 3 6 6 6s6-2 6-6c0 2 2 5 4 5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}
