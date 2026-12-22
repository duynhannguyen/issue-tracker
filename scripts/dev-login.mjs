// Prints a session cookie for a local test user, so you can try the app
// with several accounts without Google. Usage: npm run db:login ana
import { PrismaClient } from "@prisma/client";
import jwt from "next-auth/jwt";

const NAMES = ["ana", "ben", "cat"];
const name = process.argv[2];

const host = new URL(process.env.DATABASE_URL).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) {
  console.error("Refusing to run: DATABASE_URL is not a local database.");
  process.exit(1);
}
if (!NAMES.includes(name)) {
  console.error(`Usage: npm run db:login <${NAMES.join("|")}>`);
  process.exit(1);
}

const prisma = new PrismaClient();
for (const user of NAMES) {
  const email = `${user}@test.dev`;
  await prisma.user.upsert({
    where: { email },
    create: { name: user, email },
    update: {},
  });
}
const user = await prisma.user.findUniqueOrThrow({
  where: { email: `${name}@test.dev` },
});
await prisma.$disconnect();

const token = await jwt.encode({
  token: { sub: user.id, name: user.name, email: user.email },
  secret: process.env.NEXTAUTH_SECRET,
});
console.log("Cookie name:  next-auth.session-token");
console.log(`Cookie value: ${token}`);
