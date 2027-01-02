import "./base.css";
import "@radix-ui/themes/styles.css";
import "../theme-config.css";
import "./globals.css";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import NavBar from "./NavBar";
import WeekSummaryDialog from "./_components/WeekSummaryDialog";
import { Container, Theme } from "@radix-ui/themes";
import { ThemeProvider } from "next-themes";
import AuthProvider from "./auth/Provider";
import QueryClientProvider from "./QueryClientProvider";
import RealtimeProvider from "./_realtime/RealtimeProvider";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Issue Tracker",
  description: "Report, assign and discuss issues with your group",
  openGraph: { type: "website", siteName: "Issue Tracker" },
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
              <ThemeProvider
                attribute="class"
                defaultTheme="system"
                enableSystem
                disableTransitionOnChange
              >
                <Theme
                  appearance="inherit"
                  accentColor="amber"
                  grayColor="slate"
                >
                  <NavBar />
                  <main className="p-5">
                    <Container>{children}</Container>
                  </main>
                  <WeekSummaryDialog />
                </Theme>
              </ThemeProvider>
            </RealtimeProvider>
          </QueryClientProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
