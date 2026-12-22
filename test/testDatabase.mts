import { existsSync } from "node:fs";

export function resolveTestDatabase(
  env: Record<string, string | undefined>
): string {
  const url = env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error("Set TEST_DATABASE_URL in .env.test.local to run tests.");
  }
  // Tests truncate every table, so they must never touch the app's data.
  if (url === env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL is the same as DATABASE_URL.");
  }
  return url;
}

export function loadTestDatabase(): string {
  for (const file of [".env.test.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
  return resolveTestDatabase(process.env);
}
