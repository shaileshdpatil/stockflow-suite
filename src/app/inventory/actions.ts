"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth-guard";
import { connectDB } from "@/lib/db";
import {
  InsufficientStockError,
  InventoryNotFoundError,
  adjustStock,
} from "@/lib/inventory/stock-service";
import { Product } from "@/models/Product";

export interface ActionState {
  error: string | null;
  success: string | null;
}

const createProductSchema = z.object({
  sku: z.string().trim().min(1, "SKU is required").max(40).toUpperCase(),
  name: z.string().trim().min(1, "Product name is required").max(120),
  price: z.coerce.number().min(0, "Price must be 0 or greater"),
  reorderLevel: z.coerce
    .number()
    .int("Reorder level must be a whole number")
    .min(0, "Reorder level must be 0 or greater"),
});

const adjustStockSchema = z.object({
  productId: z.string().trim().min(1, "Product is required"),
  warehouseId: z.string().trim().min(1, "Warehouse is required"),
  units: z.coerce
    .number()
    .int("Units must be a whole number")
    .refine((val) => val !== 0, "Units cannot be zero"),
  why: z.string().trim().min(1, "Reason is required").max(160),
  requestId: z.string().trim().min(1, "Request ID is required"),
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
 * Creates a new product for the authenticated user's company.
 * Only ADMIN and WAREHOUSE roles are permitted.
 */
export async function createProductAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireRole("ADMIN", "WAREHOUSE");

  const parsed = createProductSchema.safeParse({
    sku: formData.get("sku"),
    name: formData.get("name"),
    price: formData.get("price"),
    reorderLevel: formData.get("reorderLevel"),
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid product data";
    return { error: firstIssue, success: null };
  }

  await connectDB();

  try {
    await Product.create({
      companyId: user.companyId,
      sku: parsed.data.sku,
      name: parsed.data.name,
      price: parsed.data.price,
      reorderLevel: parsed.data.reorderLevel,
      isActive: true,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return {
        error: `A product with SKU "${parsed.data.sku}" already exists in your company.`,
        success: null,
      };
    }
    throw error;
  }

  revalidatePath("/inventory");
  return {
    error: null,
    success: `Created product ${parsed.data.sku}.`,
  };
}

/**
 * Adjusts stock for a product in a warehouse inside a MongoDB transaction.
 * Only ADMIN and WAREHOUSE roles are permitted.
 */
export async function adjustStockAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireRole("ADMIN", "WAREHOUSE");

  const parsed = adjustStockSchema.safeParse({
    productId: formData.get("productId"),
    warehouseId: formData.get("warehouseId"),
    units: formData.get("units"),
    why: formData.get("why"),
    requestId: formData.get("requestId"),
  });

  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Invalid stock adjustment data";
    return { error: firstIssue, success: null };
  }

  await connectDB();

  try {
    const result = await adjustStock({
      companyId: user.companyId,
      productId: parsed.data.productId,
      warehouseId: parsed.data.warehouseId,
      userId: user.userId,
      units: parsed.data.units,
      why: parsed.data.why,
      requestId: parsed.data.requestId,
    });

    revalidatePath("/inventory");
    revalidatePath("/inventory/history");

    return {
      error: null,
      success: result.applied
        ? `Stock updated. Available: ${result.available}.`
        : `Duplicate request ignored. Available: ${result.available}.`,
    };
  } catch (error) {
    if (
      error instanceof InsufficientStockError ||
      error instanceof InventoryNotFoundError
    ) {
      return { error: error.message, success: null };
    }
    throw error;
  }
}
