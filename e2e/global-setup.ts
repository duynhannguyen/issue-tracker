import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { seedDemo } from "../lib/demoSeed";

// Runs once before all tests: migrate the test database, then seed the demo.
export default async function globalSetup() {
  const url = process.env.TEST_DATABASE_URL!;
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    {
      env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
      stdio: ["ignore", "ignore", "inherit"],
    }
  );
  const prisma = new PrismaClient({ datasourceUrl: url });
  try {
    await seedDemo(prisma);
  } finally {
    await prisma.$disconnect();
  }
}
