import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import prisma from "@/prisma/client";
import { demoEnabled, isDemoUser } from "@/lib/demo";
import { demoProvider } from "./demoProvider";
import { NextAuthOptions } from "next-auth";
import type { Adapter, AdapterAccount } from "next-auth/adapters";
const baseAdapter: Adapter = PrismaAdapter(prisma);

const authOptions: NextAuthOptions = {
  adapter: {
    ...baseAdapter,
    // NextAuth calls this when it signs someone in who has an old session
    // cookie. With no demo user here, a leftover demo cookie cannot take over a
    // Google sign-in.
    async getUser(id: string) {
      const user = await baseAdapter.getUser!(id);
      return isDemoUser(user) ? null : user;
    },
    // A visitor who is signed in as the demo user and then uses Google would
    // otherwise link that Google login to the shared demo user.
    async linkAccount(account: AdapterAccount) {
      const user = await baseAdapter.getUser!(account.userId);
      if (isDemoUser(user)) {
        throw new Error("A login cannot be linked to the demo user");
      }
      return baseAdapter.linkAccount!(account);
    },
  },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    ...(demoEnabled() ? [demoProvider()] : []),
  ],

  session: {
    strategy: "jwt",
  },
  callbacks: {
    async session({ session, token }) {
      if (session.user && token.sub) {
        const addUserIdToSession = {
          ...session,
          user: { ...session.user, id: token.sub },
        };

        session = addUserIdToSession;
      }

      return session;
    },
  },
};

export default authOptions;
