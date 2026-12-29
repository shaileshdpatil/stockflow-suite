import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  InsufficientStockError,
  InventoryNotFoundError,
  adjustStock,
} from "../src/lib/inventory/stock-service";
import { Company } from "../src/models/Company";
import { Product } from "../src/models/Product";
import { Stock } from "../src/models/Stock";
import { StockHistory } from "../src/models/StockHistory";
import { User } from "../src/models/User";
import { Warehouse } from "../src/models/Warehouse";

let replSet: MongoMemoryReplSet | null = null;
let replSetUnavailable = false;

describe("adjustStock (transactional stock service)", () => {
  let companyId: string;
  let otherCompanyId: string;
  let userId: string;
  let productId: string;
  let warehouseId: string;

  beforeAll(async () => {
    try {
      replSet = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
      });
      await mongoose.connect(replSet.getUri());
      await Promise.all([
        Company.init(),
        User.init(),
        Product.init(),
        Warehouse.init(),
        Stock.init(),
        StockHistory.init(),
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
      Product.deleteMany({}),
      Warehouse.deleteMany({}),
      Stock.deleteMany({}),
      StockHistory.deleteMany({}),
    ]);

    const [company, otherCompany] = await Company.create([
      { name: "Acme", slug: "acme", isActive: true },
      { name: "Other", slug: "other", isActive: true },
    ]);

    const user = await User.create({
      companyId: company._id,
      name: "Warehouse User",
      email: "wh@acme.test",
      passwordHash: "hashed",
      role: "WAREHOUSE",
      isActive: true,
    });

    const product = await Product.create({
      companyId: company._id,
      sku: "ACM-001",
      name: "Barcode Scanner",
      price: 49.99,
      reorderLevel: 5,
    });

    const warehouse = await Warehouse.create({
      companyId: company._id,
      name: "Main Hub",
      code: "WH-MAIN",
    });

    await Stock.create({
      companyId: company._id,
      productId: product._id,
      warehouseId: warehouse._id,
      onHand: 10,
      reserved: 4,
    });

    companyId = company._id.toString();
    otherCompanyId = otherCompany._id.toString();
    userId = user._id.toString();
    productId = product._id.toString();
    warehouseId = warehouse._id.toString();
  });

  it("saves stock and history together in one transaction", async (ctx) => {
    if (replSetUnavailable) ctx.skip();
    const res = await adjustStock({
      companyId,
      productId,
      warehouseId,
      userId,
      units: 5,
      why: "Restock shipment",
      requestId: "req-1",
    });

    expect(res).toEqual({
      applied: true,
      onHand: 15,
      reserved: 4,
      available: 11,
    });

    const stock = await Stock.findOne({ companyId, productId, warehouseId }).lean();
    const history = await StockHistory.find({ companyId, productId, warehouseId }).lean();

    expect(stock?.onHand).toBe(15);
    expect(history).toHaveLength(1);
    expect(history[0].units).toBe(5);
    expect(history[0].why).toBe("Restock shipment");
    expect(history[0].userId.toString()).toBe(userId);
  });

  it("rolls back stock if history creation fails", async (ctx) => {
    if (replSetUnavailable) ctx.skip();
    const spy = vi
      .spyOn(StockHistory, "create")
      .mockRejectedValueOnce(new Error("Simulated history write failure"));

    await expect(
      adjustStock({
        companyId,
        productId,
        warehouseId,
        userId,
        units: 8,
        why: "Should roll back",
        requestId: "req-rollback",
      })
    ).rejects.toThrow("Simulated history write failure");

    spy.mockRestore();

    const stock = await Stock.findOne({ companyId, productId, warehouseId }).lean();
    const history = await StockHistory.find({ companyId }).lean();

    expect(stock?.onHand).toBe(10);
    expect(history).toHaveLength(0);
  });

  it("never lets available stock (onHand - reserved) go below zero", async (ctx) => {
    if (replSetUnavailable) ctx.skip();
    await expect(
      adjustStock({
        companyId,
        productId,
        warehouseId,
        userId,
        units: -7,
        why: "Damaged goods",
        requestId: "req-too-low",
      })
    ).rejects.toThrow(InsufficientStockError);

    const stock = await Stock.findOne({ companyId, productId, warehouseId }).lean();
    const history = await StockHistory.find({ companyId }).lean();

    expect(stock?.onHand).toBe(10);
    expect(history).toHaveLength(0);
  });

  it("prevents available stock from going below zero under two concurrent adjustments", async (ctx) => {
    if (replSetUnavailable) ctx.skip();
    const results = await Promise.allSettled([
      adjustStock({
        companyId,
        productId,
        warehouseId,
        userId,
        units: -4,
        why: "Concurrent pull A",
        requestId: "req-conc-a",
      }),
      adjustStock({
        companyId,
        productId,
        warehouseId,
        userId,
        units: -4,
        why: "Concurrent pull B",
        requestId: "req-conc-b",
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    const stock = await Stock.findOne({ companyId, productId, warehouseId }).lean();
    const history = await StockHistory.find({ companyId }).lean();

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(stock?.onHand).toBe(6);
    expect((stock?.onHand ?? 0) - (stock?.reserved ?? 0)).toBeGreaterThanOrEqual(0);
    expect(history).toHaveLength(1);
  });

  it("does nothing on retry with the same requestId", async (ctx) => {
    if (replSetUnavailable) ctx.skip();
    const first = await adjustStock({
      companyId,
      productId,
      warehouseId,
      userId,
      units: -3,
      why: "Cycle count",
      requestId: "req-idempotent",
    });

    const second = await adjustStock({
      companyId,
      productId,
      warehouseId,
      userId,
      units: -3,
      why: "Cycle count",
      requestId: "req-idempotent",
    });

    expect(first.applied).toBe(true);
    expect(first.onHand).toBe(7);
    expect(second.applied).toBe(false);
    expect(second.onHand).toBe(7);

    const history = await StockHistory.find({
      companyId,
      requestId: "req-idempotent",
    }).lean();
    expect(history).toHaveLength(1);
  });

  it("rejects cross-tenant product/warehouse access", async (ctx) => {
    if (replSetUnavailable) ctx.skip();
    await expect(
      adjustStock({
        companyId: otherCompanyId,
        productId,
        warehouseId,
        userId,
        units: 5,
        why: "Cross-tenant attempt",
        requestId: "req-cross",
      })
    ).rejects.toThrow(InventoryNotFoundError);
  });
});
