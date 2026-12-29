import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { Order, type OrderStatus } from "@/models/Order";
import { Product } from "@/models/Product";

export const REVENUE_ORDER_STATUSES: readonly OrderStatus[] = [
  "APPROVED",
  "PACKED",
  "DISPATCHED",
  "DELIVERED",
];

export const PENDING_ORDER_STATUSES: readonly OrderStatus[] = [
  "SUBMITTED",
  "APPROVED",
  "PACKED",
];

export interface TopProductMetric {
  productId: string;
  sku: string;
  name: string;
  unitsSold: number;
  revenue: number;
}

export interface DashboardMetrics {
  totalOrderValue: number;
  confirmedOrderCount: number;
  pendingOrdersCount: number;
  lowStockCount: number;
  topProducts: TopProductMetric[];
}

/**
 * Computes company-scoped dashboard metrics directly in MongoDB using
 * indexed aggregations ($match starting with companyId).
 */
export async function getDashboardMetrics(
  companyId: string
): Promise<DashboardMetrics> {
  await connectDB();

  const companyObjId = new Types.ObjectId(companyId);

  const [revenueAgg, pendingAgg, lowStockAgg, topProductsAgg] =
    await Promise.all([
      Order.aggregate<{ totalValue: number; count: number }>([
        {
          $match: {
            companyId: companyObjId,
            status: { $in: [...REVENUE_ORDER_STATUSES] },
          },
        },
        {
          $group: {
            _id: null,
            totalValue: { $sum: "$total" },
            count: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate<{ count: number }>([
        {
          $match: {
            companyId: companyObjId,
            status: { $in: [...PENDING_ORDER_STATUSES] },
          },
        },
        { $count: "count" },
      ]),
      Product.aggregate<{ count: number }>([
        {
          $match: {
            companyId: companyObjId,
            isActive: true,
          },
        },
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
            totalAvailable: {
              $subtract: [
                { $sum: "$stocks.onHand" },
                { $sum: "$stocks.reserved" },
              ],
            },
          },
        },
        {
          $match: {
            $expr: { $lte: ["$totalAvailable", "$reorderLevel"] },
          },
        },
        { $count: "count" },
      ]),
      Order.aggregate<{
        _id: Types.ObjectId;
        sku: string;
        name: string;
        unitsSold: number;
        revenue: number;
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
            revenue: {
              $sum: { $multiply: ["$items.qty", "$items.unitPrice"] },
            },
          },
        },
        { $sort: { unitsSold: -1, revenue: -1, sku: 1 } },
        { $limit: 5 },
      ]),
    ]);

  return {
    totalOrderValue: Number((revenueAgg[0]?.totalValue ?? 0).toFixed(2)),
    confirmedOrderCount: revenueAgg[0]?.count ?? 0,
    pendingOrdersCount: pendingAgg[0]?.count ?? 0,
    lowStockCount: lowStockAgg[0]?.count ?? 0,
    topProducts: topProductsAgg.map((row) => ({
      productId: row._id.toString(),
      sku: row.sku,
      name: row.name,
      unitsSold: row.unitsSold,
      revenue: Number(row.revenue.toFixed(2)),
    })),
  };
}
