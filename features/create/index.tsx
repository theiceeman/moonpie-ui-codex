import { Suspense } from "react";
import Shell from "@/components/shell";
import { Entrance } from "@/components/ui/entrance";
import { PageIntro } from "@/components/ui/page-intro";
import styles from "./create.module.css";
import { LaunchLoading } from "./launch-loading";
import { LaunchTabs } from "./launch-tabs";

export default function CreateToken() {
  return (
    <Shell className={styles.page}>
      <Suspense fallback={<LaunchLoading />}>
        <Entrance>
          <PageIntro
            description="Choose a chain, give your token its identity, and make it yours. Review every detail before you launch."
            title="Bring your token to life."
          />

          <LaunchTabs />
        </Entrance>
      </Suspense>
    </Shell>
  );
}
