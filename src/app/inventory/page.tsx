import { AppShell } from "@/components/shell/app-shell";
import { getShellContext } from "@/lib/shell-context";
import styles from "@/app/dashboard/dashboard.module.scss";

export default async function InventoryPage() {
  const { user, companyName } = await getShellContext();

  return (
    <AppShell
      title="Inventory"
      userName={user.name || user.email}
      role={user.role}
      companyName={companyName}
    >
      <div className={styles.heading}>
        <h2>Inventory</h2>
        <p>Manage products, SKUs, and stock levels for {companyName}</p>
      </div>

      <section className={styles.card}>
        <p className={styles.emptyValue}>No data yet</p>
        <p className={styles.cardHint}>
          Inventory management will be added in the next milestone.
        </p>
      </section>
    </AppShell>
  );
}
