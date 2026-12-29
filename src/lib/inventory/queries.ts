import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { Product } from "@/models/Product";
import { StockHistory } from "@/models/StockHistory";
import { Warehouse } from "@/models/Warehouse";

export interface WarehouseOption {
  id: string;
  name: string;
  code: string;
}

export interface WarehouseStockCell {
  warehouseId: string;
  warehouseName: string;
  warehouseCode: string;
  onHand: number;
  reserved: number;
  available: number;
}

export interface InventoryRow {
  id: string;
  sku: string;
  name: string;
  price: number;
  reorderLevel: number;
  totalAvailable: number;
  totalReserved: number;
  warehouses: WarehouseStockCell[];
}

export interface InventoryPageData {
  items: InventoryRow[];
  warehouses: WarehouseOption[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface InventoryQueryInput {
  companyId: string;
  search?: string;
  warehouseId?: string;
  stockFilter?: "all" | "low" | "out";
  page?: number;
  pageSize?: number;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Fetches paginated inventory products with per-warehouse available and reserved
 * quantities. Search, filtering, and pagination run in MongoDB, scoped by companyId.
 */
export async function getInventoryPageData(
  input: InventoryQueryInput
): Promise<InventoryPageData> {
  await connectDB();

  const companyObjId = new Types.ObjectId(input.companyId);
  const pageSize = Math.min(Math.max(input.pageSize ?? 20, 1), 100);
  const page = Math.max(input.page ?? 1, 1);

  const warehousesRaw = await Warehouse.find({
    companyId: companyObjId,
    isActive: true,
  })
    .sort({ name: 1 })
    .select("_id name code")
    .lean();

  const warehouses: WarehouseOption[] = warehousesRaw.map((w) => ({
    id: w._id.toString(),
    name: w.name,
    code: w.code,
  }));

  const selectedWarehouseObjId =
    input.warehouseId && Types.ObjectId.isValid(input.warehouseId)
      ? new Types.ObjectId(input.warehouseId)
      : null;

  const productMatch: Record<string, unknown> = {
    companyId: companyObjId,
    isActive: true,
  };

  const trimmedSearch = input.search?.trim();
  if (trimmedSearch) {
    const regex = new RegExp(escapeRegex(trimmedSearch), "i");
    productMatch.$or = [{ sku: regex }, { name: regex }];
  }

  const stockLookupPipeline: Array<Record<string, unknown>> = [
    {
      $match: {
        $expr: {
          $and: [
            { $eq: ["$companyId", companyObjId] },
            { $eq: ["$productId", "$$productId"] },
            ...(selectedWarehouseObjId
              ? [{ $eq: ["$warehouseId", selectedWarehouseObjId] }]
              : []),
          ],
        },
      },
    },
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pipeline: any[] = [
    { $match: productMatch },
    { $sort: { name: 1, _id: 1 } },
    {
      $lookup: {
        from: "stocks",
        let: { productId: "$_id" },
        pipeline: stockLookupPipeline,
        as: "stocks",
      },
    },
    {
      $addFields: {
        totalOnHand: { $sum: "$stocks.onHand" },
        totalReserved: { $sum: "$stocks.reserved" },
      },
    },
    {
      $addFields: {
        totalAvailable: { $subtract: ["$totalOnHand", "$totalReserved"] },
      },
    },
  ];

  if (input.stockFilter === "low") {
    pipeline.push({
      $match: {
        $expr: { $lte: ["$totalAvailable", "$reorderLevel"] },
      },
    });
  } else if (input.stockFilter === "out") {
    pipeline.push({
      $match: {
        totalAvailable: { $lte: 0 },
      },
    });
  }

  pipeline.push({
    $facet: {
      items: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }],
      totalCount: [{ $count: "count" }],
    },
  });

  const [aggResult] = await Product.aggregate(pipeline);
  const totalCount: number = aggResult?.totalCount?.[0]?.count ?? 0;
  const totalPages = Math.max(Math.ceil(totalCount / pageSize), 1);

  const visibleWarehouses = selectedWarehouseObjId
    ? warehouses.filter((w) => w.id === selectedWarehouseObjId.toString())
    : warehouses;

  interface AggStock {
    warehouseId: Types.ObjectId;
    onHand: number;
    reserved: number;
  }

  interface AggProduct {
    _id: Types.ObjectId;
    sku: string;
    name: string;
    price: number;
    reorderLevel: number;
    totalAvailable: number;
    totalReserved: number;
    stocks: AggStock[];
  }

  const items: InventoryRow[] = (aggResult?.items ?? []).map(
    (doc: AggProduct) => {
      const stockByWh = new Map<string, AggStock>();
      for (const s of doc.stocks ?? []) {
        stockByWh.set(s.warehouseId.toString(), s);
      }

      const warehouseCells: WarehouseStockCell[] = visibleWarehouses.map(
        (wh) => {
          const s = stockByWh.get(wh.id);
          const onHand = s?.onHand ?? 0;
          const reserved = s?.reserved ?? 0;
          return {
            warehouseId: wh.id,
            warehouseName: wh.name,
            warehouseCode: wh.code,
            onHand,
            reserved,
            available: onHand - reserved,
          };
        }
      );

      return {
        id: doc._id.toString(),
        sku: doc.sku,
        name: doc.name,
        price: doc.price,
        reorderLevel: doc.reorderLevel,
        totalAvailable: doc.totalAvailable,
        totalReserved: doc.totalReserved,
        warehouses: warehouseCells,
      };
    }
  );

  return {
    items,
    warehouses,
    totalCount,
    page,
    pageSize,
    totalPages,
  };
}

export interface StockHistoryRow {
  id: string;
  who: string;
  when: string;
  why: string;
  units: number;
  productSku: string;
  productName: string;
  warehouseName: string;
  warehouseCode: string;
}

export interface StockHistoryPageData {
  items: StockHistoryRow[];
  warehouses: WarehouseOption[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Fetches paginated StockHistory records from MongoDB, scoped by companyId.
 */
export async function getStockHistoryPageData(input: {
  companyId: string;
  warehouseId?: string;
  page?: number;
  pageSize?: number;
}): Promise<StockHistoryPageData> {
  await connectDB();

  const companyObjId = new Types.ObjectId(input.companyId);
  const pageSize = Math.min(Math.max(input.pageSize ?? 25, 1), 100);
  const page = Math.max(input.page ?? 1, 1);

  const warehousesRaw = await Warehouse.find({
    companyId: companyObjId,
    isActive: true,
  })
    .sort({ name: 1 })
    .select("_id name code")
    .lean();

  const warehouses: WarehouseOption[] = warehousesRaw.map((w) => ({
    id: w._id.toString(),
    name: w.name,
    code: w.code,
  }));

  const filter: Record<string, unknown> = { companyId: companyObjId };
  if (input.warehouseId && Types.ObjectId.isValid(input.warehouseId)) {
    filter.warehouseId = new Types.ObjectId(input.warehouseId);
  }

  const [rows, totalCount] = await Promise.all([
    StockHistory.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .populate("userId", "name email")
      .populate("productId", "sku name")
      .populate("warehouseId", "name code")
      .lean(),
    StockHistory.countDocuments(filter),
  ]);

  const totalPages = Math.max(Math.ceil(totalCount / pageSize), 1);

  const items: StockHistoryRow[] = rows.map((row) => {
    const user = row.userId as unknown as {
      name?: string;
      email?: string;
    } | null;
    const product = row.productId as unknown as {
      sku?: string;
      name?: string;
    } | null;
    const warehouse = row.warehouseId as unknown as {
      name?: string;
      code?: string;
    } | null;

    return {
      id: row._id.toString(),
      who: user?.name || user?.email || "Unknown",
      when: row.createdAt.toISOString(),
      why: row.why,
      units: row.units,
      productSku: product?.sku ?? "—",
      productName: product?.name ?? "Deleted product",
      warehouseName: warehouse?.name ?? "—",
      warehouseCode: warehouse?.code ?? "—",
    };
  });

  return {
    items,
    warehouses,
    totalCount,
    page,
    pageSize,
    totalPages,
  };
}
