import { LoadingRegion, PageLoading } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { TokenChartLoading } from "./token-chart-loading";
import styles from "./token-loading.module.css";

export function TokenTradeLoading({
  critical = false,
}: {
  critical?: boolean;
}) {
  return (
    <LoadingRegion
      className={styles.card}
      critical={critical}
      label="Loading trading controls"
    >
      <Skeleton className={styles.title} />
      <Skeleton className={styles.tabs} />
      <Skeleton className={styles.amount} />
      <div className={styles.row}>
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </div>
      <Skeleton className={styles.button} />
    </LoadingRegion>
  );
}

export function TokenTableLoadingRows({
  columns,
}: {
  columns: readonly string[];
}) {
  return [0, 1, 2].map((row) => (
    <tr key={row}>
      {columns.map((column) => (
        <td key={column}>
          <Skeleton className={styles.cell} />
        </td>
      ))}
    </tr>
  ));
}

export function TokenLoading() {
  return (
    <PageLoading className={styles.page} label="Loading token details">
      <div className={styles.workspace}>
        <div className={styles.main}>
          <div className={`${styles.card} ${styles.overview}`}>
            <div className={styles.identity}>
              <Skeleton className={styles.art} media />
              <div className={styles.lines}>
                <Skeleton className={styles.title} />
                <Skeleton className={styles.subtitle} />
              </div>
              <Skeleton className={styles.action} />
            </div>
            <Skeleton className={styles.price} />
            <div className={styles.metrics}>
              {[0, 1, 2, 3].map((key) => (
                <div key={key}>
                  <Skeleton />
                  <Skeleton />
                </div>
              ))}
            </div>
          </div>
          <div className={`${styles.card} ${styles.chart}`}>
            <div className={styles.chartToolbar}>
              <Skeleton className={styles.tabs} />
              <Skeleton className={styles.action} />
            </div>
            <div className={styles.plot}>
              <TokenChartLoading />
            </div>
          </div>
          <div className={`${styles.card} ${styles.activity}`}>
            <Skeleton className={styles.activityTabs} />
            <div className={styles.table}>
              {[0, 1, 2, 3, 4].map((key) => (
                <div className={styles.tableRow} key={key}>
                  <Skeleton className={styles.avatar} />
                  <Skeleton />
                  <Skeleton />
                  <Skeleton />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className={styles.side}>
          <div className={styles.desktop}>
            <TokenTradeLoading />
          </div>
          <div className={styles.card}>
            <Skeleton className={styles.title} />
            <Skeleton className={styles.price} />
            <Skeleton className={styles.subtitle} />
          </div>
          <div className={styles.card}>
            <Skeleton className={styles.title} />
            <Skeleton className={styles.subtitle} />
            <Skeleton className={styles.tabs} />
          </div>
        </div>
      </div>
    </PageLoading>
  );
}
