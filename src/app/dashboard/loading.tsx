import styles from "@/app/dashboard/dashboard.module.scss";

export default function DashboardLoading() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard">
      <div className={styles.heading}>
        <h2>Overview</h2>
        <p>Loading live company metrics...</p>
      </div>

      <div className={styles.grid}>
        <div className={styles.skeletonCard} />
        <div className={styles.skeletonCard} />
        <div className={styles.skeletonCard} />
        <div className={styles.skeletonCard} />
      </div>

      <div className={styles.skeletonPanel} />
    </div>
  );
}
