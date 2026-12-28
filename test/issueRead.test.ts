import { beforeEach, describe, expect, test } from "vitest";
import { GET as ONE } from "@/app/api/issue/[id]/route";
import { GET as LIST } from "@/app/api/issue/route";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createToken,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

beforeEach(resetDb);

async function setup() {
  const owner = await createUser("owner");
  const member = await createUser("member");
  const outsider = await createUser("outsider");
  const group = await createGroup(owner, [member]);
  const other = await createGroup(outsider);
  const label = (groupId: number, name: string) =>
    prisma.label.create({ data: { groupId, name, color: "red" } });
  const bug = await label(group.id, "Bug");
  const api = await label(group.id, "Api");
  const foreign = await label(other.id, "Foreign");
  return { owner, member, outsider, group, bug, api, foreign };
}

const list = (query: string, headers?: Record<string, string>) =>
  call(LIST, { query, headers });

describe("who can list", () => {
  test("signed out gets 401 and an outsider gets 404", async () => {
    const { group, outsider } = await setup();

    expect((await list(`?groupId=${group.id}`)).status).toBe(401);
    signInAs(outsider);
    expect((await list(`?groupId=${group.id}`)).status).toBe(404);
  });

  test("a request without a groupId is refused", async () => {
    const { owner } = await setup();
    signInAs(owner);

    expect((await list("")).status).toBe(400);
  });

  test("a token can list and view", async () => {
    const { owner, group } = await setup();
    const issue = await createIssue({ group, author: owner });
    const headers = { authorization: `Bearer ${await createToken(owner)}` };

    const rows = await list(`?groupId=${group.id}`, headers);
    const one = await call(ONE, { params: { id: String(issue.id) }, headers });

    expect(rows.json.total).toBe(1);
    expect(one.json.issue.id).toBe(issue.id);
  });
});

describe("pages", () => {
  test("20 rows by default, newest first", async () => {
    const { owner, group } = await setup();
    for (let i = 0; i < 21; i++) {
      await prisma.issue.create({
        data: {
          title: `Issue ${i}`,
          description: "x",
          groupId: group.id,
          authorId: owner.id,
          createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
        },
      });
    }
    signInAs(owner);

    const first = (await list(`?groupId=${group.id}`)).json;
    const second = (await list(`?groupId=${group.id}&page=2`)).json;
    const ninth = (await list(`?groupId=${group.id}&page=9`)).json;

    expect(first).toMatchObject({ total: 21, page: 1, limit: 20 });
    expect(first.issues).toHaveLength(20);
    expect(first.issues[0].title).toBe("Issue 20");
    expect(second.issues).toHaveLength(1);
    expect(ninth).toMatchObject({ total: 21, issues: [] });
  });
});

describe("filters", () => {
  async function seed() {
    const world = await setup();
    const { owner, member, group, bug } = world;
    const base = { description: "x", groupId: group.id, authorId: owner.id };
    await prisma.issue.create({
      data: {
        ...base,
        title: "a login",
        priority: "HIGH",
        assignedToUserId: owner.id,
        dueDate: new Date("2020-01-01"),
        labels: { create: { labelId: bug.id } },
      },
    });
    await prisma.issue.create({
      data: { ...base, title: "b", assignedToUserId: member.id },
    });
    await prisma.issue.create({
      data: { ...base, title: "c", status: "CLOSED" },
    });
    signInAs(owner);
    return world;
  }

  const titles = async (groupId: number, query: string) => {
    const res = await list(`?groupId=${groupId}&orderBy=title&dir=asc&${query}`);
    return res.json.issues.map((i: { title: string }) => i.title);
  };

  test("each filter narrows the list", async () => {
    const { group, member, bug } = await seed();
    const cases: [string, string[]][] = [
      ["status=OPEN", ["a login", "b"]],
      ["priority=HIGH", ["a login"]],
      ["assignee=me", ["a login"]],
      ["assignee=unassigned", ["c"]],
      [`assignee=${member.id}`, ["b"]],
      [`label=${bug.id}`, ["a login"]],
      ["due=overdue", ["a login"]],
      ["q=login", ["a login"]],
    ];

    for (const [query, expected] of cases) {
      expect(await titles(group.id, query), query).toEqual(expected);
    }
  });

  test("the list can be sorted", async () => {
    const { group } = await seed();

    const res = await list(`?groupId=${group.id}&orderBy=title&dir=desc`);

    expect(res.json.issues.map((i: { title: string }) => i.title)).toEqual([
      "c",
      "b",
      "a login",
    ]);
  });

  test("a filter the server does not know is refused", async () => {
    const { group, outsider, foreign } = await seed();
    const bad = [
      "status=DONE",
      "status=",
      "priority=URGENT",
      "due=later",
      "assignee=",
      `assignee=${outsider.id}`,
      "label=abc",
      `label=${foreign.id}`,
      "q=%20",
      `q=${"a".repeat(101)}`,
      "q=a%00",
      "orderBy=password",
      "dir=up",
      "page=0",
      "page=1000001",
      "limit=0",
      "limit=51",
      "assigned=me",
      "status=OPEN&status=CLOSED",
    ];

    for (const query of bad) {
      const res = await list(`?groupId=${group.id}&${query}`);
      expect(res.status, query).toBe(400);
    }
  });

  test("a row has no description and only public user fields", async () => {
    const { group } = await seed();

    const [row] = (await list(`?groupId=${group.id}`)).json.issues;

    expect(row).not.toHaveProperty("description");
    expect(Object.keys(row.author).sort()).toEqual([
      "email",
      "id",
      "image",
      "name",
    ]);
  });
});

describe("one issue", () => {
  test("has every field, with sorted labels", async () => {
    const { owner, group, bug, api } = await setup();
    const issue = await prisma.issue.create({
      data: {
        title: "T",
        description: "D",
        groupId: group.id,
        authorId: owner.id,
        dueDate: new Date("2026-12-30"),
        labels: { create: [{ labelId: bug.id }, { labelId: api.id }] },
      },
    });
    signInAs(owner);

    const res = await call(ONE, { params: { id: String(issue.id) } });

    const user = {
      id: owner.id,
      name: "owner",
      email: "owner@test.dev",
      image: null,
    };
    expect(res.json.issue).toEqual({
      id: issue.id,
      groupId: group.id,
      title: "T",
      description: "D",
      status: "OPEN",
      priority: "MEDIUM",
      dueDate: "2026-12-30",
      labels: [
        { id: api.id, name: "Api", color: "red" },
        { id: bug.id, name: "Bug", color: "red" },
      ],
      author: user,
      assignee: null,
      createdAt: issue.createdAt.toISOString(),
      updatedAt: issue.updatedAt.toISOString(),
    });
  });

  test("an outsider and an unknown id get 404", async () => {
    const { owner, outsider, group } = await setup();
    const issue = await createIssue({ group, author: owner });
    signInAs(outsider);

    for (const id of [String(issue.id), "999999"]) {
      expect((await call(ONE, { params: { id } })).status).toBe(404);
    }
  });
});
