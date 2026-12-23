"use client";

import { SessionProvider } from "next-auth/react";
import { PropsWithChildren } from "react";

const AuthProvider = ({ children }: PropsWithChildren) => {
  // No new session check when a tab is shown again. If one fails, say before the
  // Wi-Fi is back, NextAuth treats the tab as signed out until a reload.
  return (
    <SessionProvider refetchOnWindowFocus={false}>{children}</SessionProvider>
  );
};

export default AuthProvider;
