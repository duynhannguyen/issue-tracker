import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { resolveTestDatabase } from "./test/testDatabase.mts";

for (const file of [".env.test.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}
// The tests reseed the demo, so they must never reach real data.
const database = resolveTestDatabase(process.env);

// Port 3100, so a dev server on port 3000 (with the dev database) is never reused.
const port = 3100;
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run start -- -p ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: database,
      DIRECT_URL: database,
      NEXTAUTH_URL: baseURL,
      NEXTAUTH_SECRET:
        process.env.NEXTAUTH_SECRET || "e2e-secret-of-at-least-32-letters-long",
      GOOGLE_CLIENT_ID: "e2e",
      GOOGLE_CLIENT_SECRET: "e2e",
      DEMO_ENABLED: "true",
      NEXT_PUBLIC_URL: baseURL,
      NEXT_PUBLIC_SOCKET_URL: "http://localhost:3001",
      SOCKET_SECRET: "e2e-socket-secret-of-32-letters!!",
    },
  },
});
