import type { Group, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { PATCH } from "@/app/api/noti/[id]/route";
import { GET } from "@/app/api/noti/route";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

let ana: User, ben: User, group: Group;

beforeEach(async () => {
  await resetDb();
  ana = await createUser("ana");
  ben = await createUser("ben");
  group = await createGroup(ana);
});

async function notify(group: Group, content: string, receiver?: string) {
  const issue = await createIssue({ group, author: ana });
  return prisma.issueNoti.create({
    data: {
      action: "CREATE",
      eventKind: "ISSUE",
      content,
      priority: "LOW",
      status: "OPEN",
      time: new Date(),
      userId: ana.id,
      issueId: issue.id,
      receiver,
    },
  });
}

it("GET /api/noti shows only what is meant for the caller, in the caller's groups", async () => {
  const bensGroup = await createGroup(ben);
  await notify(group, "for the group");
  await notify(group, "for ana", ana.id);
  await notify(group, "for ben", ben.id);
  await notify(bensGroup, "other group");

  signInAs(ana);
  const { json } = await call(GET);
  expect(json.map((n: { content: string }) => n.content).sort()).toEqual([
    "for ana",
    "for the group",
  ]);
});

describe("PATCH /api/noti/[id]", () => {
  it("marks a notification as read for members only", async () => {
    const { id } = await notify(group, "hello");
    const read = () => call(PATCH, { params: { id: String(id) } });
    const isRead = async () =>
      (await prisma.issueNoti.findUniqueOrThrow({ where: { id } })).markAsRead;

    expect((await read()).status).toBe(401);
    signInAs(ben);
    expect((await read()).status).toBe(404);
    expect(await isRead()).toBe(false);

    signInAs(ana);
    expect((await read()).status).toBe(200);
    expect(await isRead()).toBe(true);
  });

  it("hides another member's personal notification", async () => {
    await prisma.groupMember.create({
      data: { groupId: group.id, userId: ben.id },
    });
    const { id } = await notify(group, "for ana", ana.id);
    signInAs(ben);
    expect((await call(PATCH, { params: { id: String(id) } })).status).toBe(404);
  });
});
