import mongoose, { Types } from "mongoose";
import { Product } from "@/models/Product";
import { Stock } from "@/models/Stock";
import { StockHistory } from "@/models/StockHistory";
import { Warehouse } from "@/models/Warehouse";

export class InsufficientStockError extends Error {
  constructor(message = "Available stock cannot go below zero") {
    super(message);
    this.name = "InsufficientStockError";
  }
}

export class InventoryNotFoundError extends Error {
  constructor(message = "Product or warehouse not found for this company") {
    super(message);
    this.name = "InventoryNotFoundError";
  }
}

export interface AdjustStockInput {
  companyId: string;
  productId: string;
  warehouseId: string;
  userId: string;
  units: number;
  why: string;
  requestId: string;
}

export interface AdjustStockResult {
  applied: boolean;
  onHand: number;
  reserved: number;
  available: number;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}

/**
 * Atomically adjusts stock and records a StockHistory entry inside a MongoDB transaction.
 * Guarantees:
 * - Stock and StockHistory commit or roll back together.
 * - Available stock (onHand - reserved) never drops below zero.
 * - Retrying with the same (companyId, requestId, productId, warehouseId) is a no-op.
 * - Every query is scoped to companyId.
 */
export async function adjustStock(
  input: AdjustStockInput
): Promise<AdjustStockResult> {
  if (!Number.isInteger(input.units) || input.units === 0) {
    throw new Error("Units must be a non-zero integer");
  }

  const companyObjId = new Types.ObjectId(input.companyId);
  const productObjId = new Types.ObjectId(input.productId);
  const warehouseObjId = new Types.ObjectId(input.warehouseId);
  const userObjId = new Types.ObjectId(input.userId);

  const [productExists, warehouseExists] = await Promise.all([
    Product.exists({ _id: productObjId, companyId: companyObjId }),
    Warehouse.exists({ _id: warehouseObjId, companyId: companyObjId }),
  ]);

  if (!productExists || !warehouseExists) {
    throw new InventoryNotFoundError();
  }

  const session = await mongoose.startSession();
  let result: AdjustStockResult | null = null;

  try {
    await session.withTransaction(async () => {
      const existingHistory = await StockHistory.findOne({
        companyId: companyObjId,
        requestId: input.requestId,
        productId: productObjId,
        warehouseId: warehouseObjId,
      })
        .session(session)
        .lean();

      if (existingHistory) {
        const currentStock = await Stock.findOne({
          companyId: companyObjId,
          productId: productObjId,
          warehouseId: warehouseObjId,
        })
          .session(session)
          .lean();

        const onHand = currentStock?.onHand ?? 0;
        const reserved = currentStock?.reserved ?? 0;
        result = {
          applied: false,
          onHand,
          reserved,
          available: onHand - reserved,
        };
        return;
      }

      let updatedStock;
      if (input.units < 0) {
        const needed = Math.abs(input.units);
        updatedStock = await Stock.findOneAndUpdate(
          {
            companyId: companyObjId,
            productId: productObjId,
            warehouseId: warehouseObjId,
            $expr: {
              $gte: [{ $subtract: ["$onHand", "$reserved"] }, needed],
            },
          },
          { $inc: { onHand: input.units } },
          { session, returnDocument: "after" }
        );

        if (!updatedStock) {
          throw new InsufficientStockError();
        }
      } else {
        updatedStock = await Stock.findOneAndUpdate(
          {
            companyId: companyObjId,
            productId: productObjId,
            warehouseId: warehouseObjId,
          },
          {
            $inc: { onHand: input.units },
            $setOnInsert: {
              companyId: companyObjId,
              productId: productObjId,
              warehouseId: warehouseObjId,
              reserved: 0,
            },
          },
          { upsert: true, session, returnDocument: "after" }
        );
      }

      await StockHistory.create(
        [
          {
            companyId: companyObjId,
            productId: productObjId,
            warehouseId: warehouseObjId,
            userId: userObjId,
            why: input.why,
            units: input.units,
            requestId: input.requestId,
          },
        ],
        { session }
      );

      result = {
        applied: true,
        onHand: updatedStock.onHand,
        reserved: updatedStock.reserved,
        available: updatedStock.onHand - updatedStock.reserved,
      };
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const currentStock = await Stock.findOne({
        companyId: companyObjId,
        productId: productObjId,
        warehouseId: warehouseObjId,
      }).lean();
      const onHand = currentStock?.onHand ?? 0;
      const reserved = currentStock?.reserved ?? 0;
      return {
        applied: false,
        onHand,
        reserved,
        available: onHand - reserved,
      };
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Stock transaction did not produce a result");
  }

  return result;
}
