import Link from "next/link";
import { InventoryControls } from "@/components/inventory/inventory-controls";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/lib/auth-guard";
import { getInventoryPageData } from "@/lib/inventory/queries";
import styles from "@/app/inventory/inventory.module.scss";

interface InventoryPageProps {
  searchParams: Promise<{
    search?: string;
    warehouseId?: string;
    stockFilter?: string;
    page?: string;
  }>;
}

export default async function InventoryPage({
  searchParams,
}: InventoryPageProps) {
  const user = await requireRole("ADMIN", "SALES", "WAREHOUSE");
  const params = await searchParams;

  const search = params.search ?? "";
  const warehouseId = params.warehouseId ?? "";
  const stockFilter =
    params.stockFilter === "low" || params.stockFilter === "out"
      ? params.stockFilter
      : "all";
  const page = Math.max(Number.parseInt(params.page ?? "1", 10) || 1, 1);

  const data = await getInventoryPageData({
    companyId: user.companyId,
    search,
    warehouseId,
    stockFilter,
    page,
    pageSize: 20,
  });

  const canWrite = user.role === "ADMIN" || user.role === "WAREHOUSE";

  const visibleWarehouses = warehouseId
    ? data.warehouses.filter((w) => w.id === warehouseId)
    : data.warehouses;

  function buildPageHref(targetPage: number) {
    const qs = new URLSearchParams();
    if (search) qs.set("search", search);
    if (warehouseId) qs.set("warehouseId", warehouseId);
    if (stockFilter !== "all") qs.set("stockFilter", stockFilter);
    qs.set("page", String(targetPage));
    return `/inventory?${qs.toString()}`;
  }

  return (
    <>
      <InventoryControls
        canWrite={canWrite}
        search={search}
        warehouseId={warehouseId}
        stockFilter={stockFilter}
        warehouses={data.warehouses}
        products={data.items.map((item) => ({
          id: item.id,
          sku: item.sku,
          name: item.name,
        }))}
      />

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>SKU</th>
              <th>Product</th>
              <th>Price</th>
              <th>Reorder</th>
              {visibleWarehouses.map((wh) => (
                <th key={wh.id}>
                  {wh.name} ({wh.code})
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.items.length === 0 ? (
              <tr>
                <td
                  colSpan={4 + visibleWarehouses.length}
                  data-empty="true"
                  className={styles.emptyRow}
                >
                  No products match the current filters.
                </td>
              </tr>
            ) : (
              data.items.map((row) => (
                <tr key={row.id}>
                  <td data-label="SKU" className={styles.skuCell}>
                    {row.sku}
                  </td>
                  <td data-label="Product" data-primary="true">
                    {row.name}
                  </td>
                  <td data-label="Price">${row.price.toFixed(2)}</td>
                  <td data-label="Reorder">{row.reorderLevel}</td>
                  {row.warehouses.map((cell) => {
                    const isLow = cell.available <= row.reorderLevel;
                    return (
                      <td
                        key={cell.warehouseId}
                        data-label={`${cell.warehouseName} (${cell.warehouseCode})`}
                      >
                        <div className={styles.whCell}>
                          <span
                            className={`${styles.availText} ${
                              isLow ? styles.lowText : ""
                            }`}
                          >
                            Avail: {cell.available}
                          </span>
                          <span className={styles.reservedText}>
                            Reserved: {cell.reserved}
                          </span>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className={styles.pagination}>
        <span>
          Showing page {data.page} of {data.totalPages} ({data.totalCount} total
          products)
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
