import { readFileSync } from "node:fs";
import { beforeEach, expect, it } from "vitest";
import prisma from "@/prisma/client";
import { createGroup, createIssue, createUser, resetDb } from "./helpers";

const MIGRATION =
  "prisma/migrations/20261222100100_backfill_group_members/migration.sql";

beforeEach(resetDb);

it("gives existing creators, authors and assignees access to their groups", async () => {
  const ana = await createUser("ana");
  const ben = await createUser("ben");
  const cat = await createUser("cat");
  const group = await createGroup(ana);
  await createIssue({ group, author: ana });
  await createIssue({ group, author: ben, assignee: cat });
  await prisma.groupMember.deleteMany();

  const sql = readFileSync(MIGRATION, "utf8");
  await prisma.$executeRawUnsafe(sql);
  await prisma.$executeRawUnsafe(sql);

  const members = await prisma.groupMember.findMany({
    include: { user: true },
    orderBy: { user: { name: "asc" } },
  });
  expect(members.map((m) => ({ user: m.user.name, role: m.role }))).toEqual([
    { user: "ana", role: "OWNER" },
    { user: "ben", role: "MEMBER" },
    { user: "cat", role: "MEMBER" },
  ]);
});
