import { Types } from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import {
  PENDING_ORDER_STATUSES,
  REVENUE_ORDER_STATUSES,
} from "@/lib/dashboard/queries";
import "@/models/Customer";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import "@/models/Warehouse";

const MAX_TOOL_ROWS = 10;

const lowStockArgsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_TOOL_ROWS).default(10),
});

const pendingOrdersArgsSchema = z.object({
  minTotal: z.coerce.number().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(MAX_TOOL_ROWS).default(10),
});

const topProductsArgsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_TOOL_ROWS).default(5),
});

const orderStatusArgsSchema = z.object({
  orderNumber: z.string().trim().min(1).max(60),
});

export interface ToolContext {
  companyId: string;
}

export function formatShortDate(date: Date | string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date));
}

/**
 * Fixed read-only tool: returns up to 10 products running low or out of stock first,
 * plus totalCount and totalValue at risk, strictly scoped to session companyId.
 */
export async function getLowOrOutOfStockProducts(
  ctx: ToolContext,
  rawArgs: unknown
) {
  const { limit } = lowStockArgsSchema.parse(rawArgs ?? {});
  const cappedLimit = Math.min(limit, MAX_TOOL_ROWS);
  await connectDB();

  const companyObjId = new Types.ObjectId(ctx.companyId);

  const [agg] = await Product.aggregate<{
    items: Array<{
      sku: string;
      name: string;
      price: number;
      reorderLevel: number;
      totalOnHand: number;
      totalReserved: number;
      totalAvailable: number;
    }>;
    summary: Array<{ totalCount: number; totalValue: number }>;
  }>([
    { $match: { companyId: companyObjId, isActive: true } },
    {
      $lookup: {
        from: "stocks",
        let: { productId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$companyId", companyObjId] },
                  { $eq: ["$productId", "$$productId"] },
                ],
              },
            },
          },
        ],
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
    {
      $match: {
        $expr: { $lte: ["$totalAvailable", "$reorderLevel"] },
      },
    },
    { $sort: { totalAvailable: 1, reorderLevel: -1, sku: 1 } },
    {
      $facet: {
        items: [
          { $limit: cappedLimit },
          {
            $project: {
              _id: 0,
              sku: 1,
              name: 1,
              price: 1,
              reorderLevel: 1,
              totalOnHand: 1,
              totalReserved: 1,
              totalAvailable: 1,
            },
          },
        ],
        summary: [
          {
            $group: {
              _id: null,
              totalCount: { $sum: 1 },
              totalValue: {
                $sum: {
                  $multiply: [{ $max: ["$totalAvailable", 0] }, "$price"],
                },
              },
            },
          },
        ],
      },
    },
  ]);

  const items = agg?.items ?? [];
  const totalCount = agg?.summary?.[0]?.totalCount ?? 0;
  const totalValue = Number((agg?.summary?.[0]?.totalValue ?? 0).toFixed(2));

  return {
    showing: items.length,
    totalCount,
    totalValue,
    inventoryUrl: "/inventory?stockFilter=low",
    items,
  };
}

/**
 * Fixed read-only tool: returns up to 10 pending orders (SUBMITTED, APPROVED, PACKED)
 * with total >= minTotal, plus totalCount and totalValue, strictly scoped to companyId.
 */
export async function getPendingOrdersAboveAmount(
  ctx: ToolContext,
  rawArgs: unknown
) {
  const { minTotal, limit } = pendingOrdersArgsSchema.parse(rawArgs ?? {});
  const cappedLimit = Math.min(limit, MAX_TOOL_ROWS);
  await connectDB();

  const companyObjId = new Types.ObjectId(ctx.companyId);
  const matchFilter = {
    companyId: companyObjId,
    status: { $in: [...PENDING_ORDER_STATUSES] },
    total: { $gte: minTotal },
  };

  const [orders, summaryAgg] = await Promise.all([
    Order.find(matchFilter)
      .sort({ total: -1, createdAt: -1 })
      .limit(cappedLimit)
      .populate("customerId", "name code")
      .populate("warehouseId", "name code")
      .select("orderNumber status total createdAt customerId warehouseId")
      .lean(),
    Order.aggregate<{ totalCount: number; totalValue: number }>([
      { $match: matchFilter },
      {
        $group: {
          _id: null,
          totalCount: { $sum: 1 },
          totalValue: { $sum: "$total" },
        },
      },
    ]),
  ]);

  const items = orders.map((o) => {
    const cust = o.customerId as unknown as {
      name?: string;
      code?: string;
    } | null;
    const wh = o.warehouseId as unknown as {
      name?: string;
      code?: string;
    } | null;
    return {
      orderNumber: o.orderNumber,
      orderUrl: `/orders/${o._id.toString()}`,
      status: o.status,
      total: Number(o.total.toFixed(2)),
      customer: cust?.name ?? "—",
      warehouse: wh ? `${wh.name} (${wh.code})` : "—",
      date: formatShortDate(o.createdAt),
    };
  });

  return {
    showing: items.length,
    totalCount: summaryAgg[0]?.totalCount ?? 0,
    totalValue: Number((summaryAgg[0]?.totalValue ?? 0).toFixed(2)),
    ordersUrl: "/orders?status=SUBMITTED",
    items,
  };
}

/**
 * Fixed read-only tool: returns up to 10 top products by units sold across confirmed orders
 * (APPROVED, PACKED, DISPATCHED, DELIVERED), plus totalCount and totalValue.
 */
export async function getTopProducts(ctx: ToolContext, rawArgs: unknown) {
  const { limit } = topProductsArgsSchema.parse(rawArgs ?? {});
  const cappedLimit = Math.min(limit, MAX_TOOL_ROWS);
  await connectDB();

  const companyObjId = new Types.ObjectId(ctx.companyId);

  const [agg] = await Order.aggregate<{
    items: Array<{
      _id: Types.ObjectId;
      sku: string;
      name: string;
      unitsSold: number;
      revenue: number;
    }>;
    summary: Array<{ totalCount: number; totalValue: number }>;
  }>([
    {
      $match: {
        companyId: companyObjId,
        status: { $in: [...REVENUE_ORDER_STATUSES] },
      },
    },
    { $unwind: "$items" },
    {
      $group: {
        _id: "$items.productId",
        sku: { $first: "$items.sku" },
        name: { $first: "$items.name" },
        unitsSold: { $sum: "$items.qty" },
        revenue: { $sum: { $multiply: ["$items.qty", "$items.unitPrice"] } },
      },
    },
    { $sort: { unitsSold: -1, revenue: -1, sku: 1 } },
    {
      $facet: {
        items: [{ $limit: cappedLimit }],
        summary: [
          {
            $group: {
              _id: null,
              totalCount: { $sum: 1 },
              totalValue: { $sum: "$revenue" },
            },
          },
        ],
      },
    },
  ]);

  const items = (agg?.items ?? []).map((r) => ({
    sku: r.sku,
    name: r.name,
    unitsSold: r.unitsSold,
    revenue: Number(r.revenue.toFixed(2)),
  }));

  return {
    showing: items.length,
    totalCount: agg?.summary?.[0]?.totalCount ?? 0,
    totalValue: Number((agg?.summary?.[0]?.totalValue ?? 0).toFixed(2)),
    items,
  };
}

/**
 * Fixed read-only tool: looks up an order by orderNumber,
 * strictly scoped to companyId from the server session.
 */
export async function getOrderStatus(ctx: ToolContext, rawArgs: unknown) {
  const { orderNumber } = orderStatusArgsSchema.parse(rawArgs ?? {});
  await connectDB();

  const companyObjId = new Types.ObjectId(ctx.companyId);

  const order = await Order.findOne({
    companyId: companyObjId,
    orderNumber: orderNumber.toUpperCase(),
  })
    .populate("customerId", "name code")
    .populate("warehouseId", "name code")
    .select(
      "orderNumber status total items createdAt timeline customerId warehouseId"
    )
    .lean();

  if (!order) {
    return null;
  }

  const cust = order.customerId as unknown as {
    name?: string;
    code?: string;
  } | null;
  const wh = order.warehouseId as unknown as {
    name?: string;
    code?: string;
  } | null;

  return {
    orderNumber: order.orderNumber,
    orderUrl: `/orders/${order._id.toString()}`,
    status: order.status,
    total: Number(order.total.toFixed(2)),
    customer: cust?.name ?? "—",
    warehouse: wh ? `${wh.name} (${wh.code})` : "—",
    itemCount: order.items.reduce((sum, i) => sum + i.qty, 0),
    date: formatShortDate(order.createdAt),
    ordersUrl: "/orders",
    timeline: order.timeline.map((t) => ({
      status: t.status,
      date: formatShortDate(t.time),
      note: t.note,
    })),
  };
}

export const AI_TOOL_DEFINITIONS = [
  {
    type: "function" as const,
    function: {
      name: "getLowOrOutOfStockProducts",
      description:
        "Get up to 10 products for the user's company that are out of stock or at/below reorder level, ordered by lowest available stock first, plus totalCount and totalValue.",
      parameters: {
        type: "object",
        properties: {
          limit: {
            type: "integer",
            description: "Maximum number of products to return (1-10, default 10).",
          },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "getPendingOrdersAboveAmount",
      description:
        "Get up to 10 pending orders (SUBMITTED, APPROVED, or PACKED) for the user's company with total >= minTotal, plus totalCount, totalValue, and ordersUrl.",
      parameters: {
        type: "object",
        properties: {
          minTotal: {
            type: "number",
            description: "Minimum order total in USD (default 0).",
          },
          limit: {
            type: "integer",
            description: "Maximum number of orders to return (1-10, default 10).",
          },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "getTopProducts",
      description:
        "Get up to 10 top-selling products by units sold and revenue across confirmed orders (APPROVED, PACKED, DISPATCHED, DELIVERED), plus totalCount and totalValue.",
      parameters: {
        type: "object",
        properties: {
          limit: {
            type: "integer",
            description: "Maximum number of products to return (1-10, default 5).",
          },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "getOrderStatus",
      description:
        "Look up the status, total, customer, warehouse, date, and timeline for a specific order number in the user's company.",
      parameters: {
        type: "object",
        properties: {
          orderNumber: {
            type: "string",
            description: "The order number, e.g. ORD-ACM-0005.",
          },
        },
        required: ["orderNumber"],
      },
    },
  },
];

/**
 * Executes one of the fixed read-only tools with server-derived companyId.
 */
export async function executeAiTool(
  ctx: ToolContext,
  name: string,
  rawArgs: unknown
): Promise<unknown> {
  switch (name) {
    case "getLowOrOutOfStockProducts":
      return getLowOrOutOfStockProducts(ctx, rawArgs);
    case "getPendingOrdersAboveAmount":
      return getPendingOrdersAboveAmount(ctx, rawArgs);
    case "getTopProducts":
      return getTopProducts(ctx, rawArgs);
    case "getOrderStatus":
      return getOrderStatus(ctx, rawArgs);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
