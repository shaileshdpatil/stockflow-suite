import Link from "next/link";
import { OrdersControls } from "@/components/orders/orders-controls";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/lib/auth-guard";
import { getOrdersPageData } from "@/lib/orders/queries";
import type { OrderStatus } from "@/models/Order";
import styles from "@/app/orders/orders.module.scss";

interface OrdersPageProps {
  searchParams: Promise<{
    search?: string;
    status?: string;
    warehouseId?: string;
    page?: string;
  }>;
}

function getStatusClass(status: OrderStatus): string {
  if (status === "APPROVED" || status === "PACKED") return styles.statusApproved;
  if (status === "DELIVERED") return styles.statusDelivered;
  if (status === "REJECTED" || status === "CANCELLED")
    return styles.statusRejected;
  return "";
}

export default async function OrdersPage({ searchParams }: OrdersPageProps) {
  const user = await requireRole("ADMIN", "SALES", "WAREHOUSE");
  const params = await searchParams;

  const search = params.search ?? "";
  const status = params.status ?? "";
  const warehouseId = params.warehouseId ?? "";
  const page = Math.max(Number.parseInt(params.page ?? "1", 10) || 1, 1);

  const data = await getOrdersPageData({
    companyId: user.companyId,
    search,
    status,
    warehouseId,
    page,
    pageSize: 20,
  });

  function buildPageHref(targetPage: number) {
    const qs = new URLSearchParams();
    if (search) qs.set("search", search);
    if (status) qs.set("status", status);
    if (warehouseId) qs.set("warehouseId", warehouseId);
    qs.set("page", String(targetPage));
    return `/orders?${qs.toString()}`;
  }

  return (
    <>
      <OrdersControls
        role={user.role}
        search={search}
        status={status}
        warehouseId={warehouseId}
        warehouses={data.warehouses}
        customers={data.customers}
        products={data.products}
      />

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Order #</th>
              <th>Customer</th>
              <th>Warehouse</th>
              <th>Units</th>
              <th>Total</th>
              <th>Status</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {data.items.length === 0 ? (
              <tr>
                <td colSpan={7} data-empty="true" className={styles.emptyRow}>
                  No orders match the current filters.
                </td>
              </tr>
            ) : (
              data.items.map((row) => (
                <tr key={row.id}>
                  <td data-label="Order #" data-primary="true">
                    <Link href={`/orders/${row.id}`} className={styles.orderLink}>
                      {row.orderNumber}
                    </Link>
                  </td>
                  <td data-label="Customer">
                    {row.customerName}{" "}
                    <span className="text-xs text-muted-foreground">
                      ({row.customerCode})
                    </span>
                  </td>
                  <td data-label="Warehouse">
                    {row.warehouseName} ({row.warehouseCode})
                  </td>
                  <td data-label="Units">{row.itemCount}</td>
                  <td data-label="Total">${row.total.toFixed(2)}</td>
                  <td data-label="Status">
                    <span
                      className={`${styles.statusBadge} ${getStatusClass(
                        row.status
                      )}`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td data-label="Created">
                    {new Date(row.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className={styles.pagination}>
        <span>
          Showing page {data.page} of {data.totalPages} ({data.totalCount} total
          orders)
        </span>
        <div className={styles.pageButtons}>
          {data.page > 1 ? (
            <Link href={buildPageHref(data.page - 1)}>
              <Button type="button" variant="outline" size="sm">
                Previous
              </Button>
            </Link>
          ) : (
            <Button type="button" variant="outline" size="sm" disabled>
              Previous
            </Button>
          )}
          {data.page < data.totalPages ? (
            <Link href={buildPageHref(data.page + 1)}>
              <Button type="button" variant="outline" size="sm">
                Next
              </Button>
            </Link>
          ) : (
            <Button type="button" variant="outline" size="sm" disabled>
              Next
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
