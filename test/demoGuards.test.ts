import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as INVITE } from "@/app/api/groups/[groupId]/invitations/route";
import { POST as ACCEPT } from "@/app/api/invitations/[id]/accept/route";
import authOptions from "@/app/auth/authOptions";
import { getCurrentUser } from "@/lib/access";
import { DEMO_EMAIL } from "@/lib/demo";
import { seedDemo } from "@/lib/demoSeed";
import { sendInvitationEmail } from "@/lib/invitationEmail";
import prisma from "@/prisma/client";
import { call, createGroup, createUser, resetDb, signInAs } from "./helpers";

vi.mock("@/lib/invitationEmail", () => ({ sendInvitationEmail: vi.fn() }));

beforeEach(async () => {
  await resetDb();
  vi.mocked(sendInvitationEmail).mockReset().mockResolvedValue(undefined);
  vi.stubEnv("DEMO_ENABLED", "true");
});
afterEach(() => vi.unstubAllEnvs());

const demoUser = () =>
  prisma.user.findUniqueOrThrow({ where: { email: DEMO_EMAIL } });

describe("a login cannot be linked to the demo user", () => {
  const account = (userId: string) => ({
    userId,
    type: "oauth" as const,
    provider: "google",
    providerAccountId: `g-${userId}`,
  });

  test("the adapter refuses the demo user", async () => {
    await seedDemo(prisma);
    const demo = await demoUser();

    await expect(
      authOptions.adapter!.linkAccount!(account(demo.id))
    ).rejects.toThrow();
    expect(await prisma.account.count()).toBe(0);
  });

  test("the adapter still links a normal user", async () => {
    const ana = await createUser("ana");

    await authOptions.adapter!.linkAccount!(account(ana.id));

    expect(await prisma.account.count({ where: { userId: ana.id } })).toBe(1);
  });
});

describe("Google sign-in with a leftover demo cookie", () => {
  test("the adapter does not return the demo user, but returns others", async () => {
    await seedDemo(prisma);
    const demo = await demoUser();
    const ana = await createUser("ana");

    expect(await authOptions.adapter!.getUser!(demo.id)).toBeNull();
    expect((await authOptions.adapter!.getUser!(ana.id))?.id).toBe(ana.id);
  });
});

describe("turning the demo off", () => {
  test("ends a demo session, and leaves other sessions alone", async () => {
    await seedDemo(prisma);
    const ana = await createUser("ana");

    signInAs(await demoUser());
    expect((await getCurrentUser())?.email).toBe(DEMO_EMAIL);

    vi.stubEnv("DEMO_ENABLED", "");
    expect(await getCurrentUser()).toBeNull();

    signInAs(ana);
    expect((await getCurrentUser())?.id).toBe(ana.id);
  });
});

describe("invitations and the demo address", () => {
  test("the demo user cannot accept an invite", async () => {
    await seedDemo(prisma);
    const demo = await demoUser();
    const ana = await createUser("ana");
    const group = await createGroup(ana);
    const invitation = await prisma.invitation.create({
      data: {
        groupId: group.id,
        email: DEMO_EMAIL,
        invitedById: ana.id,
        expiresAt: new Date(Date.now() + 60_000),
        lastSentAt: new Date(),
      },
    });
    signInAs(demo);

    const res = await call(ACCEPT, { params: { id: invitation.id } });

    expect(res.status).toBe(403);
    expect(
      await prisma.groupMember.count({
        where: { groupId: group.id, userId: demo.id },
      })
    ).toBe(0);
  });

  test("nobody can invite the demo address", async () => {
    const ana = await createUser("ana");
    const group = await createGroup(ana);
    signInAs(ana);

    const res = await call(INVITE, {
      params: { groupId: String(group.id) },
      body: { email: DEMO_EMAIL },
    });

    expect(res.status).toBe(403);
    expect(await prisma.invitation.count()).toBe(0);
    expect(sendInvitationEmail).not.toHaveBeenCalled();
  });
});
