import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  InsufficientOrderStockError,
  InvalidOrderTransitionError,
  OrderForbiddenError,
  OrderNotFoundError,
  OrderValidationError,
  createOrder,
  transitionOrder,
} from "../src/lib/orders/order-service";
import { Company } from "../src/models/Company";
import { Customer } from "../src/models/Customer";
import { Order } from "../src/models/Order";
import { Product } from "../src/models/Product";
import { Stock } from "../src/models/Stock";
import { StockHistory } from "../src/models/StockHistory";
import { User } from "../src/models/User";
import { Warehouse } from "../src/models/Warehouse";

let replSet: MongoMemoryReplSet | null = null;
let replSetUnavailable = false;

describe("order-service (transactional order & stock lifecycle)", () => {
  let companyId: string;
  let otherCompanyId: string;
  let salesUserId: string;
  let adminUserId: string;
  let warehouseUserId: string;
  let customerId: string;
  let warehouseId: string;
  let productAId: string;
  let productBId: string;

  beforeAll(async () => {
    try {
      replSet = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
      });
      await mongoose.connect(replSet.getUri());
      await Promise.all([
        Company.init(),
        User.init(),
        Customer.init(),
        Warehouse.init(),
        Product.init(),
        Stock.init(),
        StockHistory.init(),
        Order.init(),
      ]);
    } catch (error) {
      if (process.env.CI === "true") {
        throw error;
      }
      replSetUnavailable = true;
    }
  }, 60_000);

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    if (replSetUnavailable) {
      return;
    }

    await Promise.all([
      Company.deleteMany({}),
      User.deleteMany({}),
      Customer.deleteMany({}),
      Warehouse.deleteMany({}),
      Product.deleteMany({}),
      Stock.deleteMany({}),
      StockHistory.deleteMany({}),
      Order.deleteMany({}),
    ]);

    const [company, otherCompany] = await Company.create([
      { name: "Acme", slug: "acme", isActive: true },
      { name: "Northstar", slug: "northstar", isActive: true },
    ]);

    const [salesUser, adminUser, warehouseUser] = await User.create([
      {
        companyId: company._id,
        name: "Sales",
        email: "sales@acme.test",
        passwordHash: "h",
        role: "SALES",
        isActive: true,
      },
      {
        companyId: company._id,
        name: "Admin",
        email: "admin@acme.test",
        passwordHash: "h",
        role: "ADMIN",
        isActive: true,
      },
      {
        companyId: company._id,
        name: "Warehouse",
        email: "wh@acme.test",
        passwordHash: "h",
        role: "WAREHOUSE",
        isActive: true,
      },
    ]);

    const customer = await Customer.create({
      companyId: company._id,
      name: "Corner Mart",
      code: "CUST-01",
    });

    const warehouse = await Warehouse.create({
      companyId: company._id,
      name: "Main Hub",
      code: "WH-MAIN",
    });

    const [productA, productB] = await Product.create([
      {
        companyId: company._id,
        sku: "ACM-001",
        name: "Scanner",
        price: 50,
        reorderLevel: 2,
      },
      {
        companyId: company._id,
        sku: "ACM-002",
        name: "Printer",
        price: 100,
        reorderLevel: 2,
      },
    ]);

    await Stock.create([
      {
        companyId: company._id,
        productId: productA._id,
        warehouseId: warehouse._id,
        onHand: 5,
        reserved: 0,
      },
      {
        companyId: company._id,
        productId: productB._id,
        warehouseId: warehouse._id,
        onHand: 2,
        reserved: 0,
      },
    ]);

    companyId = company._id.toString();
    otherCompanyId = otherCompany._id.toString();
    salesUserId = salesUser._id.toString();
    adminUserId = adminUser._id.toString();
    warehouseUserId = warehouseUser._id.toString();
    customerId = customer._id.toString();
    warehouseId = warehouse._id.toString();
    productAId = productA._id.toString();
    productBId = productB._id.toString();
  });

  it("completes full order flow with server-calculated totals and stock transitions", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const order = await createOrder({
      companyId,
      userId: salesUserId,
      role: "SALES",
      customerId,
      warehouseId,
      items: [
        { productId: productAId, qty: 2 },
        { productId: productBId, qty: 1 },
      ],
      submit: true,
    });

    expect(order.status).toBe("SUBMITTED");
    expect(order.total).toBe(200);

    const approved = await transitionOrder({
      companyId,
      orderId: order._id.toString(),
      userId: adminUserId,
      role: "ADMIN",
      targetStatus: "APPROVED",
    });
    expect(approved.applied).toBe(true);
    expect(approved.order.status).toBe("APPROVED");

    const stockAfterApprove = await Stock.findOne({
      companyId,
      productId: productAId,
      warehouseId,
    }).lean();
    expect(stockAfterApprove?.onHand).toBe(5);
    expect(stockAfterApprove?.reserved).toBe(2);

    await transitionOrder({
      companyId,
      orderId: order._id.toString(),
      userId: warehouseUserId,
      role: "WAREHOUSE",
      targetStatus: "PACKED",
    });

    await transitionOrder({
      companyId,
      orderId: order._id.toString(),
      userId: warehouseUserId,
      role: "WAREHOUSE",
      targetStatus: "DISPATCHED",
    });

    const stockAfterDispatch = await Stock.findOne({
      companyId,
      productId: productAId,
      warehouseId,
    }).lean();
    expect(stockAfterDispatch?.onHand).toBe(3);
    expect(stockAfterDispatch?.reserved).toBe(0);

    const delivered = await transitionOrder({
      companyId,
      orderId: order._id.toString(),
      userId: warehouseUserId,
      role: "WAREHOUSE",
      targetStatus: "DELIVERED",
    });
    expect(delivered.order.status).toBe("DELIVERED");

    const history = await StockHistory.find({ companyId }).lean();
    expect(history).toHaveLength(4);
  });

  it("handles two concurrent approvals for the last units (one succeeds, one fails cleanly)", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const [order1, order2] = await Promise.all([
      createOrder({
        companyId,
        userId: salesUserId,
        role: "SALES",
        customerId,
        warehouseId,
        items: [{ productId: productAId, qty: 3 }],
        submit: true,
      }),
      createOrder({
        companyId,
        userId: salesUserId,
        role: "SALES",
        customerId,
        warehouseId,
        items: [{ productId: productAId, qty: 3 }],
        submit: true,
      }),
    ]);

    const results = await Promise.allSettled([
      transitionOrder({
        companyId,
        orderId: order1._id.toString(),
        userId: adminUserId,
        role: "ADMIN",
        targetStatus: "APPROVED",
      }),
      transitionOrder({
        companyId,
        orderId: order2._id.toString(),
        userId: adminUserId,
        role: "ADMIN",
        targetStatus: "APPROVED",
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      InsufficientOrderStockError
    );

    const stock = await Stock.findOne({
      companyId,
      productId: productAId,
      warehouseId,
    }).lean();
    expect(stock?.reserved).toBe(3);
    expect((stock?.onHand ?? 0) - (stock?.reserved ?? 0)).toBeGreaterThanOrEqual(0);
  });

  it("ignores double approve and does not duplicate StockHistory", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const order = await createOrder({
      companyId,
      userId: salesUserId,
      role: "SALES",
      customerId,
      warehouseId,
      items: [{ productId: productAId, qty: 2 }],
      submit: true,
    });

    const first = await transitionOrder({
      companyId,
      orderId: order._id.toString(),
      userId: adminUserId,
      role: "ADMIN",
      targetStatus: "APPROVED",
    });
    const second = await transitionOrder({
      companyId,
      orderId: order._id.toString(),
      userId: adminUserId,
      role: "ADMIN",
      targetStatus: "APPROVED",
    });

    expect(first.applied).toBe(true);
    expect(second.applied).toBe(false);

    const stock = await Stock.findOne({
      companyId,
      productId: productAId,
      warehouseId,
    }).lean();
    expect(stock?.reserved).toBe(2);

    const history = await StockHistory.find({ companyId }).lean();
    expect(history).toHaveLength(1);
  });

  it("rolls back all items if a second product fails during approval", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const order = await createOrder({
      companyId,
      userId: salesUserId,
      role: "SALES",
      customerId,
      warehouseId,
      items: [
        { productId: productAId, qty: 3 },
        { productId: productBId, qty: 99 },
      ],
      submit: true,
    });

    await expect(
      transitionOrder({
        companyId,
        orderId: order._id.toString(),
        userId: adminUserId,
        role: "ADMIN",
        targetStatus: "APPROVED",
      })
    ).rejects.toThrow(InsufficientOrderStockError);

    const stockA = await Stock.findOne({
      companyId,
      productId: productAId,
      warehouseId,
    }).lean();
    const unchangedOrder = await Order.findById(order._id).lean();
    const history = await StockHistory.find({ companyId }).lean();

    expect(stockA?.reserved).toBe(0);
    expect(unchangedOrder?.status).toBe("SUBMITTED");
    expect(history).toHaveLength(0);
  });

  it("releases reserved stock when cancelling APPROVED or PACKED, and blocks cancel after DISPATCHED", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const order1 = await createOrder({
      companyId,
      userId: salesUserId,
      role: "SALES",
      customerId,
      warehouseId,
      items: [{ productId: productAId, qty: 2 }],
      submit: true,
    });

    await transitionOrder({
      companyId,
      orderId: order1._id.toString(),
      userId: adminUserId,
      role: "ADMIN",
      targetStatus: "APPROVED",
    });

    await transitionOrder({
      companyId,
      orderId: order1._id.toString(),
      userId: warehouseUserId,
      role: "WAREHOUSE",
      targetStatus: "PACKED",
    });

    const cancelled = await transitionOrder({
      companyId,
      orderId: order1._id.toString(),
      userId: adminUserId,
      role: "ADMIN",
      targetStatus: "CANCELLED",
      note: "Customer cancelled",
    });
    expect(cancelled.order.status).toBe("CANCELLED");

    const stockAfterCancel = await Stock.findOne({
      companyId,
      productId: productAId,
      warehouseId,
    }).lean();
    expect(stockAfterCancel?.reserved).toBe(0);

    const order2 = await createOrder({
      companyId,
      userId: salesUserId,
      role: "SALES",
      customerId,
      warehouseId,
      items: [{ productId: productAId, qty: 1 }],
      submit: true,
    });
    await transitionOrder({
      companyId,
      orderId: order2._id.toString(),
      userId: adminUserId,
      role: "ADMIN",
      targetStatus: "APPROVED",
    });
    await transitionOrder({
      companyId,
      orderId: order2._id.toString(),
      userId: warehouseUserId,
      role: "WAREHOUSE",
      targetStatus: "PACKED",
    });
    await transitionOrder({
      companyId,
      orderId: order2._id.toString(),
      userId: warehouseUserId,
      role: "WAREHOUSE",
      targetStatus: "DISPATCHED",
    });

    await expect(
      transitionOrder({
        companyId,
        orderId: order2._id.toString(),
        userId: adminUserId,
        role: "ADMIN",
        targetStatus: "CANCELLED",
      })
    ).rejects.toThrow(InvalidOrderTransitionError);
  });

  it("refuses cross-company order access, cross-company creation, and unauthorized roles", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const order = await createOrder({
      companyId,
      userId: salesUserId,
      role: "SALES",
      customerId,
      warehouseId,
      items: [{ productId: productAId, qty: 1 }],
      submit: true,
    });

    await expect(
      transitionOrder({
        companyId: otherCompanyId,
        orderId: order._id.toString(),
        userId: adminUserId,
        role: "ADMIN",
        targetStatus: "APPROVED",
      })
    ).rejects.toThrow(OrderNotFoundError);

    await expect(
      createOrder({
        companyId: otherCompanyId,
        userId: salesUserId,
        role: "SALES",
        customerId,
        warehouseId,
        items: [{ productId: productAId, qty: 1 }],
      })
    ).rejects.toThrow(OrderValidationError);

    await expect(
      transitionOrder({
        companyId,
        orderId: order._id.toString(),
        userId: salesUserId,
        role: "SALES",
        targetStatus: "APPROVED",
      })
    ).rejects.toThrow(OrderForbiddenError);
  });
});
