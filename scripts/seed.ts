import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../src/lib/db";
import { Company } from "../src/models/Company";
import { Customer } from "../src/models/Customer";
import { Order, type OrderStatus } from "../src/models/Order";
import { Product } from "../src/models/Product";
import { Stock } from "../src/models/Stock";
import { StockHistory } from "../src/models/StockHistory";
import { User, type Role } from "../src/models/User";
import { Warehouse } from "../src/models/Warehouse";

function loadEnvFiles() {
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), filename);
    if (fs.existsSync(filePath)) {
      process.loadEnvFile(filePath);
    }
  }
}

interface SeedCompany {
  name: string;
  slug: string;
  skuPrefix: string;
  users: Array<{
    name: string;
    email: string;
    role: Role;
  }>;
  warehouses: Array<{
    name: string;
    code: string;
  }>;
}

const PRODUCT_ADJECTIVES = [
  "Essential",
  "Pro",
  "Compact",
  "Heavy-Duty",
  "Classic",
  "Eco",
  "Smart",
  "Ultra",
];

const PRODUCT_NOUNS = [
  "Barcode Scanner",
  "Thermal Printer",
  "Storage Bin",
  "Shipping Label Roll",
  "Pallet Wrap",
  "Shelf Divider",
  "Hand Truck",
  "Packing Tape",
  "Carton Sealer",
  "Scale Terminal",
  "Inventory Tag",
  "Security Seal",
  "Steel Rack",
  "Tote Box",
  "Safety Vest",
];

const SEED_COMPANIES: SeedCompany[] = [
  {
    name: "Acme Retail Group",
    slug: "acme-retail",
    skuPrefix: "ACM",
    users: [
      { name: "Acme Admin", email: "admin@acme-retail.test", role: "ADMIN" },
      { name: "Acme Sales", email: "sales@acme-retail.test", role: "SALES" },
      {
        name: "Acme Warehouse",
        email: "warehouse@acme-retail.test",
        role: "WAREHOUSE",
      },
    ],
    warehouses: [
      { name: "Main Hub", code: "WH-MAIN" },
      { name: "East Depot", code: "WH-EAST" },
    ],
  },
  {
    name: "Northstar Goods",
    slug: "northstar-goods",
    skuPrefix: "NST",
    users: [
      {
        name: "Northstar Admin",
        email: "admin@northstar-goods.test",
        role: "ADMIN",
      },
      {
        name: "Northstar Sales",
        email: "sales@northstar-goods.test",
        role: "SALES",
      },
      {
        name: "Northstar Warehouse",
        email: "warehouse@northstar-goods.test",
        role: "WAREHOUSE",
      },
    ],
    warehouses: [
      { name: "Central Hub", code: "WH-CENTRAL" },
      { name: "West Depot", code: "WH-WEST" },
    ],
  },
];

const PRODUCTS_PER_COMPANY = 120;
const CUSTOMERS_PER_COMPANY = 10;
const ORDERS_PER_COMPANY = 1050;

const SEED_ORDER_STATUSES: OrderStatus[] = [
  "DELIVERED",
  "DELIVERED",
  "DELIVERED",
  "DISPATCHED",
  "APPROVED",
  "PACKED",
  "SUBMITTED",
  "DRAFT",
  "REJECTED",
  "CANCELLED",
];

async function seed() {
  loadEnvFiles();

  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (!demoPassword) {
    throw new Error("SEED_DEMO_PASSWORD environment variable is not defined");
  }

  await connectDB();

  const passwordHash = await bcrypt.hash(demoPassword, 12);

  for (const companyData of SEED_COMPANIES) {
    const company = await Company.findOneAndUpdate(
      { slug: companyData.slug },
      {
        $set: {
          name: companyData.name,
          slug: companyData.slug,
          isActive: true,
        },
      },
      { upsert: true, returnDocument: "after" }
    );

    let adminUserId: mongoose.Types.ObjectId | null = null;
    let salesUserId: mongoose.Types.ObjectId | null = null;
    let warehouseUserId: mongoose.Types.ObjectId | null = null;
    for (const userData of companyData.users) {
      const user = await User.findOneAndUpdate(
        { email: userData.email },
        {
          $set: {
            companyId: company._id,
            name: userData.name,
            email: userData.email,
            passwordHash,
            role: userData.role,
            isActive: true,
          },
        },
        { upsert: true, returnDocument: "after" }
      );
      if (userData.role === "ADMIN") adminUserId = user._id;
      if (userData.role === "SALES") salesUserId = user._id;
      if (userData.role === "WAREHOUSE") warehouseUserId = user._id;
    }

    if (!adminUserId || !salesUserId || !warehouseUserId) {
      throw new Error(`Missing role users for ${companyData.slug}`);
    }

    const warehouses = [];
    for (const whData of companyData.warehouses) {
      const wh = await Warehouse.findOneAndUpdate(
        { companyId: company._id, code: whData.code },
        {
          $set: {
            companyId: company._id,
            name: whData.name,
            code: whData.code,
            isActive: true,
          },
        },
        { upsert: true, returnDocument: "after" }
      );
      warehouses.push(wh);
    }

    const productOps = [];
    for (let i = 1; i <= PRODUCTS_PER_COMPANY; i++) {
      const sku = `${companyData.skuPrefix}-${String(i).padStart(3, "0")}`;
      const adj = PRODUCT_ADJECTIVES[(i - 1) % PRODUCT_ADJECTIVES.length];
      const noun =
        PRODUCT_NOUNS[
          Math.floor((i - 1) / PRODUCT_ADJECTIVES.length) % PRODUCT_NOUNS.length
        ];
      const name = `${adj} ${noun} ${i}`;
      const price = Number((12.5 + ((i * 7) % 180) + 0.99).toFixed(2));
      const reorderLevel = 10 + ((i * 3) % 25);

      productOps.push({
        updateOne: {
          filter: { companyId: company._id, sku },
          update: {
            $set: {
              companyId: company._id,
              sku,
              name,
              price,
              reorderLevel,
              isActive: true,
            },
          },
          upsert: true,
        },
      });
    }
    await Product.bulkWrite(productOps);

    const products = await Product.find({
      companyId: company._id,
      sku: { $regex: `^${companyData.skuPrefix}-` },
    })
      .select("_id sku name price")
      .lean();

    const stockOps = [];
    const historyOps = [];

    for (let idx = 0; idx < products.length; idx++) {
      const product = products[idx];
      for (let wIdx = 0; wIdx < warehouses.length; wIdx++) {
        const wh = warehouses[wIdx];
        const baseOnHand =
          idx % 7 === 0 ? 4 + wIdx * 2 : 25 + ((idx * 5 + wIdx * 11) % 75);
        const baseReserved = 0;

        stockOps.push({
          updateOne: {
            filter: {
              companyId: company._id,
              productId: product._id,
              warehouseId: wh._id,
            },
            update: {
              $setOnInsert: {
                companyId: company._id,
                productId: product._id,
                warehouseId: wh._id,
                onHand: baseOnHand,
                reserved: baseReserved,
              },
            },
            upsert: true,
          },
        });

        const requestId = `seed-init-${companyData.slug}-${product.sku}-${wh.code}`;
        historyOps.push({
          updateOne: {
            filter: {
              companyId: company._id,
              requestId,
              productId: product._id,
              warehouseId: wh._id,
            },
            update: {
              $setOnInsert: {
                companyId: company._id,
                productId: product._id,
                warehouseId: wh._id,
                userId: adminUserId,
                why: "Initial seeded stock",
                units: baseOnHand,
                requestId,
              },
            },
            upsert: true,
          },
        });
      }
    }

    await Stock.bulkWrite(stockOps);
    await StockHistory.bulkWrite(historyOps);

    const customerOps = [];
    for (let c = 1; c <= CUSTOMERS_PER_COMPANY; c++) {
      const code = `${companyData.skuPrefix}-CUST-${String(c).padStart(3, "0")}`;
      customerOps.push({
        updateOne: {
          filter: { companyId: company._id, code },
          update: {
            $set: {
              companyId: company._id,
              code,
              name: `${companyData.name.split(" ")[0]} Retail Store #${c}`,
              email: `store${c}@${companyData.slug}.test`,
              phone: `555-01${String(c).padStart(2, "0")}`,
              address: `${100 + c * 10} Market Street`,
              isActive: true,
            },
          },
          upsert: true,
        },
      });
    }
    await Customer.bulkWrite(customerOps);

    const customers = await Customer.find({ companyId: company._id })
      .sort({ code: 1 })
      .select("_id")
      .lean();

    const orderOps = [];
    const baseTime = Date.now() - (ORDERS_PER_COMPANY + 2) * 3600_000;

    for (let o = 1; o <= ORDERS_PER_COMPANY; o++) {
      const orderNumber = `ORD-${companyData.skuPrefix}-${String(o).padStart(4, "0")}`;
      const customer = customers[(o - 1) % customers.length];
      const warehouse = warehouses[(o - 1) % warehouses.length];
      const status = SEED_ORDER_STATUSES[(o - 1) % SEED_ORDER_STATUSES.length];

      const prod1 = products[(o - 1) % products.length];
      const prod2 = products[(o + 3) % products.length];
      const items = [
        {
          productId: prod1._id,
          sku: prod1.sku,
          name: prod1.name,
          qty: 1 + (o % 2),
          unitPrice: prod1.price,
        },
      ];
      if (o % 3 === 0 && prod2._id.toString() !== prod1._id.toString()) {
        items.push({
          productId: prod2._id,
          sku: prod2.sku,
          name: prod2.name,
          qty: 1,
          unitPrice: prod2.price,
        });
      }

      const total = Number(
        items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0).toFixed(2)
      );
      const orderDate = new Date(baseTime + o * 3600_000);
      const timeline: Array<{
        status: OrderStatus;
        userId: mongoose.Types.ObjectId;
        time: Date;
        note: string;
      }> = [
        { status: "DRAFT", userId: salesUserId, time: orderDate, note: "" },
      ];
      const secondTime = new Date(orderDate.getTime() + 600_000);
      if (status !== "DRAFT") {
        timeline.push({
          status,
          userId:
            status === "SUBMITTED"
              ? salesUserId
              : status === "PACKED" ||
                  status === "DISPATCHED" ||
                  status === "DELIVERED"
                ? warehouseUserId
                : adminUserId,
          time: secondTime,
          note: "Seeded order",
        });
      }

      const lastTime = status !== "DRAFT" ? secondTime : orderDate;

      orderOps.push({
        updateOne: {
          filter: { companyId: company._id, orderNumber },
          update: {
            $setOnInsert: {
              companyId: company._id,
              orderNumber,
              customerId: customer._id,
              warehouseId: warehouse._id,
              items,
              total,
              status,
            },
            $set: {
              timeline,
              createdAt: orderDate,
              updatedAt: lastTime,
            },
          },
          upsert: true,
        },
      });
    }
    await Order.collection.bulkWrite(orderOps);

    // Sync Stock.reserved to equal the exact sum of APPROVED and PACKED orders
    const reservedAgg = await Order.aggregate<{
      _id: { warehouseId: mongoose.Types.ObjectId; productId: mongoose.Types.ObjectId };
      totalReserved: number;
    }>([
      {
        $match: {
          companyId: company._id,
          status: { $in: ["APPROVED", "PACKED"] },
        },
      },
      { $unwind: "$items" },
      {
        $group: {
          _id: {
            warehouseId: "$warehouseId",
            productId: "$items.productId",
          },
          totalReserved: { $sum: "$items.qty" },
        },
      },
    ]);

    const reservedMap = new Map<string, number>();
    for (const row of reservedAgg) {
      reservedMap.set(
        `${row._id.warehouseId.toString()}:${row._id.productId.toString()}`,
        row.totalReserved
      );
    }

    const companyStocks = await Stock.find({ companyId: company._id })
      .select("_id warehouseId productId onHand")
      .lean();

    const syncOps = companyStocks.map((s) => {
      const targetReserved =
        reservedMap.get(`${s.warehouseId.toString()}:${s.productId.toString()}`) ??
        0;
      const nextOnHand = Math.max(s.onHand, targetReserved);
      return {
        updateOne: {
          filter: { _id: s._id },
          update: {
            $set: {
              reserved: targetReserved,
              onHand: nextOnHand,
            },
          },
        },
      };
    });

    if (syncOps.length > 0) {
      await Stock.bulkWrite(syncOps);
    }
  }

  console.log(
    "Seed completed: 2 companies, 6 users, 4 warehouses, 240 products, 20 customers, and 2,100 orders upserted."
  );
}

seed()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
