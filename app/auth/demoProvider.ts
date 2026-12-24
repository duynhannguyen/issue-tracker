import Credentials from "next-auth/providers/credentials";
import prisma from "@/prisma/client";
import { DEMO_EMAIL } from "@/lib/demo";

/** The shared demo user, or null when the demo data does not exist yet. */
export async function authorizeDemo() {
  const user = await prisma.user.findUnique({
    where: { email: DEMO_EMAIL },
    select: { id: true, name: true, email: true },
  });
  return user;
}

/** Signs in as the demo user with no password. Only added when the demo is on. */
export function demoProvider() {
  return Credentials({
    id: "demo",
    name: "Demo",
    credentials: {},
    authorize: authorizeDemo,
  });
}
