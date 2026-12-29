import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../src/lib/db";
import { Company } from "../src/models/Company";
import { User, type Role } from "../src/models/User";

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
  users: Array<{
    name: string;
    email: string;
    role: Role;
  }>;
}

const SEED_COMPANIES: SeedCompany[] = [
  {
    name: "Acme Retail Group",
    slug: "acme-retail",
    users: [
      { name: "Acme Admin", email: "admin@acme-retail.test", role: "ADMIN" },
      { name: "Acme Sales", email: "sales@acme-retail.test", role: "SALES" },
      {
        name: "Acme Warehouse",
        email: "warehouse@acme-retail.test",
        role: "WAREHOUSE",
      },
    ],
  },
  {
    name: "Northstar Goods",
    slug: "northstar-goods",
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
  },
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

    for (const userData of companyData.users) {
      await User.findOneAndUpdate(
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
    }
  }

  console.log("Seed completed: 2 companies and 6 users upserted.");
}

seed()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
