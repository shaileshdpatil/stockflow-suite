import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  formatShortDate,
  getLowOrOutOfStockProducts,
  getOrderStatus,
  getPendingOrdersAboveAmount,
  getTopProducts,
} from "../src/lib/ai/tools";
import { connectDB } from "../src/lib/db";
import { Company } from "../src/models/Company";
import { Customer } from "../src/models/Customer";
import { Order } from "../src/models/Order";
import { Product } from "../src/models/Product";
import { Stock } from "../src/models/Stock";
import { Warehouse } from "../src/models/Warehouse";

let replSet: MongoMemoryReplSet | null = null;
let replSetUnavailable = false;

describe("AI assistant read-only tools (company separation)", () => {
  let acmeId: string;
  let northstarId: string;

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
      { companyId: acme._id, name: "Acme Store", code: "C-A" },
      { companyId: northstar._id, name: "North Store", code: "C-N" },
    ]);

    const [acmeWh, northWh] = await Warehouse.create([
      { companyId: acme._id, name: "Acme Hub", code: "WH-A" },
      { companyId: northstar._id, name: "North Hub", code: "WH-N" },
    ]);

    const [pAcmeOut, pAcmeLow, pNorthOut] = await Product.create([
      { companyId: acme._id, sku: "ACM-OUT", name: "Acme Out", price: 20, reorderLevel: 5 },
      { companyId: acme._id, sku: "ACM-LOW", name: "Acme Low", price: 30, reorderLevel: 10 },
      { companyId: northstar._id, sku: "NST-OUT", name: "North Out", price: 50, reorderLevel: 10 },
    ]);

    await Stock.create([
      { companyId: acme._id, productId: pAcmeOut._id, warehouseId: acmeWh._id, onHand: 2, reserved: 2 },
      { companyId: acme._id, productId: pAcmeLow._id, warehouseId: acmeWh._id, onHand: 4, reserved: 0 },
      { companyId: northstar._id, productId: pNorthOut._id, warehouseId: northWh._id, onHand: 0, reserved: 0 },
    ]);

    await Order.create([
      {
        companyId: acme._id,
        orderNumber: "ORD-ACM-100",
        customerId: acmeCust._id,
        warehouseId: acmeWh._id,
        items: [{ productId: pAcmeLow._id, sku: "ACM-LOW", name: "Acme Low", qty: 5, unitPrice: 30 }],
        total: 150,
        status: "SUBMITTED",
      },
      {
        companyId: acme._id,
        orderNumber: "ORD-ACM-101",
        customerId: acmeCust._id,
        warehouseId: acmeWh._id,
        items: [{ productId: pAcmeOut._id, sku: "ACM-OUT", name: "Acme Out", qty: 3, unitPrice: 20 }],
        total: 60,
        status: "DELIVERED",
      },
      {
        companyId: northstar._id,
        orderNumber: "ORD-NST-999",
        customerId: northCust._id,
        warehouseId: northWh._id,
        items: [{ productId: pNorthOut._id, sku: "NST-OUT", name: "North Out", qty: 20, unitPrice: 50 }],
        total: 1000,
        status: "APPROVED",
      },
    ]);

    acmeId = acme._id.toString();
    northstarId = northstar._id.toString();
  });

  it("formats dates like 27 Dec 2026", () => {
    expect(formatShortDate("2026-12-27T10:15:00.000Z")).toBe("27 Dec 2026");
  });

  it("getLowOrOutOfStockProducts returns out-of-stock first and only for the session company", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const acmeRes = await getLowOrOutOfStockProducts({ companyId: acmeId }, { limit: 10 });
    expect(acmeRes.totalCount).toBe(2);
    expect(acmeRes.showing).toBe(2);
    expect(acmeRes.items.map((r) => r.sku)).toEqual(["ACM-OUT", "ACM-LOW"]);
    expect(acmeRes.items[0].totalAvailable).toBe(0);

    const northRes = await getLowOrOutOfStockProducts({ companyId: northstarId }, { limit: 10 });
    expect(northRes.totalCount).toBe(1);
    expect(northRes.items.map((r) => r.sku)).toEqual(["NST-OUT"]);
  });

  it("getPendingOrdersAboveAmount filters by minTotal, returns totals, and never leaks other company orders", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const acmeRes = await getPendingOrdersAboveAmount(
      { companyId: acmeId },
      { minTotal: 100, limit: 10 }
    );
    expect(acmeRes.totalCount).toBe(1);
    expect(acmeRes.totalValue).toBe(150);
    expect(acmeRes.showing).toBe(1);
    expect(acmeRes.items[0].orderNumber).toBe("ORD-ACM-100");
  });

  it("getTopProducts returns only the session company's confirmed products", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const acmeRes = await getTopProducts({ companyId: acmeId }, { limit: 5 });
    expect(acmeRes.totalCount).toBe(1);
    expect(acmeRes.totalValue).toBe(60);
    expect(acmeRes.items[0].sku).toBe("ACM-OUT");

    const northRes = await getTopProducts({ companyId: northstarId }, { limit: 5 });
    expect(northRes.totalCount).toBe(1);
    expect(northRes.totalValue).toBe(1000);
    expect(northRes.items[0].sku).toBe("NST-OUT");
  });

  it("getOrderStatus refuses cross-company order lookups", async (ctx) => {
    if (replSetUnavailable) ctx.skip();

    const own = await getOrderStatus({ companyId: acmeId }, { orderNumber: "ORD-ACM-100" });
    expect(own?.orderNumber).toBe("ORD-ACM-100");

    const cross = await getOrderStatus({ companyId: acmeId }, { orderNumber: "ORD-NST-999" });
    expect(cross).toBeNull();
  });
});
