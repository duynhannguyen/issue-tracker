import { NextResponse, type NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccessError,
  apiRoute,
  getCurrentUser,
  guardPage,
  parseId,
  requireIssue,
  requireMembership,
} from "@/lib/access";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

beforeEach(resetDb);

it("accepts only whole positive ids that fit the database", () => {
  const values = ["12", "0", "-1", "12abc", "1.5", "", "99999999999"];
  expect(values.map(parseId)).toEqual([12, null, null, null, null, null, null]);
});

it("treats a session whose user no longer exists as signed out", async () => {
  const ana = await createUser("ana");
  signInAs({ ...ana, id: "deleted-user" });
  expect(await getCurrentUser()).toBeNull();
});

describe("requireMembership", () => {
  it("rejects signed-out visitors", async () => {
    const group = await createGroup(await createUser("ana"));
    await expect(requireMembership(group.id)).rejects.toMatchObject({
      status: 401,
    });
  });

  it("gives outsiders the same answer as a group that does not exist", async () => {
    const group = await createGroup(await createUser("ana"));
    signInAs(await createUser("ben"));
    const expected = { status: 404, message: "Not found" };
    await expect(requireMembership(group.id)).rejects.toMatchObject(expected);
    await expect(requireMembership(9999)).rejects.toMatchObject(expected);
    await expect(
      requireMembership(`${group.id}abc`)
    ).rejects.toMatchObject(expected);
  });

  it("returns the group and the caller's role", async () => {
    const ana = await createUser("ana");
    const ben = await createUser("ben");
    const group = await createGroup(ana, [ben]);
    signInAs(ben);
    const access = await requireMembership(String(group.id));
    expect(access.group.id).toBe(group.id);
    expect(access.actor).toEqual({ userId: ben.id, role: "MEMBER" });
  });
});

describe("requireIssue", () => {
  it("rejects signed-out visitors", async () => {
    const ana = await createUser("ana");
    const issue = await createIssue({ group: await createGroup(ana), author: ana });
    await expect(requireIssue(issue.id)).rejects.toMatchObject({ status: 401 });
  });

  it("gives outsiders the same answer as an issue that does not exist", async () => {
    const ana = await createUser("ana");
    const issue = await createIssue({ group: await createGroup(ana), author: ana });
    signInAs(await createUser("ben"));
    const expected = { status: 404, message: "Not found" };
    await expect(requireIssue(issue.id)).rejects.toMatchObject(expected);
    await expect(requireIssue(9999)).rejects.toMatchObject(expected);
    await expect(requireIssue(`${issue.id}abc`)).rejects.toMatchObject(expected);
  });

  it("returns the issue, its group and the caller's role", async () => {
    const ana = await createUser("ana");
    const group = await createGroup(ana);
    const issue = await createIssue({ group, author: ana });
    signInAs(ana);
    const access = await requireIssue(String(issue.id));
    expect(access.issue.id).toBe(issue.id);
    expect(access.group.id).toBe(group.id);
    expect(access.actor).toEqual({ userId: ana.id, role: "OWNER" });
  });
});

describe("apiRoute", () => {
  it("answers 400 when the body is not JSON", async () => {
    const route = apiRoute(async (req: NextRequest) =>
      NextResponse.json(await req.json())
    );
    expect(await call(route, { rawBody: "{oops" })).toEqual({
      status: 400,
      json: { error: "Invalid JSON" },
    });
  });

  it("answers with the status and message of an AccessError", async () => {
    const route = apiRoute(async () => {
      throw new AccessError(403, "Nope");
    });
    expect(await call(route)).toEqual({ status: 403, json: { error: "Nope" } });
  });

  it("hides unexpected errors behind a 500", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("connection string leaked");
    const route = apiRoute(async () => {
      throw failure;
    });
    expect(await call(route)).toEqual({
      status: 500,
      json: { error: "Something went wrong" },
    });
    expect(log).toHaveBeenCalledWith(failure);
    log.mockRestore();
  });
});

describe("guardPage", () => {
  const digest = (error: Error) =>
    guardPage(Promise.reject(error)).catch((e) => e.digest ?? e.message);

  it("sends signed-out visitors home and hides everything else as not found", async () => {
    expect(await digest(new AccessError(401, "x"))).toMatch(/^NEXT_REDIRECT;.*;\/;/);
    expect(await digest(new AccessError(404, "x"))).toContain("404");
    expect(await digest(new AccessError(403, "x"))).toContain("404");
    expect(await digest(new Error("boom"))).toBe("boom");
  });
});
