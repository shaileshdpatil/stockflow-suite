import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { OrderActionsPanel } from "@/components/orders/order-actions-panel";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/lib/auth-guard";
import { getOrderDetailData } from "@/lib/orders/queries";
import styles from "@/app/orders/orders.module.scss";

interface OrderDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function OrderDetailPage({ params }: OrderDetailPageProps) {
  const user = await requireRole("ADMIN", "SALES", "WAREHOUSE");
  const { id } = await params;

  const order = await getOrderDetailData(user.companyId, id);
  if (!order) {
    notFound();
  }

  return (
    <>
      <div className={styles.pageHeader}>
        <div>
          <h2>{order.orderNumber}</h2>
          <p>
            {order.customer.name} ({order.customer.code}) · {order.warehouse.name}{" "}
            ({order.warehouse.code})
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/orders">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft size={15} aria-hidden="true" />
              Back to Orders
            </Button>
          </Link>
        </div>
      </div>

      <OrderActionsPanel
        orderId={order.id}
        status={order.status}
        role={user.role}
      />

      <div className={styles.detailGrid}>
        <section className={styles.panelCard}>
          <h3>Order Items</h3>
          <dl className={styles.metaList}>
            <div>
              <dt>Status</dt>
              <dd>{order.status}</dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>${order.total.toFixed(2)}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{new Date(order.createdAt).toLocaleString()}</dd>
            </div>
          </dl>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Qty</th>
                  <th>Unit Price</th>
                  <th>Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.productId}>
                    <td data-label="SKU" className="font-semibold text-accent">
                      {item.sku}
                    </td>
                    <td data-label="Product" data-primary="true">
                      {item.name}
                    </td>
                    <td data-label="Qty">{item.qty}</td>
                    <td data-label="Unit Price">
                      ${item.unitPrice.toFixed(2)}
                    </td>
                    <td data-label="Subtotal">
                      ${(item.qty * item.unitPrice).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={styles.panelCard}>
          <h3>Timeline</h3>
          <ul className={styles.timeline}>
            {order.timeline.map((entry, idx) => (
              <li key={idx} className={styles.timelineItem}>
                <div className={styles.timelineTitle}>{entry.status}</div>
                <div className={styles.timelineMeta}>
                  {entry.who} · {new Date(entry.time).toLocaleString()}
                </div>
                {entry.note ? (
                  <div className={styles.timelineNote}>{entry.note}</div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
