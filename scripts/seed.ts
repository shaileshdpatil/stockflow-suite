import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../src/lib/db";
import { Company } from "../src/models/Company";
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
      if (userData.role === "ADMIN") {
        adminUserId = user._id;
      }
    }

    if (!adminUserId) {
      throw new Error(`Missing ADMIN user for ${companyData.slug}`);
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
      .select("_id sku")
      .lean();

    const stockOps = [];
    const historyOps = [];

    for (let idx = 0; idx < products.length; idx++) {
      const product = products[idx];
      for (let wIdx = 0; wIdx < warehouses.length; wIdx++) {
        const wh = warehouses[wIdx];
        const baseOnHand =
          idx % 7 === 0 ? 4 + wIdx * 2 : 25 + ((idx * 5 + wIdx * 11) % 75);
        const baseReserved = idx % 4 === 0 ? 2 + wIdx : 0;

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
  }

  console.log(
    "Seed completed: 2 companies, 6 users, 4 warehouses, and 240 products with stock and history upserted."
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
