import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import prisma from "@/prisma/client";
import { demoEnabled } from "@/lib/demo";
import { demoProvider } from "./demoProvider";
import { NextAuthOptions } from "next-auth";
const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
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
