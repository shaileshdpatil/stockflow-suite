import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDashboardMetrics } from "../src/lib/dashboard/queries";
import { connectDB } from "../src/lib/db";
import { Company } from "../src/models/Company";
import { Customer } from "../src/models/Customer";
import { Order } from "../src/models/Order";
import { Product } from "../src/models/Product";
import { Stock } from "../src/models/Stock";
import { Warehouse } from "../src/models/Warehouse";

let replSet: MongoMemoryReplSet | null = null;
let replSetUnavailable = false;

describe("getDashboardMetrics (company-scoped aggregations)", () => {
  let companyId: string;
  let otherCompanyId: string;

  beforeAll(async () => {
    try {
      replSet = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
      });
      process.env.MONGODB_URI = replSet.getUri();
      await connectDB();
      await Promise.all([
        Company.init(),
        Customer.init(),
        Warehouse.init(),
        Product.init(),
        Stock.init(),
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
      Customer.deleteMany({}),
      Warehouse.deleteMany({}),
      Product.deleteMany({}),
      Stock.deleteMany({}),
      Order.deleteMany({}),
    ]);

    const [acme, northstar] = await Company.create([
      { name: "Acme", slug: "acme", isActive: true },
      { name: "Northstar", slug: "northstar", isActive: true },
    ]);

    const [acmeCust, northCust] = await Customer.create([
      { companyId: acme._id, name: "Acme Store", code: "C1" },
      { companyId: northstar._id, name: "North Store", code: "C2" },
    ]);

    const [acmeWh, northWh] = await Warehouse.create([
      { companyId: acme._id, name: "Main", code: "WH1" },
      { companyId: northstar._id, name: "North", code: "WH2" },
    ]);

    const [p1, p2, p3, pOther] = await Product.create([
      { companyId: acme._id, sku: "SKU-1", name: "Item 1", price: 10, reorderLevel: 5 },
      { companyId: acme._id, sku: "SKU-2", name: "Item 2", price: 25, reorderLevel: 10 },
      { companyId: acme._id, sku: "SKU-3", name: "Item 3", price: 50, reorderLevel: 2 },
      { companyId: northstar._id, sku: "OTH-1", name: "Other", price: 999, reorderLevel: 100 },
    ]);

    await Stock.create([
      // p1: available = 8 - 5 = 3 <= reorderLevel 5 -> LOW STOCK
      { companyId: acme._id, productId: p1._id, warehouseId: acmeWh._id, onHand: 8, reserved: 5 },
      // p2: available = 20 - 0 = 20 > reorderLevel 10 -> OK
      { companyId: acme._id, productId: p2._id, warehouseId: acmeWh._id, onHand: 20, reserved: 0 },
      // p3: no stock row -> available = 0 <= reorderLevel 2 -> LOW STOCK
      // pOther belongs to Northstar
      { companyId: northstar._id, productId: pOther._id, warehouseId: northWh._id, onHand: 1, reserved: 0 },
    ]);

    await Order.create([
      // Revenue + Pending (APPROVED)
      {
        companyId: acme._id,
        orderNumber: "ORD-1",
        customerId: acmeCust._id,
        warehouseId: acmeWh._id,
        items: [{ productId: p1._id, sku: "SKU-1", name: "Item 1", qty: 4, unitPrice: 10 }],
        total: 40,
        status: "APPROVED",
      },
      // Revenue + Pending (PACKED)
      {
        companyId: acme._id,
        orderNumber: "ORD-2",
        customerId: acmeCust._id,
        warehouseId: acmeWh._id,
        items: [{ productId: p2._id, sku: "SKU-2", name: "Item 2", qty: 2, unitPrice: 25 }],
        total: 50,
        status: "PACKED",
      },
      // Revenue only (DELIVERED)
      {
        companyId: acme._id,
        orderNumber: "ORD-3",
        customerId: acmeCust._id,
        warehouseId: acmeWh._id,
        items: [{ productId: p1._id, sku: "SKU-1", name: "Item 1", qty: 3, unitPrice: 10 }],
        total: 30,
        status: "DELIVERED",
      },
      // Pending only (SUBMITTED - not counted in revenue)
      {
        companyId: acme._id,
        orderNumber: "ORD-4",
        customerId: acmeCust._id,
        warehouseId: acmeWh._id,
        items: [{ productId: p3._id, sku: "SKU-3", name: "Item 3", qty: 10, unitPrice: 50 }],
        total: 500,
        status: "SUBMITTED",
      },
      // Excluded from both (DRAFT, CANCELLED, REJECTED)
      {
        companyId: acme._id,
        orderNumber: "ORD-5",
        customerId: acmeCust._id,
        warehouseId: acmeWh._id,
        items: [{ productId: p3._id, sku: "SKU-3", name: "Item 3", qty: 5, unitPrice: 50 }],
        total: 250,
        status: "CANCELLED",
      },
      // Other company order (must never leak into Acme metrics)
      {
        companyId: northstar._id,
        orderNumber: "ORD-N1",
        customerId: northCust._id,
        warehouseId: northWh._id,
        items: [{ productId: pOther._id, sku: "OTH-1", name: "Other", qty: 10, unitPrice: 999 }],
        total: 9990,
        status: "DELIVERED",
      },
    ]);

    companyId = acme._id.toString();
    otherCompanyId = northstar._id.toString();
  });

  it("computes company-scoped revenue, pending orders, low stock, and top products", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const metrics = await getDashboardMetrics(companyId);

    // Revenue = ORD-1 (40) + ORD-2 (50) + ORD-3 (30) = 120
    expect(metrics.totalOrderValue).toBe(120);
    expect(metrics.confirmedOrderCount).toBe(3);

    // Pending = SUBMITTED (ORD-4) + APPROVED (ORD-1) + PACKED (ORD-2) = 3
    expect(metrics.pendingOrdersCount).toBe(3);

    // Low stock = p1 (avail 3 <= 5) + p3 (avail 0 <= 2) = 2
    expect(metrics.lowStockCount).toBe(2);

    // Top products from confirmed orders: SKU-1 (7 units, $70), SKU-2 (2 units, $50)
    expect(metrics.topProducts).toHaveLength(2);
    expect(metrics.topProducts[0]).toMatchObject({
      sku: "SKU-1",
      unitsSold: 7,
      revenue: 70,
    });
    expect(metrics.topProducts[1]).toMatchObject({
      sku: "SKU-2",
      unitsSold: 2,
      revenue: 50,
    });
  });

  it("keeps other company metrics completely separate", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const otherMetrics = await getDashboardMetrics(otherCompanyId);

    expect(otherMetrics.totalOrderValue).toBe(9990);
    expect(otherMetrics.confirmedOrderCount).toBe(1);
    expect(otherMetrics.pendingOrdersCount).toBe(0);
    expect(otherMetrics.lowStockCount).toBe(1);
    expect(otherMetrics.topProducts).toHaveLength(1);
    expect(otherMetrics.topProducts[0].sku).toBe("OTH-1");
  });
});
