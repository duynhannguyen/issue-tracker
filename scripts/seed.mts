// Fills the local database with the demo group.
// Usage: npm run db:seed. You can run it again: it starts from a clean demo.
import { PrismaClient } from "@prisma/client";
import { seedDemo } from "../lib/demoSeed";

const host = new URL(process.env.DATABASE_URL!).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) {
  console.error("Refusing to run: DATABASE_URL is not a local database.");
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  const { groupId, issueCount } = await seedDemo(prisma);
  console.log(`Demo group ${groupId} has ${issueCount} issues.`);
} finally {
  await prisma.$disconnect();
}
