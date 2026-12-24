import type { User } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as INVITE } from "@/app/api/groups/[groupId]/invitations/route";
import { POST as CREATE_GROUP } from "@/app/api/groups/route";
import { DEMO_EMAIL, DEMO_GROUP_NAME } from "@/lib/demo";
import { seedDemo } from "@/lib/demoSeed";
import { sendInvitationEmail } from "@/lib/invitationEmail";
import prisma from "@/prisma/client";
import { call, createGroup, createUser, resetDb, signInAs } from "./helpers";

vi.mock("@/lib/invitationEmail", () => ({ sendInvitationEmail: vi.fn() }));

afterEach(() => vi.unstubAllEnvs());

beforeEach(async () => {
  await resetDb();
  vi.stubEnv("DEMO_ENABLED", "true");
  vi.mocked(sendInvitationEmail).mockReset().mockResolvedValue(undefined);
});

describe("the demo user", () => {
  let demo: User;
  let groupId: number;
  beforeEach(async () => {
    await seedDemo(prisma);
    demo = await prisma.user.findUniqueOrThrow({ where: { email: DEMO_EMAIL } });
    groupId = (
      await prisma.group.findFirstOrThrow({ where: { name: DEMO_GROUP_NAME } })
    ).id;
    signInAs(demo);
  });

  test("cannot invite", async () => {
    const res = await call(INVITE, {
      params: { groupId: String(groupId) },
      body: { email: "x@example.com" },
    });

    expect(res.status).toBe(403);
    expect(res.json.error).toBe("Invites are turned off in the demo.");
    expect(await prisma.invitation.count()).toBe(0);
    expect(await prisma.invitationSend.count()).toBe(0);
    expect(sendInvitationEmail).not.toHaveBeenCalled();
  });

  test("cannot create a group", async () => {
    const before = await prisma.group.count();
    const res = await call(CREATE_GROUP, { body: { groupName: "Mine" } });

    expect(res.status).toBe(403);
    expect(res.json.error).toBe("New groups are turned off in the demo.");
    expect(await prisma.group.count()).toBe(before);
  });
});

describe("a normal owner", () => {
  test("can still invite and create a group", async () => {
    const ana = await createUser("ana");
    const group = await createGroup(ana);
    signInAs(ana);

    const invite = await call(INVITE, {
      params: { groupId: String(group.id) },
      body: { email: "hoa@test.dev" },
    });
    const created = await call(CREATE_GROUP, { body: { groupName: "Mine" } });

    expect(invite.status).toBe(201);
    expect(created.status).toBe(201);
  });
});
