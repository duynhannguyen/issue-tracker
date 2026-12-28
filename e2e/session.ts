import { PrismaClient, type User } from "@prisma/client";
import type { BrowserContext } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { weekStartOf } from "../lib/week";
import { weekSeenKey } from "../lib/weekSeen";

/** The secret of the server under test. */
export const authSecret = () =>
  process.env.NEXTAUTH_SECRET || "e2e-secret-of-at-least-32-letters-long";

/**
 * Signs the browser in as a test user who is not the demo user, with no tokens
 * left from earlier runs.
 */
export async function signInAsTestUser(
  context: BrowserContext,
  name: string
): Promise<User> {
  const url = process.env.TEST_DATABASE_URL!;
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  const email = `${name}@test.dev`;
  const user = await prisma.user.upsert({
    where: { email },
    create: { name, email },
    update: {},
  });
  await prisma.apiToken.deleteMany({ where: { userId: user.id } });
  await prisma.$disconnect();

  const value = await encode({
    token: { sub: user.id, name: user.name, email: user.email },
    secret: authSecret(),
  });
  // Keeps the weekly dialog out of the way.
  await context.addInitScript(
    ([key, week]) => localStorage.setItem(key, week),
    [weekSeenKey(user.id), weekStartOf(new Date())],
  );
  await context.addCookies([
    {
      name: "next-auth.session-token",
      value,
      domain: "localhost",
      path: "/",
    },
  ]);
  return user;
}
