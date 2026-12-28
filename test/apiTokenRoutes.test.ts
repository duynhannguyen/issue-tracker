import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { createToken, createUser, call, resetDb, signInAs } from "./helpers";

// These authenticate by their own means and never read an API token.
const EXEMPT = ["auth/[...nextauth]", "cron/"];

const OPEN = [
  "GET /api/groups",
  "GET /api/groups/[groupId]/labels",
  "GET /api/groups/[groupId]/members",
  "GET /api/issue",
  "GET /api/issue/[id]",
  "GET /api/issue/[id]/activity",
  "GET /api/me",
  "PATCH /api/issue/[id]",
  "POST /api/issue",
  "POST /api/issue/[id]/comments",
];

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return routeFiles(file);
    return entry.name === "route.ts" ? [file] : [];
  });
}

test("only the listed handlers accept an API token", async () => {
  await resetDb();
  const user = await createUser("walker");
  const raw = await createToken(user);
  // Without a session a closed handler would answer 401 for the wrong reason.
  signInAs(user);

  const accepted: string[] = [];
  const files = routeFiles("app/api").filter(
    (file) => !EXEMPT.some((name) => file.startsWith(`app/api/${name}`))
  );
  for (const file of files) {
    const route = await import(pathToFileURL(path.resolve(file)).href);
    const url = file.slice("app".length, -"/route.ts".length);
    const params = Object.fromEntries(
      Array.from(url.matchAll(/\[(\w+)\]/g), ([, name]) => [name, "999999"])
    );
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
      if (!route[method]) continue;
      const { status } = await call(route[method], {
        params,
        body: {},
        headers: { authorization: `Bearer ${raw}` },
      });
      if (status !== 401) accepted.push(`${method} ${url}`);
    }
  }

  expect(accepted.sort()).toEqual([...OPEN].sort());
}, 30_000);
