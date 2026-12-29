import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  DollarSign,
  TrendingUp,
} from "lucide-react";
import { getDashboardMetrics } from "@/lib/dashboard/queries";
import { requireRole } from "@/lib/auth-guard";
import { connectDB } from "@/lib/db";
import { Company } from "@/models/Company";
import styles from "@/app/dashboard/dashboard.module.scss";

export default async function DashboardPage() {
  const user = await requireRole("ADMIN", "SALES", "WAREHOUSE");

  await connectDB();
  const [company, metrics] = await Promise.all([
    Company.findById(user.companyId).select("name").lean(),
    getDashboardMetrics(user.companyId),
  ]);
  const companyName = company?.name ?? "Company";

  const formattedOrderValue = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(metrics.totalOrderValue);

  return (
    <>
      <div className={styles.heading}>
        <h2>Overview</h2>
        <p>{companyName} live operations summary</p>
      </div>

      <section className={styles.grid} aria-label="Key metrics">
        <Link href="/orders" className={styles.cardLink}>
          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>Total Order Value</h3>
              <DollarSign
                size={18}
                className={styles.cardIcon}
                aria-hidden="true"
              />
            </div>
            <p className={styles.metricValue}>
              {metrics.confirmedOrderCount === 0
                ? "No data yet"
                : formattedOrderValue}
            </p>
            <p className={styles.cardHint}>
              Sum of APPROVED, PACKED, DISPATCHED, and DELIVERED orders (
              {metrics.confirmedOrderCount} orders).
            </p>
            <span className={styles.cardCta}>
              View orders <ArrowRight size={13} aria-hidden="true" />
            </span>
          </article>
        </Link>

        <Link href="/orders?status=SUBMITTED" className={styles.cardLink}>
          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>Pending Orders</h3>
              <Clock size={18} className={styles.cardIcon} aria-hidden="true" />
            </div>
            <p className={styles.metricValue}>{metrics.pendingOrdersCount}</p>
            <p className={styles.cardHint}>
              Orders in SUBMITTED, APPROVED, or PACKED status awaiting
              approval or dispatch.
            </p>
            <span className={styles.cardCta}>
              View pending <ArrowRight size={13} aria-hidden="true" />
            </span>
          </article>
        </Link>

        <Link href="/inventory?stockFilter=low" className={styles.cardLink}>
          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>Low Stock Products</h3>
              <AlertTriangle
                size={18}
                className={styles.cardIcon}
                aria-hidden="true"
              />
            </div>
            <p className={styles.metricValue}>{metrics.lowStockCount}</p>
            <p className={styles.cardHint}>
              Active products where total available stock (onHand - reserved) is
              at or below reorder level.
            </p>
            <span className={styles.cardCta}>
              View low stock <ArrowRight size={13} aria-hidden="true" />
            </span>
          </article>
        </Link>

        <Link href="/inventory" className={styles.cardLink}>
          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>Top Products</h3>
              <TrendingUp
                size={18}
                className={styles.cardIcon}
                aria-hidden="true"
              />
            </div>
            <p className={styles.metricValue}>
              {metrics.topProducts.length === 0
                ? "No data yet"
                : metrics.topProducts[0].sku}
            </p>
            <p className={styles.cardHint}>
              Ranked by units sold across APPROVED, PACKED, DISPATCHED, and
              DELIVERED orders.
            </p>
            <span className={styles.cardCta}>
              Browse inventory <ArrowRight size={13} aria-hidden="true" />
            </span>
          </article>
        </Link>
      </section>

      <section className={styles.panelCard} aria-label="Top products">
        <div className={styles.panelHeader}>
          <div>
            <h3>Top Products</h3>
            <p>
              Calculated from APPROVED, PACKED, DISPATCHED, and DELIVERED orders
            </p>
          </div>
          <Link href="/inventory" className={styles.cardCta}>
            All products <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        {metrics.topProducts.length === 0 ? (
          <p className={styles.emptyValue}>No data yet</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Units Sold</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {metrics.topProducts.map((item) => (
                  <tr key={item.productId}>
                    <td data-label="SKU">
                      <Link
                        href={`/inventory?search=${encodeURIComponent(item.sku)}`}
                        className={styles.skuLink}
                      >
                        {item.sku}
                      </Link>
                    </td>
                    <td data-label="Product" data-primary="true">
                      {item.name}
                    </td>
                    <td data-label="Units Sold">{item.unitsSold}</td>
                    <td data-label="Revenue">${item.revenue.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
