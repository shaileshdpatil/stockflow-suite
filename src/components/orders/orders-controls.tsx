"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Users } from "lucide-react";
import { createOrderAction, type OrderActionState } from "@/app/orders/actions";
import { Button } from "@/components/ui/button";
import { ORDER_STATUSES } from "@/lib/orders/constants";
import type { Role } from "@/models/User";
import styles from "@/app/orders/orders.module.scss";

interface OrdersControlsProps {
  role: Role;
  search: string;
  status: string;
  warehouseId: string;
  warehouses: Array<{ id: string; name: string; code: string }>;
  customers: Array<{ id: string; name: string; code: string }>;
  products: Array<{ id: string; sku: string; name: string; price: number }>;
}

const initialState: OrderActionState = { error: null, success: null };

export function OrdersControls({
  role,
  search,
  status,
  warehouseId,
  warehouses,
  customers,
  products,
}: OrdersControlsProps) {
  const router = useRouter();
  const [searchValue, setSearchValue] = useState(search);
  const [showCreate, setShowCreate] = useState(false);
  const [customerId, setCustomerId] = useState(
    () => customers[0]?.id ?? ""
  );
  const [orderWarehouseId, setOrderWarehouseId] = useState(
    () => warehouses[0]?.id ?? ""
  );
  const [note, setNote] = useState("");
  const [items, setItems] = useState<Array<{ productId: string; qty: number }>>(
    () => (products[0] ? [{ productId: products[0].id, qty: 1 }] : [])
  );

  const [createState, createFormAction, isCreating] = useActionState(
    async (prev: OrderActionState, formData: FormData) => {
      const res = await createOrderAction(prev, formData);
      if (res.success) {
        setNote("");
        setItems(products[0] ? [{ productId: products[0].id, qty: 1 }] : []);
      }
      return res;
    },
    initialState
  );

  const canCreateOrder = role === "SALES";
  const canManageCustomers = role === "ADMIN" || role === "SALES";

  function applyFilters(next: {
    search?: string;
    status?: string;
    warehouseId?: string;
  }) {
    const params = new URLSearchParams();
    const s = next.search ?? searchValue;
    const st = next.status ?? status;
    const wh = next.warehouseId ?? warehouseId;

    if (s.trim()) params.set("search", s.trim());
    if (st) params.set("status", st);
    if (wh) params.set("warehouseId", wh);
    params.set("page", "1");

    const qs = params.toString();
    router.push(qs ? `/orders?${qs}` : "/orders");
  }

  return (
    <>
      <div className={styles.pageHeader}>
        <div>
          <h2>Orders</h2>
          <p>Track retail store orders, approvals, and fulfillment</p>
        </div>

        <div className={styles.headerActions}>
          {canManageCustomers ? (
            <Link href="/orders/customers">
              <Button type="button" variant="outline" size="sm">
                <Users size={15} aria-hidden="true" />
                Customers
              </Button>
            </Link>
          ) : null}

          {canCreateOrder ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate((v) => !v)}
            >
              <Plus size={15} aria-hidden="true" />
              Create Order
            </Button>
          ) : null}
        </div>
      </div>

      {canCreateOrder && showCreate ? (
        <section className={styles.panelCard} aria-label="Create order">
          <h3>New Order</h3>
          {createState.error ? (
            <p role="alert" className={styles.errorBanner}>
              {createState.error}
            </p>
          ) : null}
          {createState.success ? (
            <p className={styles.successBanner}>
              {createState.success}{" "}
              {createState.orderId ? (
                <Link
                  href={`/orders/${createState.orderId}`}
                  className={styles.orderLink}
                >
                  View order
                </Link>
              ) : null}
            </p>
          ) : null}

          <form action={createFormAction}>
            <input
              type="hidden"
              name="itemsJson"
              value={JSON.stringify(items)}
            />

            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="customerId">Customer</label>
                <select
                  id="customerId"
                  name="customerId"
                  className={styles.selectInput}
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.field}>
                <label htmlFor="warehouseId">Warehouse</label>
                <select
                  id="warehouseId"
                  name="warehouseId"
                  className={styles.selectInput}
                  required
                  value={orderWarehouseId}
                  onChange={(e) => setOrderWarehouseId(e.target.value)}
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.field}>
                <label htmlFor="note">Note (optional)</label>
                <input
                  id="note"
                  name="note"
                  className={styles.fieldInput}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Delivery note"
                />
              </div>
            </div>

            <div className={styles.itemsList}>
              <label className="text-xs font-medium text-muted-foreground">
                Products (prices calculated on the server)
              </label>
              {items.map((item, idx) => (
                <div key={idx} className={styles.itemRow}>
                  <select
                    aria-label={`Product ${idx + 1}`}
                    className={styles.selectInput}
                    value={item.productId}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...next[idx], productId: e.target.value };
                      setItems(next);
                    }}
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name} (${p.price.toFixed(2)})
                      </option>
                    ))}
                  </select>

                  <input
                    type="number"
                    min={1}
                    step={1}
                    aria-label={`Quantity ${idx + 1}`}
                    className={styles.fieldInput}
                    value={item.qty}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = {
                        ...next[idx],
                        qty: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                      };
                      setItems(next);
                    }}
                  />

                  {items.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setItems(items.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove item"
                    >
                      <Trash2 size={15} />
                    </Button>
                  ) : null}
                </div>
              ))}

              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (products[0]) {
                      setItems([...items, { productId: products[0].id, qty: 1 }]);
                    }
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                  Add Item
                </Button>
              </div>
            </div>

            <div className={styles.formFooter}>
              <Button
                type="submit"
                name="submit"
                value="false"
                variant="outline"
                size="sm"
                disabled={isCreating}
              >
                Save as Draft
              </Button>
              <Button
                type="submit"
                name="submit"
                value="true"
                size="sm"
                disabled={isCreating}
              >
                {isCreating ? "Creating..." : "Create & Submit"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowCreate(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      <form
        className={styles.filtersBar}
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters({ search: searchValue });
        }}
      >
        <input
          type="search"
          aria-label="Search by order number or customer"
          placeholder="Search order # or customer..."
          className={styles.searchInput}
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
        />

        <select
          aria-label="Filter by status"
          className={styles.selectInput}
          value={status}
          onChange={(e) => applyFilters({ status: e.target.value })}
        >
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by warehouse"
          className={styles.selectInput}
          value={warehouseId}
          onChange={(e) => applyFilters({ warehouseId: e.target.value })}
        >
          <option value="">All warehouses</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({w.code})
            </option>
          ))}
        </select>

        <Button type="submit" size="sm">
          Search
        </Button>
      </form>
    </>
  );
}
