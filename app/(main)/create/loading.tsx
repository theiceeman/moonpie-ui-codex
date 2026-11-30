import Shell from "@/components/shell";
import styles from "@/features/create/create.module.css";
import { LaunchLoading } from "@/features/create/launch-loading";

export default function Loading() {
  return (
    <Shell className={styles.page}>
      <LaunchLoading />
    </Shell>
  );
}
