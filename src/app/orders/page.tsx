import { AppShell } from "@/components/shell/app-shell";
import { getShellContext } from "@/lib/shell-context";
import styles from "@/app/dashboard/dashboard.module.scss";

export default async function OrdersPage() {
  const { user, companyName } = await getShellContext();

  return (
    <AppShell
      title="Orders"
      userName={user.name || user.email}
      role={user.role}
      companyName={companyName}
    >
      <div className={styles.heading}>
        <h2>Orders</h2>
        <p>Track and fulfill customer orders for {companyName}</p>
      </div>

      <section className={styles.card}>
        <p className={styles.emptyValue}>No data yet</p>
        <p className={styles.cardHint}>
          Order management will be added in the next milestone.
        </p>
      </section>
    </AppShell>
  );
}
