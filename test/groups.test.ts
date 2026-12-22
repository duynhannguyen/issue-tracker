import { beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/groups/route";
import prisma from "@/prisma/client";
import { call, createGroup, createUser, resetDb, signInAs } from "./helpers";

beforeEach(resetDb);

const mobile = { groupName: "Mobile", color: "#112233" };

describe("POST /api/groups", () => {
  it("creates the group with its creator as owner", async () => {
    const ana = await createUser("ana");
    signInAs(ana);
    const { status, json } = await call(POST, { body: mobile });
    expect(status).toBe(201);
    expect(json.group).toMatchObject({ name: "Mobile", color: "#112233" });
    expect(
      await prisma.groupMember.findMany({ where: { groupId: json.group.id } })
    ).toMatchObject([{ userId: ana.id, role: "OWNER" }]);
  });

  it("rejects a name the caller already uses, but not one a stranger uses", async () => {
    signInAs(await createUser("ana"));
    await call(POST, { body: mobile });
    expect(await call(POST, { body: mobile })).toEqual({
      status: 400,
      json: { error: "You already have a group with this name" },
    });
    signInAs(await createUser("ben"));
    expect((await call(POST, { body: mobile })).status).toBe(201);
  });

  it.each([
    ["a blank name", { groupName: "   " }],
    ["a color that is not a hex code", { groupName: "Mobile", color: "red;}" }],
  ])("rejects %s", async (_, body) => {
    signInAs(await createUser("ana"));
    expect((await call(POST, { body })).status).toBe(400);
    expect(await prisma.group.count()).toBe(0);
  });

  it("rejects signed-out visitors", async () => {
    expect((await call(POST, { body: mobile })).status).toBe(401);
  });
});

it("GET /api/groups lists only the caller's groups", async () => {
  const ana = await createUser("ana");
  const ben = await createUser("ben");
  await createGroup(ana);
  const shared = await createGroup(ana, [ben]);
  signInAs(ben);
  const { json } = await call(GET);
  expect(json.groups.map((g: { id: number }) => g.id)).toEqual([shared.id]);
});
