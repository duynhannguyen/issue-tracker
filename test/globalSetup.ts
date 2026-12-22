import { execFileSync } from "node:child_process";
import { loadTestDatabase } from "./testDatabase.mts";

export default function setup() {
  const url = loadTestDatabase();
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    {
      env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
      stdio: ["ignore", "ignore", "inherit"],
    }
  );
}
