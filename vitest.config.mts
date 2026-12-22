import path from "node:path";
import { defineConfig } from "vitest/config";
import { loadTestDatabase } from "./test/testDatabase.mts";

const url = loadTestDatabase();

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // Every test file shares one database.
    fileParallelism: false,
    globalSetup: "./test/globalSetup.ts",
    setupFiles: ["./test/setup.ts"],
    env: {
      DATABASE_URL: url,
      DIRECT_URL: url,
      NEXT_PUBLIC_URL: "http://localhost:3000",
      // Tests fake `fetch`, so nothing is sent to this address.
      NEXT_PUBLIC_SOCKET_URL: "http://socket.test",
      SOCKET_SECRET: "test-socket-secret-of-32-letters",
    },
  },
});
