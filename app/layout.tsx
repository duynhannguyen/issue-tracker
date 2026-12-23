import "./base.css";
import "@radix-ui/themes/styles.css";
import "../theme-config.css";
import "./globals.css";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import NavBar from "./NavBar";
import { Container, Theme } from "@radix-ui/themes";
import AuthProvider from "./auth/Provider";
import QueryClientProvider from "./QueryClientProvider";
import RealtimeProvider from "./_realtime/RealtimeProvider";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Issue Tracker",
  description: "Report, assign and discuss issues with your group",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
    >
      <body className={inter.variable}>
        <AuthProvider>
          <QueryClientProvider>
            <RealtimeProvider>
              <Theme
                accentColor="amber"
                grayColor="slate"
              >
                <NavBar />
                <main className="p-5">
                  <Container>{children}</Container>
                </main>
              </Theme>
            </RealtimeProvider>
          </QueryClientProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
