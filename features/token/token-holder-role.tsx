import { Layers } from "@solar-icons/react-perf/category/tools/BoldDuotone";
import { Box } from "@solar-icons/react-perf/category/ui/BoldDuotone";
import { UserCircle } from "@solar-icons/react-perf/category/users/BoldDuotone";
import styles from "./token-holder-role.module.css";

export type TokenHolderRoleKind = "curve" | "pool" | "dev";

export function TokenHolderRoleAvatar({
  kind,
  size = 30,
}: {
  kind: TokenHolderRoleKind;
  size?: number;
}) {
  const Icon = kind === "dev" ? UserCircle : kind === "pool" ? Layers : Box;
  return (
    <span
      aria-hidden="true"
      className={styles.avatar}
      data-kind={kind}
      style={{ width: size, height: size }}
    >
      <Icon size={Math.round(size * 0.64)} />
    </span>
  );
}
