import {
  AlertTriangle,
  Clock,
  DollarSign,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { getShellContext } from "@/lib/shell-context";
import styles from "@/app/dashboard/dashboard.module.scss";

const METRIC_CARDS = [
  {
    title: "Order Value",
    hint: "Total sales value for your company",
    icon: DollarSign,
  },
  {
    title: "Pending Orders",
    hint: "Orders awaiting fulfillment",
    icon: Clock,
  },
  {
    title: "Low Stock",
    hint: "Items below reorder threshold",
    icon: AlertTriangle,
  },
  {
    title: "Top Products",
    hint: "Best-selling SKUs",
    icon: TrendingUp,
  },
];

export default async function DashboardPage() {
  const { user, companyName } = await getShellContext();

  return (
    <AppShell
      title="Dashboard"
      userName={user.name || user.email}
      role={user.role}
      companyName={companyName}
    >
      <div className={styles.heading}>
        <h2>Overview</h2>
        <p>{companyName} operations summary</p>
      </div>

      <section className={styles.grid} aria-label="Key metrics">
        {METRIC_CARDS.map(({ title, hint, icon: Icon }) => (
          <article key={title} className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>{title}</h3>
              <Icon size={18} className={styles.cardIcon} aria-hidden="true" />
            </div>
            <p className={styles.emptyValue}>No data yet</p>
            <p className={styles.cardHint}>{hint}</p>
          </article>
        ))}
      </section>
    </AppShell>
  );
}
