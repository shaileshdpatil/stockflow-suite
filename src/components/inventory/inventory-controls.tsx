"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { History, Plus, SlidersHorizontal } from "lucide-react";
import {
  adjustStockAction,
  createProductAction,
  type ActionState,
} from "@/app/inventory/actions";
import { Button } from "@/components/ui/button";
import type { WarehouseOption } from "@/lib/inventory/queries";
import styles from "@/app/inventory/inventory.module.scss";

interface ProductOption {
  id: string;
  sku: string;
  name: string;
}

interface InventoryControlsProps {
  canWrite: boolean;
  search: string;
  warehouseId: string;
  stockFilter: string;
  warehouses: WarehouseOption[];
  products: ProductOption[];
}

const initialActionState: ActionState = { error: null, success: null };

export function InventoryControls({
  canWrite,
  search,
  warehouseId,
  stockFilter,
  warehouses,
  products,
}: InventoryControlsProps) {
  const router = useRouter();
  const [searchValue, setSearchValue] = useState(search);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showAdjustStock, setShowAdjustStock] = useState(false);
  const [adjustRequestId, setAdjustRequestId] = useState("");

  const [sku, setSku] = useState("");
  const [prodName, setProdName] = useState("");
  const [price, setPrice] = useState("");
  const [reorderLevel, setReorderLevel] = useState("10");

  const [adjustProductId, setAdjustProductId] = useState(
    () => products[0]?.id ?? ""
  );
  const [adjustWarehouseId, setAdjustWarehouseId] = useState(
    () => warehouses[0]?.id ?? ""
  );
  const [adjustUnits, setAdjustUnits] = useState("");
  const [adjustWhy, setAdjustWhy] = useState("");

  const [createState, createFormAction, isCreating] = useActionState(
    async (prev: ActionState, formData: FormData) => {
      const res = await createProductAction(prev, formData);
      if (res.success) {
        setSku("");
        setProdName("");
        setPrice("");
        setReorderLevel("10");
      }
      return res;
    },
    initialActionState
  );
  const [adjustState, adjustFormAction, isAdjusting] = useActionState(
    async (prev: ActionState, formData: FormData) => {
      const res = await adjustStockAction(prev, formData);
      if (res.success) {
        setAdjustRequestId(crypto.randomUUID());
        setAdjustUnits("");
        setAdjustWhy("");
      }
      return res;
    },
    initialActionState
  );

  function applyFilters(next: {
    search?: string;
    warehouseId?: string;
    stockFilter?: string;
  }) {
    const params = new URLSearchParams();
    const s = next.search ?? searchValue;
    const w = next.warehouseId ?? warehouseId;
    const f = next.stockFilter ?? stockFilter;

    if (s.trim()) params.set("search", s.trim());
    if (w) params.set("warehouseId", w);
    if (f && f !== "all") params.set("stockFilter", f);
    params.set("page", "1");

    const qs = params.toString();
    router.push(qs ? `/inventory?${qs}` : "/inventory");
  }

  return (
    <>
      <div className={styles.pageHeader}>
        <div>
          <h2>Inventory</h2>
          <p>Available and reserved stock per warehouse</p>
        </div>

        <div className={styles.headerActions}>
          <Link href="/inventory/history">
            <Button type="button" variant="outline" size="sm">
              <History size={15} aria-hidden="true" />
              Stock History
            </Button>
          </Link>

          {canWrite ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowAdjustStock((v) => !v);
                  setShowAddProduct(false);
                  setAdjustRequestId(crypto.randomUUID());
                }}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                Adjust Stock
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setShowAddProduct((v) => !v);
                  setShowAdjustStock(false);
                }}
              >
                <Plus size={15} aria-hidden="true" />
                Add Product
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {canWrite && showAddProduct ? (
        <section className={styles.panelCard} aria-label="Add product">
          <h3>Add Product</h3>
          {createState.error ? (
            <p role="alert" className={styles.errorBanner}>
              {createState.error}
            </p>
          ) : null}
          {createState.success ? (
            <p className={styles.successBanner}>{createState.success}</p>
          ) : null}
          <form action={createFormAction}>
            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="sku">SKU</label>
                <input
                  id="sku"
                  name="sku"
                  className={styles.fieldInput}
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="ACM-121"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="name">Name</label>
                <input
                  id="name"
                  name="name"
                  className={styles.fieldInput}
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Barcode Scanner Pro"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="price">Price</label>
                <input
                  id="price"
                  name="price"
                  type="number"
                  step="0.01"
                  min="0"
                  className={styles.fieldInput}
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="49.99"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="reorderLevel">Reorder Level</label>
                <input
                  id="reorderLevel"
                  name="reorderLevel"
                  type="number"
                  min="0"
                  step="1"
                  className={styles.fieldInput}
                  required
                  value={reorderLevel}
                  onChange={(e) => setReorderLevel(e.target.value)}
                />
              </div>
            </div>
            <div className={styles.formFooter}>
              <Button type="submit" size="sm" disabled={isCreating}>
                {isCreating ? "Saving..." : "Save Product"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAddProduct(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {canWrite && showAdjustStock ? (
        <section className={styles.panelCard} aria-label="Adjust stock">
          <h3>Adjust Stock</h3>
          {adjustState.error ? (
            <p role="alert" className={styles.errorBanner}>
              {adjustState.error}
            </p>
          ) : null}
          {adjustState.success ? (
            <p className={styles.successBanner}>{adjustState.success}</p>
          ) : null}
          <form action={adjustFormAction}>
            <input type="hidden" name="requestId" value={adjustRequestId} />
            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="productId">Product</label>
                <select
                  id="productId"
                  name="productId"
                  className={styles.selectInput}
                  required
                  value={adjustProductId}
                  onChange={(e) => setAdjustProductId(e.target.value)}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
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
                  value={adjustWarehouseId}
                  onChange={(e) => setAdjustWarehouseId(e.target.value)}
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.field}>
                <label htmlFor="units">Units (+ / -)</label>
                <input
                  id="units"
                  name="units"
                  type="number"
                  step="1"
                  className={styles.fieldInput}
                  required
                  value={adjustUnits}
                  onChange={(e) => setAdjustUnits(e.target.value)}
                  placeholder="e.g. 10 or -5"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="why">Reason</label>
                <input
                  id="why"
                  name="why"
                  className={styles.fieldInput}
                  required
                  value={adjustWhy}
                  onChange={(e) => setAdjustWhy(e.target.value)}
                  placeholder="Restock / Cycle count"
                />
              </div>
            </div>
            <div className={styles.formFooter}>
              <Button type="submit" size="sm" disabled={isAdjusting}>
                {isAdjusting ? "Applying..." : "Apply Adjustment"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAdjustStock(false)}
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
          aria-label="Search by SKU or product name"
          placeholder="Search SKU or product name..."
          className={styles.searchInput}
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
        />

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

        <select
          aria-label="Filter by stock status"
          className={styles.selectInput}
          value={stockFilter}
          onChange={(e) => applyFilters({ stockFilter: e.target.value })}
        >
          <option value="all">All stock levels</option>
          <option value="low">Low stock</option>
          <option value="out">Out of stock</option>
        </select>

        <Button type="submit" size="sm">
          Search
        </Button>
      </form>
    </>
  );
}
