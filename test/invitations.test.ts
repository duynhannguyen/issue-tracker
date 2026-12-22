import type { Group, User } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/groups/[groupId]/invitations/route";
import { POST as ACCEPT } from "@/app/api/invitations/[id]/accept/route";
import { POST as DECLINE } from "@/app/api/invitations/[id]/decline/route";
import { DELETE } from "@/app/api/invitations/[id]/route";
import { removeMember } from "@/lib/groups";
import { sendInvitationEmail } from "@/lib/invitationEmail";
import prisma from "@/prisma/client";
import { call, createGroup, createUser, resetDb, signInAs } from "./helpers";

vi.mock("@/lib/invitationEmail", () => ({ sendInvitationEmail: vi.fn() }));

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

let ana: User, ben: User, hoa: User, dan: User, group: Group;

beforeEach(async () => {
  await resetDb();
  vi.mocked(sendInvitationEmail).mockReset().mockResolvedValue(undefined);
  ana = await createUser("ana");
  ben = await createUser("ben");
  hoa = await createUser("hoa");
  dan = await createUser("dan");
  group = await createGroup(ana, [ben]);
  signInAs(ana);
});

const invite = (email = "hoa@test.dev") =>
  call(POST, { params: { groupId: String(group.id) }, body: { email } });
const list = () => call(GET, { params: { groupId: String(group.id) } });
const cancel = (id: string) => call(DELETE, { params: { id } });
const accept = (id: string) => call(ACCEPT, { params: { id } });
const decline = (id: string) => call(DECLINE, { params: { id } });

const find = (id: string) =>
  prisma.invitation.findUniqueOrThrow({ where: { id } });
const age = (id: string, ms: number) =>
  prisma.invitation.update({
    where: { id },
    data: { lastSentAt: new Date(Date.now() - ms) },
  });
const expire = (id: string) =>
  prisma.invitation.update({
    where: { id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
const membership = (user: User) =>
  prisma.groupMember.findMany({ where: { groupId: group.id, userId: user.id } });

describe("inviting", () => {
  it("saves a normalized 7-day invite and emails its link", async () => {
    const before = Date.now();
    const { status, json } = await invite(" Hoa@Test.dev ");
    expect(status).toBe(201);
    expect(json.emailSent).toBe(true);
    expect(json.url).toBe(`http://localhost:3000/invite/${json.invitation.id}`);

    const saved = await find(json.invitation.id);
    expect(saved).toMatchObject({ email: "hoa@test.dev", status: "PENDING" });
    const lifetime = saved.expiresAt.getTime() - before;
    expect(lifetime).toBeGreaterThanOrEqual(7 * DAY);
    expect(lifetime).toBeLessThan(7 * DAY + MINUTE);
    expect(sendInvitationEmail).toHaveBeenCalledWith({
      to: "hoa@test.dev",
      groupName: group.name,
      inviterName: "ana",
      url: json.url,
    });
  });

  it("keeps the invite when the email can't be sent", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(sendInvitationEmail).mockRejectedValue(new Error("SMTP down"));
    const { status, json } = await invite();
    expect(status).toBe(201);
    expect(json.emailSent).toBe(false);
    expect((await find(json.invitation.id)).status).toBe("PENDING");
    log.mockRestore();
  });

  it("is only for the owner", async () => {
    signInAs(ben);
    expect((await invite()).status).toBe(403);
    expect((await list()).status).toBe(403);
    signInAs(dan);
    expect((await invite()).status).toBe(404);
    expect((await list()).status).toBe(404);
    expect(await prisma.invitation.count()).toBe(0);
  });

  it("rejects a bad email", async () => {
    expect((await invite("abc")).status).toBe(400);
  });

  it("rejects someone who is already a member", async () => {
    await prisma.user.update({
      where: { id: ben.id },
      data: { email: "Ben@Test.dev" },
    });
    expect(await invite("ben@test.dev")).toEqual({
      status: 409,
      json: { error: "This person is already a member" },
    });
  });

  it("waits a minute before it emails the same person again", async () => {
    const { json } = await invite();
    const { id } = json.invitation;
    expect((await invite()).status).toBe(429);

    await cancel(id);
    expect((await invite()).status).toBe(429);

    await age(id, MINUTE + 1000);
    await expire(id);
    const again = await invite();
    expect(again.status).toBe(201);
    expect(again.json.invitation.id).toBe(id);
    const saved = await find(id);
    expect(saved.status).toBe("PENDING");
    expect(saved.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * DAY);
  });

  it("allows 20 open invites per group, not counting expired ones", async () => {
    const now = Date.now();
    await prisma.invitation.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        groupId: group.id,
        email: `guest${i}@test.dev`,
        invitedById: ana.id,
        expiresAt: new Date(now + DAY),
        lastSentAt: new Date(now - DAY),
      })),
    });
    expect((await invite()).status).toBe(409);
    expect((await invite("guest0@test.dev")).status).toBe(201);

    const guest = await prisma.invitation.findFirstOrThrow({
      where: { email: "guest1@test.dev" },
    });
    await expire(guest.id);
    expect((await invite()).status).toBe(201);
  });

  it("sends one email when the owner invites the same person twice at once", async () => {
    // Open the connections first, so the requests really overlap.
    await Promise.all(Array.from({ length: 5 }, () => list()));
    const results = await Promise.all(Array.from({ length: 5 }, () => invite()));
    expect(results.map((r) => r.status).sort()).toEqual([
      201, 429, 429, 429, 429,
    ]);
    expect(sendInvitationEmail).toHaveBeenCalledTimes(1);
  });

  it("sends at most 50 emails a day per person, across groups and resends", async () => {
    const groups = [group, await createGroup(ana), await createGroup(ana)];
    const inviteTo = async (target: Group) => {
      // Pretend the last invite is old, so only the daily limit can stop this.
      await prisma.invitation.updateMany({
        data: { lastSentAt: new Date(Date.now() - 2 * MINUTE) },
      });
      return call(POST, {
        params: { groupId: String(target.id) },
        body: { email: "hoa@test.dev" },
      });
    };
    for (let i = 0; i < 50; i++) {
      expect((await inviteTo(groups[i % 3])).status).toBe(201);
    }
    expect(await inviteTo(group)).toEqual({
      status: 429,
      json: { error: "You can send 50 invites a day. Try again tomorrow." },
    });
    expect(sendInvitationEmail).toHaveBeenCalledTimes(50);

    await prisma.invitationSend.updateMany({
      data: { sentAt: new Date(Date.now() - DAY - MINUTE) },
    });
    expect((await inviteTo(group)).status).toBe(201);
  });

  it("lists open and expired invites, newest first", async () => {
    const first = (await invite("one@test.dev")).json.invitation.id;
    const second = (await invite("two@test.dev")).json.invitation.id;
    const third = (await invite("three@test.dev")).json.invitation.id;
    await expire(first);
    await cancel(third);
    const { json } = await list();
    expect(
      json.invitations.map((i: any) => [i.id, i.email, i.expired, i.url])
    ).toEqual([
      [second, "two@test.dev", false, `http://localhost:3000/invite/${second}`],
      [first, "one@test.dev", true, `http://localhost:3000/invite/${first}`],
    ]);
  });
});

describe("canceling", () => {
  it("is only for the owner, and only while the invite is open", async () => {
    const { id } = (await invite()).json.invitation;
    signInAs(ben);
    expect((await cancel(id)).status).toBe(403);
    signInAs(dan);
    expect((await cancel(id)).status).toBe(404);
    signInAs(ana);
    expect((await cancel(id)).status).toBe(200);
    expect((await find(id)).status).toBe("CANCELED");
    expect((await cancel(id)).status).toBe(409);
  });
});

describe("accepting", () => {
  let id: string;
  beforeEach(async () => {
    id = (await invite()).json.invitation.id;
    signInAs(hoa);
  });

  it("adds the invited person as a member", async () => {
    expect(await accept(id)).toEqual({
      status: 200,
      json: { groupId: group.id },
    });
    expect(await membership(hoa)).toMatchObject([{ role: "MEMBER" }]);
    expect((await find(id)).status).toBe("ACCEPTED");
  });

  it("works when pressed twice, in a row or at once", async () => {
    const both = await Promise.all([accept(id), accept(id)]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await accept(id)).status).toBe(200);
    expect(await membership(hoa)).toHaveLength(1);
  });

  it("refuses another account", async () => {
    signInAs(dan);
    expect((await accept(id)).status).toBe(403);
    expect(await membership(dan)).toHaveLength(0);
    signInAs(null);
    expect((await accept(id)).status).toBe(401);
  });

  it("refuses an expired, canceled or unknown invite", async () => {
    await expire(id);
    expect((await accept(id)).status).toBe(410);
    signInAs(ana);
    await cancel(id);
    signInAs(hoa);
    expect((await accept(id)).status).toBe(410);
    expect((await accept("nope")).status).toBe(404);
    expect(await membership(hoa)).toHaveLength(0);
  });

  it("does not let a removed member back in with the old link", async () => {
    await accept(id);
    await removeMember(group.id, hoa.id, ana.id);
    expect((await accept(id)).status).toBe(410);
    expect(await membership(hoa)).toHaveLength(0);

    await age(id, 2 * MINUTE);
    signInAs(ana);
    expect((await invite()).status).toBe(201);
    signInAs(hoa);
    expect((await accept(id)).status).toBe(200);
    expect(await membership(hoa)).toHaveLength(1);
  });
});

it("removing a member also closes an invite that was sent again while they joined", async () => {
  const { id } = (await invite()).json.invitation;
  signInAs(hoa);
  await accept(id);
  await prisma.invitation.update({ where: { id }, data: { status: "PENDING" } });

  await removeMember(group.id, hoa.id, ana.id);
  expect((await accept(id)).status).toBe(410);
  expect(await membership(hoa)).toHaveLength(0);
});

it("declining closes the invite, for the invited person only", async () => {
  const { id } = (await invite()).json.invitation;
  signInAs(dan);
  expect((await decline(id)).status).toBe(403);
  signInAs(hoa);
  expect((await decline(id)).status).toBe(200);
  expect((await find(id)).status).toBe("DECLINED");
  expect((await decline(id)).status).toBe(410);
  expect((await accept(id)).status).toBe(410);
});
