import { existsSync } from "node:fs";

export function resolveTestDatabase(
  env: Record<string, string | undefined>
): string {
  const url = env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error("Set TEST_DATABASE_URL in .env.test.local to run tests.");
  }
  // Tests delete every row, so they must never reach real data.
  const { hostname, pathname } = new URL(url);
  const isLocal = ["127.0.0.1", "localhost"].includes(hostname);
  if (!isLocal || !pathname.endsWith("_test")) {
    throw new Error(
      'TEST_DATABASE_URL must be a local database whose name ends in "_test".'
    );
  }
  return url;
}

export function loadTestDatabase(): string {
  for (const file of [".env.test.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
  return resolveTestDatabase(process.env);
}
