"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth-guard";
import { connectDB } from "@/lib/db";
import {
  InsufficientOrderStockError,
  InvalidOrderTransitionError,
  OrderForbiddenError,
  OrderNotFoundError,
  OrderValidationError,
  createOrder,
  transitionOrder,
} from "@/lib/orders/order-service";
import { Customer } from "@/models/Customer";
import { ORDER_STATUSES } from "@/models/Order";

export interface OrderActionState {
  error: string | null;
  success: string | null;
  orderId?: string;
}

const createOrderSchema = z.object({
  customerId: z.string().trim().min(1, "Customer is required"),
  warehouseId: z.string().trim().min(1, "Warehouse is required"),
  itemsJson: z.string().min(2, "Add at least one product"),
  note: z.string().trim().max(240).optional(),
  submit: z.enum(["true", "false"]).optional(),
});

const orderItemsSchema = z
  .array(
    z.object({
      productId: z.string().trim().min(1),
      qty: z.coerce.number().int().min(1, "Quantity must be at least 1"),
    })
  )
  .min(1, "Order must have at least one product");

const transitionSchema = z.object({
  orderId: z.string().trim().min(1),
  targetStatus: z.enum(
    ORDER_STATUSES.filter((s) => s !== "DRAFT") as [
      "SUBMITTED",
      "APPROVED",
      "PACKED",
      "DISPATCHED",
      "DELIVERED",
      "REJECTED",
      "CANCELLED",
    ]
  ),
  note: z.string().trim().max(240).optional(),
});

const createCustomerSchema = z.object({
  name: z.string().trim().min(1, "Customer name is required").max(120),
  code: z.string().trim().min(1, "Code is required").max(40).toUpperCase(),
  email: z.string().trim().email("Invalid email").or(z.literal("")).optional(),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(240).optional(),
});

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}

/**
 * Creates a DRAFT or SUBMITTED order for the session's company (SALES only).
 */
export async function createOrderAction(
  _prevState: OrderActionState,
  formData: FormData
): Promise<OrderActionState> {
  const user = await requireRole("SALES");

  const parsed = createOrderSchema.safeParse({
    customerId: formData.get("customerId"),
    warehouseId: formData.get("warehouseId"),
    itemsJson: formData.get("itemsJson"),
    note: formData.get("note") ?? "",
    submit: formData.get("submit") ?? "false",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid order input",
      success: null,
    };
  }

  let rawItems: unknown;
  try {
    rawItems = JSON.parse(parsed.data.itemsJson);
  } catch {
    return { error: "Invalid product items list", success: null };
  }

  const itemsParsed = orderItemsSchema.safeParse(rawItems);
  if (!itemsParsed.success) {
    return {
      error: itemsParsed.error.issues[0]?.message ?? "Invalid order items",
      success: null,
    };
  }

  await connectDB();

  try {
    const order = await createOrder({
      companyId: user.companyId,
      userId: user.userId,
      role: user.role,
      customerId: parsed.data.customerId,
      warehouseId: parsed.data.warehouseId,
      items: itemsParsed.data,
      note: parsed.data.note,
      submit: parsed.data.submit === "true",
    });

    revalidatePath("/orders");
    return {
      error: null,
      success: `Created order ${order.orderNumber} (${order.status}).`,
      orderId: order._id.toString(),
    };
  } catch (error) {
    if (
      error instanceof OrderForbiddenError ||
      error instanceof OrderValidationError
    ) {
      return { error: error.message, success: null };
    }
    throw error;
  }
}

/**
 * Transitions an order status inside a MongoDB transaction.
 */
export async function transitionOrderAction(
  _prevState: OrderActionState,
  formData: FormData
): Promise<OrderActionState> {
  const user = await requireRole("ADMIN", "SALES", "WAREHOUSE");

  const parsed = transitionSchema.safeParse({
    orderId: formData.get("orderId"),
    targetStatus: formData.get("targetStatus"),
    note: formData.get("note") ?? "",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid transition request",
      success: null,
    };
  }

  await connectDB();

  try {
    const res = await transitionOrder({
      companyId: user.companyId,
      orderId: parsed.data.orderId,
      userId: user.userId,
      role: user.role,
      targetStatus: parsed.data.targetStatus,
      note: parsed.data.note,
    });

    revalidatePath("/orders");
    revalidatePath(`/orders/${parsed.data.orderId}`);
    revalidatePath("/inventory");
    revalidatePath("/inventory/history");

    return {
      error: null,
      success: res.applied
        ? `Order updated to ${res.order.status}.`
        : `Order is already ${res.order.status}.`,
    };
  } catch (error) {
    if (
      error instanceof OrderForbiddenError ||
      error instanceof OrderNotFoundError ||
      error instanceof InvalidOrderTransitionError ||
      error instanceof InsufficientOrderStockError
    ) {
      return { error: error.message, success: null };
    }
    throw error;
  }
}

/**
 * Creates a retail customer for the session's company (ADMIN or SALES only).
 */
export async function createCustomerAction(
  _prevState: OrderActionState,
  formData: FormData
): Promise<OrderActionState> {
  const user = await requireRole("ADMIN", "SALES");

  const parsed = createCustomerSchema.safeParse({
    name: formData.get("name"),
    code: formData.get("code"),
    email: formData.get("email") ?? "",
    phone: formData.get("phone") ?? "",
    address: formData.get("address") ?? "",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid customer data",
      success: null,
    };
  }

  await connectDB();

  try {
    await Customer.create({
      companyId: user.companyId,
      name: parsed.data.name,
      code: parsed.data.code,
      email: parsed.data.email ?? "",
      phone: parsed.data.phone ?? "",
      address: parsed.data.address ?? "",
      isActive: true,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return {
        error: `Customer code "${parsed.data.code}" already exists in your company.`,
        success: null,
      };
    }
    throw error;
  }

  revalidatePath("/orders/customers");
  revalidatePath("/orders");
  return {
    error: null,
    success: `Created customer ${parsed.data.name}.`,
  };
}
