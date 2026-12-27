import type { Group, User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DELETE,
  PATCH,
} from "@/app/api/groups/[groupId]/labels/[labelId]/route";
import { GET, POST } from "@/app/api/groups/[groupId]/labels/route";
import {
  MAX_LABEL_NAME_LENGTH,
  MAX_LABELS_PER_GROUP,
} from "@/lib/issueLabelsConstants";
import prisma from "@/prisma/client";
import {
  call,
  createGroup,
  createIssue,
  createUser,
  resetDb,
  runAfter,
  signInAs,
  type PublishBody,
} from "./helpers";

let owner: User, member: User, outsider: User;
let group: Group, otherGroup: Group;

beforeEach(async () => {
  await resetDb();
  [owner, member, outsider] = [
    await createUser("owner"),
    await createUser("member"),
    await createUser("outsider"),
  ];
  group = await createGroup(owner, [member]);
  otherGroup = await createGroup(outsider);
});

const listLabels = (targetGroup = group) =>
  call(GET, { params: { groupId: String(targetGroup.id) } });

const createLabel = (body: unknown, targetGroup = group) =>
  call(POST, { params: { groupId: String(targetGroup.id) }, body });

const updateLabel = (
  labelId: string | number,
  body: unknown,
  targetGroup = group
) =>
  call(PATCH, {
    params: { groupId: String(targetGroup.id), labelId: String(labelId) },
    body,
  });

const deleteLabel = (labelId: string | number, targetGroup = group) =>
  call(DELETE, {
    params: { groupId: String(targetGroup.id), labelId: String(labelId) },
  });

const publishedFor = (groupId: number): PublishBody => ({
  messages: [{ room: `group:${groupId}`, event: "changed", data: { groupId } }],
  reconnectUsers: [],
});

describe("group labels access", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const label = await prisma.label.create({
      data: { groupId: group.id, name: "Bug", color: "red" },
    });
    signInAs(null);

    expect((await listLabels()).status).toBe(401);
    expect((await createLabel({ name: "Docs", color: "blue" })).status).toBe(
      401
    );
    expect((await updateLabel(label.id, { color: "green" })).status).toBe(401);
    expect((await deleteLabel(label.id)).status).toBe(401);
  });

  it("hides group labels from outsiders with 404", async () => {
    const label = await prisma.label.create({
      data: { groupId: group.id, name: "Bug", color: "red" },
    });
    signInAs(outsider);

    expect((await listLabels()).status).toBe(404);
    expect((await createLabel({ name: "Docs", color: "blue" })).status).toBe(
      404
    );
    expect((await updateLabel(label.id, { color: "green" })).status).toBe(404);
    expect((await deleteLabel(label.id)).status).toBe(404);
    expect(await prisma.label.findUnique({ where: { id: label.id } })).not.toBeNull();
  });

  it("returns 404 for invalid label IDs", async () => {
    signInAs(member);
    for (const badId of ["abc", "0", "-1"]) {
      expect((await updateLabel(badId, { color: "green" })).status).toBe(404);
      expect((await deleteLabel(badId)).status).toBe(404);
    }
  });

  it("returns 404 when PATCH or DELETE targets a label from another group", async () => {
    const foreign = await prisma.label.create({
      data: { groupId: otherGroup.id, name: "Foreign", color: "gray" },
    });
    signInAs(owner);

    expect((await updateLabel(foreign.id, { name: "Stolen" })).status).toBe(
      404
    );
    expect((await deleteLabel(foreign.id)).status).toBe(404);
    expect(
      await prisma.label.findUnique({ where: { id: foreign.id } })
    ).not.toBeNull();
  });
});

describe("group labels CRUD", () => {
  it("lets a member create, list sorted by name ASC, update, and delete labels cascading IssueLabel", async () => {
    const issue = await createIssue({ group, author: owner });
    signInAs(member);

    const createdZ = await createLabel({ name: "  Zebra  ", color: "purple" });
    expect(createdZ.status).toBe(201);
    expect(createdZ.json.label).toEqual({
      id: expect.any(Number),
      name: "Zebra",
      color: "purple",
    });

    const createdA = await createLabel({ name: "Alpha", color: "teal" });
    expect(createdA.status).toBe(201);

    await prisma.issueLabel.create({
      data: { issueId: issue.id, labelId: createdA.json.label.id },
    });

    const listed = await listLabels();
    expect(listed.status).toBe(200);
    expect(listed.json.labels).toEqual([
      { id: createdA.json.label.id, name: "Alpha", color: "teal" },
      { id: createdZ.json.label.id, name: "Zebra", color: "purple" },
    ]);

    const updated = await updateLabel(createdA.json.label.id, {
      name: "Beta",
      color: "green",
    });
    expect(updated.status).toBe(200);
    expect(updated.json.label).toEqual({
      id: createdA.json.label.id,
      name: "Beta",
      color: "green",
    });

    const deleted = await deleteLabel(createdA.json.label.id);
    expect(deleted.status).toBe(200);
    expect(deleted.json).toEqual({});
    expect(
      await prisma.issueLabel.count({
        where: { labelId: createdA.json.label.id },
      })
    ).toBe(0);
    expect(await listLabels()).toEqual({
      status: 200,
      json: {
        labels: [
          { id: createdZ.json.label.id, name: "Zebra", color: "purple" },
        ],
      },
    });
  });

  it("lets an owner create, list, update, and delete labels", async () => {
    signInAs(owner);

    const created = await createLabel({ name: "Bug", color: "red" });
    expect(created.status).toBe(201);
    const id = created.json.label.id;

    expect((await listLabels()).json.labels).toEqual([
      { id, name: "Bug", color: "red" },
    ]);

    const updated = await updateLabel(id, { color: "amber" });
    expect(updated.status).toBe(200);
    expect(updated.json.label).toEqual({ id, name: "Bug", color: "amber" });

    expect((await deleteLabel(id)).status).toBe(200);
    expect((await listLabels()).json.labels).toEqual([]);
  });

  it("allows the same label name in different groups", async () => {
    signInAs(owner);
    expect((await createLabel({ name: "Bug", color: "red" }, group)).status).toBe(
      201
    );

    signInAs(outsider);
    expect(
      (await createLabel({ name: "Bug", color: "blue" }, otherGroup)).status
    ).toBe(201);
  });

  it("enforces case-insensitive uniqueness on POST and PATCH rename", async () => {
    signInAs(member);
    const bug = await createLabel({ name: "Bug", color: "red" });
    const docs = await createLabel({ name: "Docs", color: "blue" });
    expect(bug.status).toBe(201);
    expect(docs.status).toBe(201);

    expect((await createLabel({ name: "bug", color: "orange" })).status).toBe(
      409
    );
    expect(
      (await updateLabel(docs.json.label.id, { name: "bUg" })).status
    ).toBe(409);

    // Keeping own name while changing color succeeds.
    const recolored = await updateLabel(bug.json.label.id, {
      name: "Bug",
      color: "green",
    });
    expect(recolored.status).toBe(200);
    expect(recolored.json.label).toEqual({
      id: bug.json.label.id,
      name: "Bug",
      color: "green",
    });

    // Case-only rename of itself succeeds.
    const recased = await updateLabel(bug.json.label.id, { name: "bug" });
    expect(recased.status).toBe(200);
    expect(recased.json.label.name).toBe("bug");
  });

  it("prevents concurrent case-insensitive duplicate creation", async () => {
    signInAs(member);
    const results = await Promise.all([
      createLabel({ name: "Bug", color: "red" }),
      createLabel({ name: "bug", color: "blue" }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.label.count({ where: { groupId: group.id } })).toBe(1);
  });

  it("rejects invalid colors, names, and empty PATCH bodies with 400", async () => {
    signInAs(member);
    const existing = await createLabel({ name: "Bug", color: "red" });
    const id = existing.json.label.id;

    expect((await createLabel({ name: "Bad", color: "#ff0000" })).status).toBe(
      400
    );
    expect((await createLabel({ name: "   ", color: "red" })).status).toBe(400);
    expect(
      (
        await createLabel({
          name: "x".repeat(MAX_LABEL_NAME_LENGTH + 1),
          color: "red",
        })
      ).status
    ).toBe(400);
    expect((await createLabel({ name: "a\u0000b", color: "red" })).status).toBe(
      400
    );
    expect((await updateLabel(id, {})).status).toBe(400);
    expect((await updateLabel(id, { color: "#ff0000" })).status).toBe(400);
    expect((await updateLabel(id, { name: "" })).status).toBe(400);
    expect((await updateLabel(id, { name: "a\u0000b" })).status).toBe(400);
  });

  it("enforces MAX_LABELS_PER_GROUP including concurrent requests", async () => {
    await prisma.label.createMany({
      data: Array.from({ length: MAX_LABELS_PER_GROUP - 1 }, (_, i) => ({
        groupId: group.id,
        name: `Label ${String(i + 1).padStart(2, "0")}`,
        color: "gray",
      })),
    });

    signInAs(member);
    const race = await Promise.all([
      createLabel({ name: "Label 25A", color: "blue" }),
      createLabel({ name: "Label 25B", color: "green" }),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([201, 400]);

    expect((await createLabel({ name: "Label 26", color: "red" })).status).toBe(
      400
    );
    expect(await prisma.label.count({ where: { groupId: group.id } })).toBe(
      MAX_LABELS_PER_GROUP
    );
  });

  it("emits signal({ groupId }) on POST, PATCH, and DELETE and not on no-op or failure", async () => {
    signInAs(member);

    const created = await createLabel({ name: "Bug", color: "red" });
    expect(created.status).toBe(201);
    expect(await runAfter()).toEqual([publishedFor(group.id)]);

    const id = created.json.label.id;
    expect((await updateLabel(id, { color: "amber" })).status).toBe(200);
    expect(await runAfter()).toEqual([publishedFor(group.id)]);

    // Unchanged update and invalid requests emit nothing.
    expect(
      (await updateLabel(id, { name: "Bug", color: "amber" })).status
    ).toBe(200);
    expect((await createLabel({ name: "bug", color: "blue" })).status).toBe(
      409
    );
    expect((await deleteLabel(999999)).status).toBe(404);
    expect(await runAfter()).toEqual([]);

    expect((await deleteLabel(id)).status).toBe(200);
    expect(await runAfter()).toEqual([publishedFor(group.id)]);
  });

  it("returns only 200 or 404 on concurrent PATCH and DELETE without leaking 500", async () => {
    signInAs(member);
    for (let i = 0; i < 20; i++) {
      const created = await createLabel({ name: `Race ${i}`, color: "blue" });
      expect(created.status).toBe(201);
      const id = created.json.label.id;
      const [patchRes, deleteRes] = await Promise.all([
        updateLabel(id, { color: "green" }),
        deleteLabel(id),
      ]);
      expect([200, 404]).toContain(patchRes.status);
      expect(deleteRes.status).toBe(200);
    }
  });
});
