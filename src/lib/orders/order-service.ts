import crypto from "node:crypto";
import mongoose, { Types } from "mongoose";
import { Customer } from "@/models/Customer";
import {
  Order,
  type IOrder,
  type IOrderItem,
  type OrderStatus,
} from "@/models/Order";
import { Product } from "@/models/Product";
import { Stock } from "@/models/Stock";
import { StockHistory } from "@/models/StockHistory";
import type { Role } from "@/models/User";
import { Warehouse } from "@/models/Warehouse";

export class OrderForbiddenError extends Error {
  constructor(message = "You do not have permission for this order action") {
    super(message);
    this.name = "OrderForbiddenError";
  }
}

export class OrderNotFoundError extends Error {
  constructor(message = "Order not found for this company") {
    super(message);
    this.name = "OrderNotFoundError";
  }
}

export class OrderValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderValidationError";
  }
}

export class InvalidOrderTransitionError extends Error {
  constructor(fromStatus: OrderStatus, toStatus: OrderStatus) {
    super(`Cannot transition order from ${fromStatus} to ${toStatus}`);
    this.name = "InvalidOrderTransitionError";
  }
}

export class InsufficientOrderStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsufficientOrderStockError";
  }
}

const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED", "REJECTED", "CANCELLED"],
  APPROVED: ["PACKED", "CANCELLED"],
  PACKED: ["DISPATCHED", "CANCELLED"],
  DISPATCHED: ["DELIVERED"],
  DELIVERED: [],
  REJECTED: [],
  CANCELLED: [],
};

const TRANSITION_ROLES: Record<OrderStatus, readonly Role[]> = {
  DRAFT: ["SALES"],
  SUBMITTED: ["SALES"],
  APPROVED: ["ADMIN"],
  REJECTED: ["ADMIN"],
  CANCELLED: ["ADMIN"],
  PACKED: ["WAREHOUSE"],
  DISPATCHED: ["WAREHOUSE"],
  DELIVERED: ["WAREHOUSE"],
};

export interface CreateOrderInput {
  companyId: string;
  userId: string;
  role: Role;
  customerId: string;
  warehouseId: string;
  items: Array<{ productId: string; qty: number }>;
  note?: string;
  submit?: boolean;
}

export interface TransitionOrderInput {
  companyId: string;
  orderId: string;
  userId: string;
  role: Role;
  targetStatus: Exclude<OrderStatus, "DRAFT">;
  note?: string;
}

export interface TransitionOrderResult {
  applied: boolean;
  order: IOrder & { _id: Types.ObjectId };
}

function generateOrderNumber(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `ORD-${stamp}-${rand}`;
}

/**
 * Creates a new order (DRAFT or immediately SUBMITTED) for the session's company.
 * Prices and totals are always computed on the server from Product records.
 */
export async function createOrder(
  input: CreateOrderInput
): Promise<IOrder & { _id: Types.ObjectId }> {
  if (input.role !== "SALES") {
    throw new OrderForbiddenError("Only SALES users can create orders");
  }

  if (!input.items || input.items.length === 0) {
    throw new OrderValidationError("Order must include at least one product");
  }

  if (
    !Types.ObjectId.isValid(input.customerId) ||
    !Types.ObjectId.isValid(input.warehouseId)
  ) {
    throw new OrderValidationError("Invalid customer or warehouse ID");
  }

  const companyObjId = new Types.ObjectId(input.companyId);
  const customerObjId = new Types.ObjectId(input.customerId);
  const warehouseObjId = new Types.ObjectId(input.warehouseId);
  const userObjId = new Types.ObjectId(input.userId);

  const qtyByProductId = new Map<string, number>();
  for (const item of input.items) {
    if (!Types.ObjectId.isValid(item.productId)) {
      throw new OrderValidationError("Invalid product ID");
    }
    if (!Number.isInteger(item.qty) || item.qty <= 0) {
      throw new OrderValidationError("Item quantity must be a positive integer");
    }
    qtyByProductId.set(
      item.productId,
      (qtyByProductId.get(item.productId) ?? 0) + item.qty
    );
  }

  const productIds = Array.from(qtyByProductId.keys()).map(
    (id) => new Types.ObjectId(id)
  );

  const [customer, warehouse, products] = await Promise.all([
    Customer.findOne({
      _id: customerObjId,
      companyId: companyObjId,
      isActive: true,
    })
      .select("_id")
      .lean(),
    Warehouse.findOne({
      _id: warehouseObjId,
      companyId: companyObjId,
      isActive: true,
    })
      .select("_id")
      .lean(),
    Product.find({
      _id: { $in: productIds },
      companyId: companyObjId,
      isActive: true,
    })
      .select("_id sku name price")
      .lean(),
  ]);

  if (!customer) {
    throw new OrderValidationError("Customer not found for this company");
  }
  if (!warehouse) {
    throw new OrderValidationError("Warehouse not found for this company");
  }
  if (products.length !== productIds.length) {
    throw new OrderValidationError(
      "One or more products were not found for this company"
    );
  }

  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  const orderItems: IOrderItem[] = [];
  let total = 0;

  for (const [prodId, qty] of qtyByProductId.entries()) {
    const product = productMap.get(prodId)!;
    const unitPrice = product.price;
    total += unitPrice * qty;
    orderItems.push({
      productId: product._id,
      sku: product.sku,
      name: product.name,
      qty,
      unitPrice,
    });
  }

  total = Number(total.toFixed(2));
  const now = new Date();
  const noteText = input.note?.trim() ?? "";
  const status: OrderStatus = input.submit ? "SUBMITTED" : "DRAFT";
  const timeline = input.submit
    ? [
        { status: "DRAFT" as const, userId: userObjId, time: now, note: "" },
        {
          status: "SUBMITTED" as const,
          userId: userObjId,
          time: now,
          note: noteText,
        },
      ]
    : [{ status: "DRAFT" as const, userId: userObjId, time: now, note: noteText }];

  const created = await Order.create({
    companyId: companyObjId,
    orderNumber: generateOrderNumber(),
    customerId: customerObjId,
    warehouseId: warehouseObjId,
    items: orderItems,
    total,
    status,
    timeline,
  });

  return created.toObject() as IOrder & { _id: Types.ObjectId };
}

/**
 * Transitions an order to a new status inside a single MongoDB transaction.
 * Enforces role checks, allowed transitions, atomic status matching,
 * stock reservations/deductions/releases, and deterministic StockHistory requestIds.
 */
export async function transitionOrder(
  input: TransitionOrderInput
): Promise<TransitionOrderResult> {
  const allowedRoles = TRANSITION_ROLES[input.targetStatus];
  if (!allowedRoles.includes(input.role)) {
    throw new OrderForbiddenError(
      `Role ${input.role} cannot transition an order to ${input.targetStatus}`
    );
  }

  if (!Types.ObjectId.isValid(input.orderId)) {
    throw new OrderNotFoundError();
  }

  const companyObjId = new Types.ObjectId(input.companyId);
  const orderObjId = new Types.ObjectId(input.orderId);
  const userObjId = new Types.ObjectId(input.userId);
  const noteText = input.note?.trim() ?? "";

  const session = await mongoose.startSession();
  let result: TransitionOrderResult | null = null;

  try {
    await session.withTransaction(async () => {
      const currentOrder = await Order.findOne({
        _id: orderObjId,
        companyId: companyObjId,
      }).session(session);

      if (!currentOrder) {
        throw new OrderNotFoundError();
      }

      if (currentOrder.status === input.targetStatus) {
        result = {
          applied: false,
          order: currentOrder.toObject() as IOrder & { _id: Types.ObjectId },
        };
        return;
      }

      const validNext = ALLOWED_TRANSITIONS[currentOrder.status];
      if (!validNext.includes(input.targetStatus)) {
        throw new InvalidOrderTransitionError(
          currentOrder.status,
          input.targetStatus
        );
      }

      const previousStatus = currentOrder.status;
      const updatedOrder = await Order.findOneAndUpdate(
        {
          _id: orderObjId,
          companyId: companyObjId,
          status: previousStatus,
        },
        {
          $set: { status: input.targetStatus },
          $push: {
            timeline: {
              status: input.targetStatus,
              userId: userObjId,
              time: new Date(),
              note: noteText,
            },
          },
        },
        { session, returnDocument: "after" }
      );

      if (!updatedOrder) {
        throw new InvalidOrderTransitionError(
          previousStatus,
          input.targetStatus
        );
      }

      const requestId = `order:${orderObjId.toString()}:${input.targetStatus}`;

      if (input.targetStatus === "APPROVED") {
        for (const item of currentOrder.items) {
          const reservedStock = await Stock.findOneAndUpdate(
            {
              companyId: companyObjId,
              productId: item.productId,
              warehouseId: currentOrder.warehouseId,
              $expr: {
                $gte: [{ $subtract: ["$onHand", "$reserved"] }, item.qty],
              },
            },
            { $inc: { reserved: item.qty } },
            { session, returnDocument: "after" }
          );

          if (!reservedStock) {
            throw new InsufficientOrderStockError(
              `Insufficient available stock for ${item.sku} (needed ${item.qty})`
            );
          }

          await StockHistory.create(
            [
              {
                companyId: companyObjId,
                productId: item.productId,
                warehouseId: currentOrder.warehouseId,
                userId: userObjId,
                why: `Order ${currentOrder.orderNumber} approved (reserved)`,
                units: -item.qty,
                requestId,
              },
            ],
            { session }
          );
        }
      } else if (input.targetStatus === "DISPATCHED") {
        for (const item of currentOrder.items) {
          const deductedStock = await Stock.findOneAndUpdate(
            {
              companyId: companyObjId,
              productId: item.productId,
              warehouseId: currentOrder.warehouseId,
              onHand: { $gte: item.qty },
              reserved: { $gte: item.qty },
            },
            { $inc: { onHand: -item.qty, reserved: -item.qty } },
            { session, returnDocument: "after" }
          );

          if (!deductedStock) {
            throw new InsufficientOrderStockError(
              `Cannot dispatch ${item.sku}: insufficient on-hand or reserved stock`
            );
          }

          await StockHistory.create(
            [
              {
                companyId: companyObjId,
                productId: item.productId,
                warehouseId: currentOrder.warehouseId,
                userId: userObjId,
                why: `Order ${currentOrder.orderNumber} dispatched`,
                units: -item.qty,
                requestId,
              },
            ],
            { session }
          );
        }
      } else if (
        input.targetStatus === "CANCELLED" &&
        (previousStatus === "APPROVED" || previousStatus === "PACKED")
      ) {
        for (const item of currentOrder.items) {
          const releasedStock = await Stock.findOneAndUpdate(
            {
              companyId: companyObjId,
              productId: item.productId,
              warehouseId: currentOrder.warehouseId,
              reserved: { $gte: item.qty },
            },
            { $inc: { reserved: -item.qty } },
            { session, returnDocument: "after" }
          );

          if (!releasedStock) {
            throw new InsufficientOrderStockError(
              `Cannot release reserved stock for ${item.sku}`
            );
          }

          await StockHistory.create(
            [
              {
                companyId: companyObjId,
                productId: item.productId,
                warehouseId: currentOrder.warehouseId,
                userId: userObjId,
                why: `Order ${currentOrder.orderNumber} cancelled (released)`,
                units: item.qty,
                requestId,
              },
            ],
            { session }
          );
        }
      }

      result = {
        applied: true,
        order: updatedOrder.toObject() as IOrder & { _id: Types.ObjectId },
      };
    });
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Order transition did not produce a result");
  }

  return result;
}
