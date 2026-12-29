import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { Customer } from "@/models/Customer";
import { ORDER_STATUSES, Order, type OrderStatus } from "@/models/Order";
import { Product } from "@/models/Product";
import { Warehouse } from "@/models/Warehouse";

export interface OrderListRow {
  id: string;
  orderNumber: string;
  customerName: string;
  customerCode: string;
  warehouseName: string;
  warehouseCode: string;
  itemCount: number;
  total: number;
  status: OrderStatus;
  createdAt: string;
}

export interface OrdersPageData {
  items: OrderListRow[];
  warehouses: Array<{ id: string; name: string; code: string }>;
  customers: Array<{ id: string; name: string; code: string }>;
  products: Array<{ id: string; sku: string; name: string; price: number }>;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface OrderDetailData {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  total: number;
  createdAt: string;
  customer: { id: string; name: string; code: string; email: string; phone: string };
  warehouse: { id: string; name: string; code: string };
  items: Array<{
    productId: string;
    sku: string;
    name: string;
    qty: number;
    unitPrice: number;
  }>;
  timeline: Array<{
    status: OrderStatus;
    who: string;
    time: string;
    note: string;
  }>;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Fetches paginated orders with server-side search, status/warehouse filters,
 * and supporting dropdown options, strictly scoped by companyId.
 */
export async function getOrdersPageData(input: {
  companyId: string;
  search?: string;
  status?: string;
  warehouseId?: string;
  page?: number;
  pageSize?: number;
}): Promise<OrdersPageData> {
  await connectDB();

  const companyObjId = new Types.ObjectId(input.companyId);
  const pageSize = Math.min(Math.max(input.pageSize ?? 20, 1), 100);
  const page = Math.max(input.page ?? 1, 1);

  const filter: Record<string, unknown> = { companyId: companyObjId };

  if (
    input.status &&
    (ORDER_STATUSES as readonly string[]).includes(input.status)
  ) {
    filter.status = input.status;
  }

  if (input.warehouseId && Types.ObjectId.isValid(input.warehouseId)) {
    filter.warehouseId = new Types.ObjectId(input.warehouseId);
  }

  const trimmedSearch = input.search?.trim();
  if (trimmedSearch) {
    const regex = new RegExp(escapeRegex(trimmedSearch), "i");
    const matchingCustomers = await Customer.find({
      companyId: companyObjId,
      $or: [{ name: regex }, { code: regex }],
    })
      .select("_id")
      .lean();

    const customerIds = matchingCustomers.map((c) => c._id);
    filter.$or = [
      { orderNumber: regex },
      ...(customerIds.length > 0 ? [{ customerId: { $in: customerIds } }] : []),
    ];
  }

  const [orders, totalCount, warehousesRaw, customersRaw, productsRaw] =
    await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .populate("customerId", "name code")
        .populate("warehouseId", "name code")
        .lean(),
      Order.countDocuments(filter),
      Warehouse.find({ companyId: companyObjId, isActive: true })
        .sort({ name: 1 })
        .select("_id name code")
        .lean(),
      Customer.find({ companyId: companyObjId, isActive: true })
        .sort({ name: 1 })
        .select("_id name code")
        .lean(),
      Product.find({ companyId: companyObjId, isActive: true })
        .sort({ name: 1 })
        .select("_id sku name price")
        .lean(),
    ]);

  const totalPages = Math.max(Math.ceil(totalCount / pageSize), 1);

  const items: OrderListRow[] = orders.map((o) => {
    const customer = o.customerId as unknown as {
      name?: string;
      code?: string;
    } | null;
    const warehouse = o.warehouseId as unknown as {
      name?: string;
      code?: string;
    } | null;

    return {
      id: o._id.toString(),
      orderNumber: o.orderNumber,
      customerName: customer?.name ?? "—",
      customerCode: customer?.code ?? "—",
      warehouseName: warehouse?.name ?? "—",
      warehouseCode: warehouse?.code ?? "—",
      itemCount: o.items.reduce((sum, item) => sum + item.qty, 0),
      total: o.total,
      status: o.status,
      createdAt: o.createdAt.toISOString(),
    };
  });

  return {
    items,
    warehouses: warehousesRaw.map((w) => ({
      id: w._id.toString(),
      name: w.name,
      code: w.code,
    })),
    customers: customersRaw.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      code: c.code,
    })),
    products: productsRaw.map((p) => ({
      id: p._id.toString(),
      sku: p.sku,
      name: p.name,
      price: p.price,
    })),
    totalCount,
    page,
    pageSize,
    totalPages,
  };
}

/**
 * Fetches a single order detail with populated customer, warehouse, and timeline users,
 * strictly scoped by companyId.
 */
export async function getOrderDetailData(
  companyId: string,
  orderId: string
): Promise<OrderDetailData | null> {
  if (!Types.ObjectId.isValid(orderId)) {
    return null;
  }

  await connectDB();

  const order = await Order.findOne({
    _id: new Types.ObjectId(orderId),
    companyId: new Types.ObjectId(companyId),
  })
    .populate("customerId", "name code email phone")
    .populate("warehouseId", "name code")
    .populate("timeline.userId", "name email")
    .lean();

  if (!order) {
    return null;
  }

  const customer = order.customerId as unknown as {
    _id?: Types.ObjectId;
    name?: string;
    code?: string;
    email?: string;
    phone?: string;
  } | null;

  const warehouse = order.warehouseId as unknown as {
    _id?: Types.ObjectId;
    name?: string;
    code?: string;
  } | null;

  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    status: order.status,
    total: order.total,
    createdAt: order.createdAt.toISOString(),
    customer: {
      id: customer?._id?.toString() ?? "",
      name: customer?.name ?? "—",
      code: customer?.code ?? "—",
      email: customer?.email ?? "",
      phone: customer?.phone ?? "",
    },
    warehouse: {
      id: warehouse?._id?.toString() ?? "",
      name: warehouse?.name ?? "—",
      code: warehouse?.code ?? "—",
    },
    items: order.items.map((item) => ({
      productId: item.productId.toString(),
      sku: item.sku,
      name: item.name,
      qty: item.qty,
      unitPrice: item.unitPrice,
    })),
    timeline: order.timeline.map((entry) => {
      const actor = entry.userId as unknown as {
        name?: string;
        email?: string;
      } | null;
      return {
        status: entry.status,
        who: actor?.name || actor?.email || "System",
        time: new Date(entry.time).toISOString(),
        note: entry.note ?? "",
      };
    }),
  };
}

/**
 * Fetches paginated retail customers for the session's company.
 */
export async function getCustomersPageData(input: {
  companyId: string;
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  await connectDB();

  const companyObjId = new Types.ObjectId(input.companyId);
  const pageSize = Math.min(Math.max(input.pageSize ?? 20, 1), 100);
  const page = Math.max(input.page ?? 1, 1);

  const filter: Record<string, unknown> = {
    companyId: companyObjId,
    isActive: true,
  };

  const trimmed = input.search?.trim();
  if (trimmed) {
    const regex = new RegExp(escapeRegex(trimmed), "i");
    filter.$or = [{ name: regex }, { code: regex }, { email: regex }];
  }

  const [customers, totalCount] = await Promise.all([
    Customer.find(filter)
      .sort({ name: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    Customer.countDocuments(filter),
  ]);

  return {
    items: customers.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      code: c.code,
      email: c.email,
      phone: c.phone,
      address: c.address,
    })),
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(Math.ceil(totalCount / pageSize), 1),
  };
}
