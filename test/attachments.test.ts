import type { Group, Issue, User } from "@prisma/client";
import axios from "axios";
import { after, NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as completeUpload } from "@/app/api/attachments/[id]/complete/route";
import {
  DELETE as deleteAttachment,
  GET as getAttachment,
} from "@/app/api/attachments/[id]/route";
import { DELETE as deleteComment } from "@/app/api/comments/[id]/route";
import { GET as cleanupCron } from "@/app/api/cron/cleanup-attachments/route";
import { POST as presignUpload } from "@/app/api/issue/[id]/attachments/presign/route";
import { POST as postComment } from "@/app/api/issue/[id]/comments/route";
import { DELETE as deleteIssue } from "@/app/api/issue/[id]/route";
import {
  AttachmentUploadError,
  uploadAttachment,
  uploadErrorMessage,
} from "@/app/issues/[id]/_attachments/uploadAttachment";
import { listActivity } from "@/lib/activity";
import {
  ATTACHMENT_CLEANUP_BATCH_SIZE,
  ATTACHMENT_PENDING_TTL_MS,
  ATTACHMENT_UPLOAD_URL_TTL_SECONDS,
  attachmentMarkdown,
  formatFileSize,
  isAllowedMimeType,
  isImageMimeType,
  MAX_ATTACHMENT_FILENAME_LENGTH,
  MAX_ATTACHMENTS_PER_ISSUE,
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_LABEL,
  MAX_PENDING_COMMENT_ATTACHMENTS_PER_USER,
  resolveAttachmentMimeType,
  sanitizeFilename,
} from "@/lib/attachmentsConstants";
import { DEMO_EMAIL } from "@/lib/demo";
import { seedDemo } from "@/lib/demoSeed";
import prisma from "@/prisma/client";
import {
  createGroup,
  createIssue,
  createUser,
  resetDb,
  signInAs,
} from "./helpers";

const storageMocks = vi.hoisted(() => ({
  isStorageEnabled: vi.fn(() => true),
  createUploadUrl: vi.fn(async () => "https://r2.example.test/upload"),
  createDownloadUrl: vi.fn(async () => "https://r2.example.test/download"),
  headObject: vi.fn<() => Promise<{ contentLength: number } | null>>(
    async () => ({ contentLength: 1024 })
  ),
  deleteObjects: vi.fn<
    (keys: string[]) => Promise<{ deleted: string[]; failed: string[] }>
  >(async (keys) => ({ deleted: keys, failed: [] })),
  copyObject: vi.fn<(from: string, to: string) => Promise<boolean>>(
    async () => true
  ),
}));

vi.mock("@/lib/storage", () => storageMocks);

const callRoute = async (
  handler: Function,
  method: string,
  {
    params = {},
    body,
    headers = {},
    query = "",
  }: {
    params?: Record<string, string>;
    body?: unknown;
    headers?: Record<string, string>;
    query?: string;
  } = {}
) => {
  const req = new NextRequest(`http://localhost/api/test${query}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handler(req, { params: Promise.resolve(params) }) as Promise<Response>;
};

const flushAfter = async () => {
  const spy = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(null, { status: 204 }));
  try {
    for (const [task] of vi.mocked(after).mock.calls) {
      await (task as () => unknown)();
    }
  } finally {
    vi.mocked(after).mockClear();
    spy.mockRestore();
  }
};

describe("attachment constants and client helpers", () => {
  beforeEach(() => {
    vi.stubGlobal("window", new EventTarget());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sanitizes filenames, resolves Windows CSV/empty MIME types safely, and formats sizes", () => {
    expect(sanitizeFilename("../../secret/shot:1?.png")).toBe("shot1.png");
    expect(sanitizeFilename("C:\\tmp\\report\u0000.pdf")).toBe("report.pdf");
    expect(sanitizeFilename("")).toBe("file");

    expect(isAllowedMimeType("image/png")).toBe(true);
    expect(isAllowedMimeType("application/pdf")).toBe(true);
    expect(isAllowedMimeType("image/svg+xml")).toBe(false);
    expect(isAllowedMimeType("text/html")).toBe(false);

    // Windows Excel CSV alias & empty browser MIME types resolve safely.
    expect(
      resolveAttachmentMimeType({
        name: "report.csv",
        type: "application/vnd.ms-excel",
      })
    ).toBe("text/csv");
    expect(
      resolveAttachmentMimeType({ name: "report.CSV", type: "" })
    ).toBe("text/csv");
    expect(
      resolveAttachmentMimeType({
        name: "report.csv",
        type: "text/csv; charset=utf-8",
      })
    ).toBe("text/csv");
    expect(
      resolveAttachmentMimeType({ name: "notes.json", type: "" })
    ).toBe("application/json");
    // Explicitly disallowed types are never overridden by filename extension.
    expect(
      resolveAttachmentMimeType({ name: "fake.png", type: "image/svg+xml" })
    ).toBe("image/svg+xml");
    expect(
      resolveAttachmentMimeType({ name: "fake.csv", type: "text/html" })
    ).toBe("text/html");

    expect(isImageMimeType("image/webp")).toBe(true);
    expect(isImageMimeType("application/pdf")).toBe(false);

    expect(formatFileSize(500)).toBe("500 B");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe("1.5 MB");

    expect(
      uploadErrorMessage(
        new AttachmentUploadError(
          `File must be between 1 byte and ${MAX_FILE_SIZE_LABEL}`
        )
      )
    ).toBe(`File must be between 1 byte and ${MAX_FILE_SIZE_LABEL}`);
    expect(uploadErrorMessage(new Error("internal stack detail"))).toBe(
      "Something went wrong"
    );
  });

  it("real createUploadUrl omits empty-body CRC32 checksum query params", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", "test-account");
    vi.stubEnv("R2_ACCESS_KEY_ID", "test-access-key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "test-secret-key");
    vi.stubEnv("R2_BUCKET", "test-bucket");

    const actualStorage =
      await vi.importActual<typeof import("@/lib/storage")>("@/lib/storage");
    const url = new URL(
      await actualStorage.createUploadUrl({
        key: "groups/1/issues/1/sample.png",
        mimeType: "image/png",
        size: 1234,
      })
    );
    expect(url.searchParams.has("x-amz-checksum-crc32")).toBe(false);
    expect(url.searchParams.has("x-amz-sdk-checksum-algorithm")).toBe(false);
    // The size can't change after presign, so the size cap can't be bypassed.
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain(
      "content-length"
    );
  });

  it("writes an image or a link as Markdown, and escapes the filename", () => {
    expect(
      attachmentMarkdown({ id: "a1", filename: "shot.png", mimeType: "image/png" })
    ).toBe("![shot.png](/api/attachments/a1)");
    expect(
      attachmentMarkdown({
        id: "a2",
        filename: "x](https://evil.test) [y`.txt",
        mimeType: "text/plain",
      })
    ).toBe(
      "[x\\](https://evil.test) \\[y\\`.txt](/api/attachments/a2)"
    );
  });

  it("shortens long filenames without losing the extension", () => {
    const long = sanitizeFilename(`${"a".repeat(216)}.png`);
    expect(long).toHaveLength(MAX_ATTACHMENT_FILENAME_LENGTH);
    expect(long.endsWith("a.png")).toBe(true);
    // Never cuts an emoji in half: `encodeURIComponent` throws on half of one.
    const emoji = sanitizeFilename(`a${"😀".repeat(110)}.png`);
    expect(emoji.length).toBeLessThanOrEqual(MAX_ATTACHMENT_FILENAME_LENGTH);
    expect(() => encodeURIComponent(emoji)).not.toThrow();
    // A dot far from the end is not an extension.
    expect(sanitizeFilename(`a.${"b".repeat(300)}`)).toHaveLength(
      MAX_ATTACHMENT_FILENAME_LENGTH
    );
    expect(sanitizeFilename("short.png")).toBe("short.png");
  });

  it("uploadAttachment sends a shortened filename and frees the row when the tab closes mid-upload", async () => {
    const file = new File(["x"], `${"n".repeat(216)}.png`, {
      type: "image/png",
    });
    const postSpy = vi.spyOn(axios, "post").mockResolvedValue({
      data: {
        attachment: { id: "att_1", filename: "n", mimeType: "image/png", size: 1 },
        uploadUrl: "https://r2.example.test/put",
      },
    });
    const pagehide = (persisted: boolean) =>
      window.dispatchEvent(
        Object.assign(new Event("pagehide"), { persisted })
      );
    const deletes: RequestInit[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (init?.method === "DELETE") {
        expect(url).toBe("/api/attachments/att_1?pending=1");
        deletes.push(init);
        return new Response("{}");
      }
      // A page kept in the back/forward cache can still finish its upload.
      pagehide(true);
      expect(deletes).toHaveLength(0);
      pagehide(false);
      return new Response(null, { status: 200 });
    });

    await uploadAttachment({ issueId: 1, file, scope: "issue" });
    const sent = postSpy.mock.calls[0][1] as { filename: string };
    expect(sent.filename).toHaveLength(MAX_ATTACHMENT_FILENAME_LENGTH);
    expect(sent.filename.endsWith(".png")).toBe(true);
    expect(deletes).toEqual([{ method: "DELETE", keepalive: true }]);

    // Once the upload is finished, closing the tab must not touch it.
    pagehide(false);
    expect(deletes).toHaveLength(1);
  });

  it("uploadAttachment surfaces client errors, infers CSV MIME, and cleans up PENDING row on PUT failure", async () => {
    const oversized = new File([new Uint8Array(10)], "big.png", {
      type: "image/png",
    });
    Object.defineProperty(oversized, "size", { value: MAX_FILE_SIZE_BYTES + 1 });
    await expect(
      uploadAttachment({ issueId: 1, file: oversized, scope: "comment" })
    ).rejects.toThrow(AttachmentUploadError);

    const csvFile = new File(["a,b\n1,2"], "report.csv", {
      type: "application/vnd.ms-excel",
    });
    const postSpy = vi.spyOn(axios, "post").mockResolvedValueOnce({
      data: {
        attachment: {
          id: "att_failed",
          filename: "report.csv",
          mimeType: "text/csv",
          size: csvFile.size,
        },
        uploadUrl: "https://r2.example.test/put",
      },
    });
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));

    await expect(
      uploadAttachment({ issueId: 42, file: csvFile, scope: "comment" })
    ).rejects.toThrow("Upload to storage failed");

    // Presign and PUT both used canonical text/csv.
    expect(postSpy).toHaveBeenCalledWith(
      "/api/issue/42/attachments/presign",
      expect.objectContaining({ mimeType: "text/csv" })
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "https://r2.example.test/put",
      expect.objectContaining({
        method: "PUT",
        headers: { "Content-Type": "text/csv" },
      })
    );
    // Failed PUT cleaned up the PENDING DB row immediately.
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "/api/attachments/att_failed?pending=1",
      expect.objectContaining({ method: "DELETE" })
    );
  });
});

describe("attachment APIs", () => {
  let owner: User,
    member: User,
    otherMember: User,
    outsider: User,
    demoUser: User;
  let group: Group;
  let issue: Issue;

  beforeEach(async () => {
    await resetDb();
    vi.stubEnv("DEMO_ENABLED", "true");
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
    Object.values(storageMocks).forEach((fn) => fn.mockClear());
    storageMocks.isStorageEnabled.mockReturnValue(true);
    storageMocks.headObject.mockResolvedValue({ contentLength: 1024 });
    storageMocks.copyObject.mockResolvedValue(true);
    storageMocks.deleteObjects.mockImplementation(async (keys) => ({
      deleted: keys,
      failed: [],
    }));

    owner = await createUser("ana");
    member = await createUser("ben");
    otherMember = await createUser("cat");
    outsider = await createUser("dan");
    demoUser = await prisma.user.create({
      data: { name: "Demo", email: DEMO_EMAIL },
    });
    group = await createGroup(owner, [member, otherMember, demoUser]);
    issue = await createIssue({ group, author: owner });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("blocks outsiders, demo users, SVG/oversized uploads, and isolates issue vs comment quotas", async () => {
    expect(
      (
        await callRoute(presignUpload, "POST", {
          params: { id: String(issue.id) },
          body: { filename: "a.png", mimeType: "image/png", size: 100 },
        })
      ).status
    ).toBe(401);

    signInAs(outsider);
    expect(
      (
        await callRoute(presignUpload, "POST", {
          params: { id: String(issue.id) },
          body: { filename: "a.png", mimeType: "image/png", size: 100 },
        })
      ).status
    ).toBe(404);

    signInAs(demoUser);
    const demoRes = await callRoute(presignUpload, "POST", {
      params: { id: String(issue.id) },
      body: { filename: "a.png", mimeType: "image/png", size: 100 },
    });
    expect(demoRes.status).toBe(403);
    expect((await demoRes.json()).error).toBe(
      "File uploads are turned off in the demo."
    );

    signInAs(member);
    expect(
      (
        await callRoute(presignUpload, "POST", {
          params: { id: String(issue.id) },
          body: { filename: "xss.svg", mimeType: "image/svg+xml", size: 100 },
        })
      ).status
    ).toBe(400);
    expect(
      (
        await callRoute(presignUpload, "POST", {
          params: { id: String(issue.id) },
          body: {
            filename: "big.png",
            mimeType: "image/png",
            size: MAX_FILE_SIZE_BYTES + 1,
          },
        })
      ).status
    ).toBe(400);
    // Member without canEditIssue cannot presign issue-level upload.
    expect(
      (
        await callRoute(presignUpload, "POST", {
          params: { id: String(issue.id) },
          body: {
            filename: "a.png",
            mimeType: "image/png",
            size: 100,
            scope: "issue",
          },
        })
      ).status
    ).toBe(403);

    // Member presigning comment uploads cannot finalize them as issue uploads
    // AND cannot DoS owner's issue-level uploads.
    const commentPresigns = [];
    for (let i = 0; i < MAX_PENDING_COMMENT_ATTACHMENTS_PER_USER; i++) {
      const res = await callRoute(presignUpload, "POST", {
        params: { id: String(issue.id) },
        body: {
          filename: `c${i}.png`,
          mimeType: "image/png",
          size: 100,
          scope: "comment",
        },
      });
      expect(res.status).toBe(201);
      commentPresigns.push(await res.json());
    }
    // 21st pending comment upload is rate-limited.
    expect(
      (
        await callRoute(presignUpload, "POST", {
          params: { id: String(issue.id) },
          body: {
            filename: "c-overflow.png",
            mimeType: "image/png",
            size: 100,
            scope: "comment",
          },
        })
      ).status
    ).toBe(400);

    // Deleting a PENDING upload with ?pending=1 frees quota immediately.
    expect(
      (
        await callRoute(deleteAttachment, "DELETE", {
          params: { id: commentPresigns[0].attachment.id },
          query: "?pending=1",
        })
      ).status
    ).toBe(200);
    expect(
      (
        await callRoute(presignUpload, "POST", {
          params: { id: String(issue.id) },
          body: {
            filename: "c-freed.png",
            mimeType: "image/png",
            size: 100,
            scope: "comment",
          },
        })
      ).status
    ).toBe(201);

    // Calling /complete on a comment-scoped upload is refused (prevents AuthZ & quota bypass).
    expect(
      (
        await callRoute(completeUpload, "POST", {
          params: { id: commentPresigns[1].attachment.id },
        })
      ).status
    ).toBe(400);

    // Despite 20 pending comment uploads on this issue, owner can still attach 10 issue files.
    signInAs(owner);
    let firstIssueAttachmentId = "";
    for (let i = 0; i < MAX_ATTACHMENTS_PER_ISSUE; i++) {
      const res = await callRoute(presignUpload, "POST", {
        params: { id: String(issue.id) },
        body: {
          filename: `f${i}.png`,
          mimeType: "image/png",
          size: 100,
          scope: "issue",
        },
      });
      expect(res.status).toBe(201);
      if (i === 0) firstIssueAttachmentId = (await res.json()).attachment.id;
    }
    expect(
      (
        await callRoute(presignUpload, "POST", {
          params: { id: String(issue.id) },
          body: {
            filename: "overflow.png",
            mimeType: "image/png",
            size: 100,
            scope: "issue",
          },
        })
      ).status
    ).toBe(400);

    // Issue-scoped pending upload cannot be used in a comment.
    expect(
      (
        await callRoute(postComment, "POST", {
          params: { id: String(issue.id) },
          body: { body: "Wrong scope", attachmentIds: [firstIssueAttachmentId] },
        })
      ).status
    ).toBe(400);
  });

  it("completes, commits row deletion when cap is full, redirects private downloads, and cleans oversized uploads", async () => {
    // Member assigned to issue initially can presign issue upload, then loses permission if unassigned.
    const assignedIssue = await createIssue({
      group,
      author: owner,
      assignee: member,
    });
    signInAs(member);
    const memberPresigned = await (
      await callRoute(presignUpload, "POST", {
        params: { id: String(assignedIssue.id) },
        body: {
          filename: "draft.png",
          mimeType: "image/png",
          size: 200,
          scope: "issue",
        },
      })
    ).json();
    await prisma.issue.update({
      where: { id: assignedIssue.id },
      data: { assignedToUserId: null },
    });
    expect(
      (
        await callRoute(completeUpload, "POST", {
          params: { id: memberPresigned.attachment.id },
        })
      ).status
    ).toBe(403);

    signInAs(owner);
    const created = await callRoute(presignUpload, "POST", {
      params: { id: String(issue.id) },
      body: {
        filename: "report.pdf",
        mimeType: "application/pdf",
        size: 500,
        scope: "issue",
      },
    });
    expect(created.status).toBe(201);
    const { attachment } = await created.json();

    // Still PENDING -> GET returns 404.
    expect(
      (await callRoute(getAttachment, "GET", { params: { id: attachment.id } }))
        .status
    ).toBe(404);

    // Another member cannot finalize owner's upload.
    signInAs(member);
    expect(
      (
        await callRoute(completeUpload, "POST", {
          params: { id: attachment.id },
        })
      ).status
    ).toBe(403);

    // Missing object in R2 returns 400.
    signInAs(owner);
    storageMocks.headObject.mockResolvedValueOnce(null);
    expect(
      (
        await callRoute(completeUpload, "POST", {
          params: { id: attachment.id },
        })
      ).status
    ).toBe(400);

    // Real upload completes and updates size from headObject.
    storageMocks.headObject.mockResolvedValueOnce({ contentLength: 2048 });
    const done = await callRoute(completeUpload, "POST", {
      params: { id: attachment.id },
    });
    expect(done.status).toBe(200);
    expect((await done.json()).attachment.size).toBe(2048);

    // `?pending=1` DELETE never deletes a READY attachment.
    expect(
      (
        await callRoute(deleteAttachment, "DELETE", {
          params: { id: attachment.id },
          query: "?pending=1",
        })
      ).status
    ).toBe(200);
    expect(
      await prisma.attachment.findUnique({ where: { id: attachment.id } })
    ).not.toBeNull();

    // Outsider cannot download READY attachment.
    signInAs(outsider);
    expect(
      (await callRoute(getAttachment, "GET", { params: { id: attachment.id } }))
        .status
    ).toBe(404);

    // Group member gets private 302 redirect with nosniff.
    signInAs(member);
    const dl = await callRoute(getAttachment, "GET", {
      params: { id: attachment.id },
    });
    expect(dl.status).toBe(302);
    expect(dl.headers.get("location")).toBe("https://r2.example.test/download");
    expect(dl.headers.get("cache-control")).toBe("private, no-store");
    expect(dl.headers.get("x-content-type-options")).toBe("nosniff");

    // Oversized object discovered during complete is deleted from DB and R2.
    signInAs(owner);
    const badCreated = await (
      await callRoute(presignUpload, "POST", {
        params: { id: String(issue.id) },
        body: {
          filename: "spoof.png",
          mimeType: "image/png",
          size: 500,
          scope: "issue",
        },
      })
    ).json();
    storageMocks.headObject.mockResolvedValueOnce({
      contentLength: MAX_FILE_SIZE_BYTES + 10,
    });
    const badDone = await callRoute(completeUpload, "POST", {
      params: { id: badCreated.attachment.id },
    });
    expect(badDone.status).toBe(400);
    expect(
      await prisma.attachment.findUnique({
        where: { id: badCreated.attachment.id },
      })
    ).toBeNull();
    expect(storageMocks.deleteObjects).toHaveBeenCalledTimes(1);

    // When issue already has 10 READY attachments, completing an 11th PENDING
    // row returns 400 AND commits both DB deletion and storage delete queue.
    const fullIssue = await createIssue({ group, author: owner });
    await prisma.attachment.createMany({
      data: Array.from({ length: MAX_ATTACHMENTS_PER_ISSUE }, (_, idx) => ({
        issueId: fullIssue.id,
        uploaderId: owner.id,
        scope: "ISSUE" as const,
        storageKey: `full/ready-${idx}`,
        filename: `r${idx}.png`,
        mimeType: "image/png",
        size: 100,
        status: "READY" as const,
      })),
    });
    const latePending = await prisma.attachment.create({
      data: {
        issueId: fullIssue.id,
        uploaderId: owner.id,
        scope: "ISSUE",
        storageKey: "full/late-pending",
        filename: "late.png",
        mimeType: "image/png",
        size: 100,
        status: "PENDING",
      },
    });
    storageMocks.deleteObjects.mockClear();
    const limitRes = await callRoute(completeUpload, "POST", {
      params: { id: latePending.id },
    });
    expect(limitRes.status).toBe(400);
    expect(
      await prisma.attachment.findUnique({ where: { id: latePending.id } })
    ).toBeNull();
    expect(
      await prisma.pendingStorageDelete.findUnique({
        where: { storageKey: "full/late-pending" },
      })
    ).not.toBeNull();
    await flushAfter();
    expect(storageMocks.deleteObjects).toHaveBeenCalledWith([
      "full/late-pending",
    ]);
  });

  it("attaches pending uploads to comments, exposes READY only in activity, and deletes R2 keys on cascade", async () => {
    signInAs(member);
    const up1 = await (
      await callRoute(presignUpload, "POST", {
        params: { id: String(issue.id) },
        body: { filename: "shot.png", mimeType: "image/png", size: 800 },
      })
    ).json();
    const pendingUnused = await (
      await callRoute(presignUpload, "POST", {
        params: { id: String(issue.id) },
        body: { filename: "unused.png", mimeType: "image/png", size: 800 },
      })
    ).json();

    // Another member cannot steal member's pending attachment.
    signInAs(otherMember);
    expect(
      (
        await callRoute(postComment, "POST", {
          params: { id: String(issue.id) },
          body: { body: "Steal", attachmentIds: [up1.attachment.id] },
        })
      ).status
    ).toBe(400);

    // Member attaches their upload to a comment.
    signInAs(member);
    const commentRes = await callRoute(postComment, "POST", {
      params: { id: String(issue.id) },
      body: { body: "See screenshot", attachmentIds: [up1.attachment.id] },
    });
    expect(commentRes.status).toBe(201);
    const { comment } = await commentRes.json();
    await flushAfter();

    // Activity includes READY attachment without storageKey, and excludes unused PENDING.
    const activity = await listActivity({
      issueId: issue.id,
      actor: { userId: otherMember.id, role: "MEMBER" },
      limit: 50,
    });
    const item = activity.items.find(
      (i) => i.type === "comment" && i.id === comment.id
    );
    expect(item && item.type === "comment" ? item.attachments : []).toEqual([
      {
        id: up1.attachment.id,
        filename: "shot.png",
        mimeType: "image/png",
        size: 1024,
        canDelete: false,
      },
    ]);

    // Other member cannot delete member's comment attachment.
    signInAs(otherMember);
    expect(
      (
        await callRoute(deleteAttachment, "DELETE", {
          params: { id: up1.attachment.id },
        })
      ).status
    ).toBe(403);

    // Reply attachment cleaned up when deleting parent comment.
    signInAs(member);
    const upReply = await (
      await callRoute(presignUpload, "POST", {
        params: { id: String(issue.id) },
        body: { filename: "reply.png", mimeType: "image/png", size: 800 },
      })
    ).json();
    await callRoute(postComment, "POST", {
      params: { id: String(issue.id) },
      body: {
        body: "Reply file",
        parentId: comment.id,
        attachmentIds: [upReply.attachment.id],
      },
    });
    await flushAfter();
    const keysBefore = await prisma.attachment.findMany({
      where: { id: { in: [up1.attachment.id, upReply.attachment.id] } },
      select: { storageKey: true },
    });
    await callRoute(deleteComment, "DELETE", {
      params: { id: String(comment.id) },
    });
    await flushAfter();
    expect(storageMocks.deleteObjects).toHaveBeenCalledWith(
      expect.arrayContaining(keysBefore.map((k) => k.storageKey))
    );
    // READY keys confirmed deleted are removed from the retry queue.
    expect(
      await prisma.pendingStorageDelete.count({
        where: { storageKey: { in: keysBefore.map((k) => k.storageKey) } },
      })
    ).toBe(0);

    // Issue cascade delete cleans up remaining issue attachment keys and keeps
    // a PENDING grace entry in PendingStorageDelete in case a PUT lands late.
    storageMocks.deleteObjects.mockClear();
    const pendingRow = await prisma.attachment.findUniqueOrThrow({
      where: { id: pendingUnused.attachment.id },
    });
    signInAs(owner);
    expect(
      (
        await callRoute(deleteIssue, "DELETE", {
          params: { id: String(issue.id) },
        })
      ).status
    ).toBe(200);
    await flushAfter();
    expect(storageMocks.deleteObjects).toHaveBeenCalledWith([
      pendingRow.storageKey,
    ]);
    const graceRow = await prisma.pendingStorageDelete.findUnique({
      where: { storageKey: pendingRow.storageKey },
    });
    expect(graceRow).not.toBeNull();
    expect(graceRow!.deleteAfter.getTime()).toBeGreaterThan(Date.now());
  });

  it("moves a finished upload to a key its PUT URL can't reach, and sweeps the upload key after the URL expires", async () => {
    signInAs(owner);
    for (const scope of ["issue", "comment"] as const) {
      const { attachment } = await (
        await callRoute(presignUpload, "POST", {
          params: { id: String(issue.id) },
          body: { filename: "a.png", mimeType: "image/png", size: 100, scope },
        })
      ).json();
      const before = await prisma.attachment.findUniqueOrThrow({
        where: { id: attachment.id },
      });

      storageMocks.copyObject.mockImplementationOnce(async (_from, to) => {
        // Queued before the copy, so a crash here can't leave an untracked object.
        expect(
          await prisma.pendingStorageDelete.count({ where: { storageKey: to } })
        ).toBe(1);
        return true;
      });
      const finished =
        scope === "issue"
          ? await callRoute(completeUpload, "POST", {
              params: { id: attachment.id },
            })
          : await callRoute(postComment, "POST", {
              params: { id: String(issue.id) },
              body: { body: "File", attachmentIds: [attachment.id] },
            });
      expect(finished.ok).toBe(true);
      await flushAfter();

      const ready = await prisma.attachment.findUniqueOrThrow({
        where: { id: attachment.id },
      });
      expect(ready.status).toBe("READY");
      expect(ready.storageKey).not.toBe(before.storageKey);
      expect(storageMocks.copyObject).toHaveBeenLastCalledWith(
        before.storageKey,
        ready.storageKey
      );
      expect(
        await prisma.pendingStorageDelete.count({
          where: { storageKey: ready.storageKey },
        })
      ).toBe(0);
      expect(storageMocks.deleteObjects).toHaveBeenCalledWith([
        before.storageKey,
      ]);

      // Presign, PUT, complete, DELETE, then PUT again: the upload key stays queued.
      expect(
        (
          await callRoute(deleteAttachment, "DELETE", {
            params: { id: attachment.id },
          })
        ).status
      ).toBe(200);
      await flushAfter();
      const queued = await prisma.pendingStorageDelete.findMany({
        where: { storageKey: { startsWith: before.storageKey } },
      });
      expect(queued.map((row) => row.storageKey)).toEqual([before.storageKey]);
      expect(queued[0].deleteAfter.getTime()).toBeGreaterThan(
        before.createdAt.getTime() + ATTACHMENT_UPLOAD_URL_TTL_SECONDS * 1000
      );
    }
  });

  it("keeps the upload PENDING and the copy queued when finishing fails", async () => {
    signInAs(owner);
    const { attachment } = await (
      await callRoute(presignUpload, "POST", {
        params: { id: String(issue.id) },
        body: { filename: "a.png", mimeType: "image/png", size: 100, scope: "issue" },
      })
    ).json();

    // The upload disappeared between the check and the copy.
    storageMocks.copyObject.mockResolvedValueOnce(false);
    const gone = await callRoute(completeUpload, "POST", {
      params: { id: attachment.id },
    });
    expect(gone.status).toBe(400);

    const row = await prisma.attachment.findUniqueOrThrow({
      where: { id: attachment.id },
    });
    expect(row.status).toBe("PENDING");
    const [, copyKey] = storageMocks.copyObject.mock.lastCall!;
    const queued = await prisma.pendingStorageDelete.findUniqueOrThrow({
      where: { storageKey: copyKey },
    });
    expect(queued.deleteAfter.getTime()).toBeGreaterThan(Date.now());

    expect(
      (
        await callRoute(completeUpload, "POST", {
          params: { id: attachment.id },
        })
      ).status
    ).toBe(200);
  });

  it("holds the pending comment upload cap across issues when presigns run together", async () => {
    signInAs(member);
    await prisma.attachment.createMany({
      data: Array.from(
        { length: MAX_PENDING_COMMENT_ATTACHMENTS_PER_USER - 1 },
        (_, idx) => ({
          issueId: issue.id,
          uploaderId: member.id,
          scope: "COMMENT" as const,
          storageKey: `cap/${idx}`,
          filename: "a.png",
          mimeType: "image/png",
          size: 1,
        })
      ),
    });
    const issues = [];
    for (let i = 0; i < 5; i++) {
      issues.push(await createIssue({ group, author: owner }));
    }
    const statuses = await Promise.all(
      issues.map(async ({ id }) =>
        (
          await callRoute(presignUpload, "POST", {
            params: { id: String(id) },
            body: { filename: "a.png", mimeType: "image/png", size: 1 },
          })
        ).status
      )
    );
    expect(statuses.sort()).toEqual([201, 400, 400, 400, 400]);
  });

  it("gives a file the extension of its declared type", async () => {
    signInAs(member);
    const presignName = async (filename: string, mimeType: string) =>
      (
        await (
          await callRoute(presignUpload, "POST", {
            params: { id: String(issue.id) },
            body: { filename, mimeType, size: 1 },
          })
        ).json()
      ).attachment.filename;
    expect(await presignName("invoice.exe", "application/pdf")).toBe(
      "invoice.exe.pdf"
    );
    expect(await presignName("page.html", "text/plain")).toBe("page.html.txt");
    expect(await presignName("invoice.exe.", "application/pdf")).toMatch(
      /\.pdf$/
    );
    expect(await presignName("photo.JPEG", "image/jpeg")).toBe("photo.JPEG");
    expect(await presignName("README", "text/plain")).toBe("README.txt");
    const long = await presignName(`${"a".repeat(196)}.exe`, "image/png");
    expect(long).toHaveLength(MAX_ATTACHMENT_FILENAME_LENGTH);
    expect(long.endsWith(".png")).toBe(true);
  });

  it("leaves no copy behind when a comment or an upload can't be finished", async () => {
    signInAs(owner);
    const presign = async (scope: "issue" | "comment") =>
      (
        await (
          await callRoute(presignUpload, "POST", {
            params: { id: String(issue.id) },
            body: { filename: "a.png", mimeType: "image/png", size: 1, scope },
          })
        ).json()
      ).attachment.id as string;
    const post = (attachmentIds: string[], parentId?: number) =>
      callRoute(postComment, "POST", {
        params: { id: String(issue.id) },
        body: { body: "File", attachmentIds, parentId },
      });

    // A bad parent is refused before anything is copied.
    const first = await presign("comment");
    expect((await post([first], 999_999)).status).toBe(404);
    expect(storageMocks.copyObject).not.toHaveBeenCalled();

    // Two comments at once with one file: the loser removes its copy.
    const statuses = (await Promise.all([post([first]), post([first])])).map(
      (res) => res.status
    );
    expect(statuses.sort()).toEqual([201, 400]);
    const { storageKey } = await prisma.attachment.findUniqueOrThrow({
      where: { id: first },
    });

    // The second file is gone, so the copy of the first one is removed.
    const [second, third] = [await presign("comment"), await presign("comment")];
    storageMocks.copyObject
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    expect((await post([second, third])).status).toBe(400);

    // The issue filled up while this upload was running.
    const late = await presign("issue");
    await prisma.attachment.createMany({
      data: Array.from({ length: MAX_ATTACHMENTS_PER_ISSUE }, (_, idx) => ({
        issueId: issue.id,
        uploaderId: owner.id,
        scope: "ISSUE" as const,
        storageKey: `late/${idx}`,
        filename: "a.png",
        mimeType: "image/png",
        size: 1,
        status: "READY" as const,
      })),
    });
    expect(
      (await callRoute(completeUpload, "POST", { params: { id: late } })).status
    ).toBe(400);

    const removed = storageMocks.deleteObjects.mock.calls.flatMap(
      ([keys]) => keys
    );
    const copies = storageMocks.copyObject.mock.calls.map(([, to]) => to);
    const missing = copies.at(-2)!; // Its source was gone, so it never existed.
    for (const key of copies) {
      if (key === storageKey || key === missing) continue;
      expect(removed).toContain(key);
      expect(
        await prisma.pendingStorageDelete.count({ where: { storageKey: key } })
      ).toBe(0);
    }
    expect(removed).not.toContain(storageKey);
  });

  it("cleanup cron drains more than one batch, and stops when R2 fails", async () => {
    const past = new Date(Date.now() - 1000);
    const total = ATTACHMENT_CLEANUP_BATCH_SIZE + 5;
    await prisma.pendingStorageDelete.createMany({
      data: Array.from({ length: total }, (_, idx) => ({
        storageKey: `many/${idx}`,
        deleteAfter: past,
      })),
    });
    const run = async () =>
      (
        await cleanupCron(
          new Request("http://localhost/cron", {
            headers: { authorization: "Bearer test-cron-secret" },
          })
        )
      ).json();

    storageMocks.deleteObjects.mockImplementationOnce(async (keys) => ({
      deleted: [],
      failed: keys,
    }));
    expect(await run()).toMatchObject({
      objectsDeleted: 0,
      objectsFailed: ATTACHMENT_CLEANUP_BATCH_SIZE,
    });
    expect(await run()).toMatchObject({
      objectsDeleted: total,
      objectsFailed: 0,
    });
  });

  it("cleanup cron retries failed R2 deletes, preserves READY rows, and demo reset queues R2 keys", async () => {
    const oldDate = new Date(Date.now() - ATTACHMENT_PENDING_TTL_MS - 60_000);
    const stale = await prisma.attachment.create({
      data: {
        issueId: issue.id,
        uploaderId: owner.id,
        scope: "COMMENT",
        storageKey: "stale/key",
        filename: "old.png",
        mimeType: "image/png",
        size: 100,
        status: "PENDING",
        createdAt: oldDate,
      },
    });
    const fresh = await prisma.attachment.create({
      data: {
        issueId: issue.id,
        uploaderId: owner.id,
        scope: "COMMENT",
        storageKey: "fresh/key",
        filename: "new.png",
        mimeType: "image/png",
        size: 100,
        status: "PENDING",
      },
    });
    const readyOld = await prisma.attachment.create({
      data: {
        issueId: issue.id,
        uploaderId: owner.id,
        scope: "ISSUE",
        storageKey: "ready/key",
        filename: "keep.png",
        mimeType: "image/png",
        size: 100,
        status: "READY",
        createdAt: oldDate,
      },
    });
    await prisma.pendingStorageDelete.create({
      data: { storageKey: "flaky/key", deleteAfter: oldDate },
    });

    // Simulate R2 failing to delete `flaky/key` while deleting `stale/key`.
    storageMocks.deleteObjects.mockResolvedValueOnce({
      deleted: ["stale/key"],
      failed: ["flaky/key"],
    });

    expect((await cleanupCron(new Request("http://localhost/cron"))).status).toBe(
      401
    );
    const first = await cleanupCron(
      new Request("http://localhost/cron", {
        headers: { authorization: "Bearer test-cron-secret" },
      })
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      deleted: 1,
      objectsDeleted: 1,
      objectsFailed: 1,
    });
    expect(
      await prisma.attachment.findUnique({ where: { id: stale.id } })
    ).toBeNull();
    expect(
      await prisma.attachment.findUnique({ where: { id: fresh.id } })
    ).not.toBeNull();
    expect(
      await prisma.attachment.findUnique({ where: { id: readyOld.id } })
    ).not.toBeNull();
    // `stale/key` is cleared from queue, while `flaky/key` stays queued for retry.
    expect(
      await prisma.pendingStorageDelete.findUnique({
        where: { storageKey: "stale/key" },
      })
    ).toBeNull();
    expect(
      await prisma.pendingStorageDelete.findUnique({
        where: { storageKey: "flaky/key" },
      })
    ).not.toBeNull();

    // Next cron run retries `flaky/key` and removes it once R2 succeeds.
    storageMocks.deleteObjects.mockResolvedValueOnce({
      deleted: ["flaky/key"],
      failed: [],
    });
    const second = await cleanupCron(
      new Request("http://localhost/cron", {
        headers: { authorization: "Bearer test-cron-secret" },
      })
    );
    expect(await second.json()).toEqual({
      deleted: 0,
      objectsDeleted: 1,
      objectsFailed: 0,
    });
    expect(
      await prisma.pendingStorageDelete.findUnique({
        where: { storageKey: "flaky/key" },
      })
    ).toBeNull();

    // Demo reset queues R2 keys for files uploaded by a real member in the demo group.
    const { groupId: demoGroupId } = await seedDemo(prisma);
    const demoIssue = await prisma.issue.findFirstOrThrow({
      where: { groupId: demoGroupId },
    });
    await prisma.attachment.create({
      data: {
        issueId: demoIssue.id,
        uploaderId: member.id,
        scope: "ISSUE",
        storageKey: "demo/member-upload.png",
        filename: "member-upload.png",
        mimeType: "image/png",
        size: 123,
        status: "READY",
      },
    });
    await seedDemo(prisma);
    expect(
      await prisma.pendingStorageDelete.findUnique({
        where: { storageKey: "demo/member-upload.png" },
      })
    ).not.toBeNull();
  });
});
