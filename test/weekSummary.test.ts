import type { User } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/week-summary/route";
import prisma from "@/prisma/client";
import { call, createGroup, createUser, resetDb, signInAs } from "./helpers";

let ana: User;

const at = (iso: string) => new Date(`${iso}T05:00:00Z`);

beforeEach(async () => {
  await resetDb();
  ana = await createUser("ana");
  // Wednesday. Last week is 2026-03-02 to 2026-03-08.
  vi.useFakeTimers({ now: at("2026-03-11"), toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const addIssue = async (
  groupId: number,
  status: "OPEN" | "IN_PROGRESS" | "CLOSED",
  changedAt: string,
) =>
  prisma.issue.create({
    data: {
      title: `${status} ${changedAt}`,
      description: "Steps to reproduce",
      groupId,
      authorId: ana.id,
      assignedToUserId: ana.id,
      status,
      createdAt: at("2026-01-05"),
      updatedAt: at(changedAt),
    },
  });

describe("GET /api/week-summary", () => {
  it("reports last week, and what is open now", async () => {
    const group = await createGroup(ana);
    await addIssue(group.id, "CLOSED", "2026-03-03");
    await addIssue(group.id, "CLOSED", "2026-03-04");
    await addIssue(group.id, "CLOSED", "2026-02-24");
    // Done this week, so not part of last week.
    await addIssue(group.id, "CLOSED", "2026-03-10");
    await addIssue(group.id, "IN_PROGRESS", "2026-03-10");
    await addIssue(group.id, "OPEN", "2026-03-10");
    signInAs(ana);

    const { status, json } = await call(GET, {});

    expect(status).toBe(200);
    expect(json).toEqual({
      done: 2,
      previousDone: 1,
      streak: 2,
      inProgress: 1,
      notStarted: 1,
    });
  });

  it("needs a session", async () => {
    const { status } = await call(GET, {});
    expect(status).toBe(401);
  });
});
