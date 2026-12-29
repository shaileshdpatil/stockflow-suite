import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getStockHistoryPageData } from "@/lib/inventory/queries";
import { getShellContext } from "@/lib/shell-context";
import styles from "@/app/inventory/inventory.module.scss";

interface StockHistoryPageProps {
  searchParams: Promise<{
    warehouseId?: string;
    page?: string;
  }>;
}

export default async function StockHistoryPage({
  searchParams,
}: StockHistoryPageProps) {
  const { user, companyName } = await getShellContext();
  const params = await searchParams;

  const warehouseId = params.warehouseId ?? "";
  const page = Math.max(Number.parseInt(params.page ?? "1", 10) || 1, 1);

  const data = await getStockHistoryPageData({
    companyId: user.companyId,
    warehouseId,
    page,
    pageSize: 25,
  });

  function buildPageHref(targetPage: number) {
    const qs = new URLSearchParams();
    if (warehouseId) qs.set("warehouseId", warehouseId);
    qs.set("page", String(targetPage));
    return `/inventory/history?${qs.toString()}`;
  }

  return (
    <>
      <div className={styles.pageHeader}>
        <div>
          <h2>Stock History</h2>
          <p>Audit log of every stock change for {companyName}</p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/inventory">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft size={15} aria-hidden="true" />
              Back to Inventory
            </Button>
          </Link>
        </div>
      </div>

      <form method="GET" action="/inventory/history" className={styles.filtersBar}>
        <select
          name="warehouseId"
          aria-label="Filter history by warehouse"
          defaultValue={warehouseId}
          className={styles.selectInput}
        >
          <option value="">All warehouses</option>
          {data.warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({w.code})
            </option>
          ))}
        </select>
        <Button type="submit" size="sm">
          Apply Filter
        </Button>
      </form>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>Product</th>
              <th>Warehouse</th>
              <th>Units</th>
              <th>Why</th>
            </tr>
          </thead>
          <tbody>
            {data.items.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  data-empty="true"
                  className={styles.emptyRow}
                >
                  No stock history records found.
                </td>
              </tr>
            ) : (
              data.items.map((row) => (
                <tr key={row.id}>
                  <td data-label="When">
                    {new Date(row.when).toLocaleString()}
                  </td>
                  <td data-label="Who">{row.who}</td>
                  <td data-label="Product" data-primary="true">
                    <span className={styles.skuCell}>{row.productSku}</span>{" "}
                    {row.productName}
                  </td>
                  <td data-label="Warehouse">
                    {row.warehouseName} ({row.warehouseCode})
                  </td>
                  <td data-label="Units">
                    <span
                      className={
                        row.units >= 0
                          ? styles.positiveUnits
                          : styles.negativeUnits
                      }
                    >
                      {row.units >= 0 ? `+${row.units}` : row.units}
                    </span>
                  </td>
                  <td data-label="Why">{row.why}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className={styles.pagination}>
        <span>
          Showing page {data.page} of {data.totalPages} ({data.totalCount} total
          entries)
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
