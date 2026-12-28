import type { Group, Issue, User } from "@prisma/client";
import { getServerSession } from "next-auth";
import { after, NextRequest } from "next/server";
import { vi } from "vitest";
import { generateToken, hashToken } from "@/lib/apiTokens";
import prisma from "@/prisma/client";

export async function resetDb(): Promise<void> {
  // Groups take their members and invitations with them. One transaction is
  // much faster here than TRUNCATE.
  await prisma.$transaction([
    prisma.pendingStorageDelete.deleteMany(),
    prisma.issue.deleteMany(),
    prisma.group.deleteMany(),
    prisma.user.deleteMany(),
  ]);
  signInAs(null);
  vi.mocked(after).mockClear();
}

export function createUser(name: string): Promise<User> {
  return prisma.user.create({ data: { name, email: `${name}@test.dev` } });
}

let groupCount = 0;
export function createGroup(
  owner: User,
  members: User[] = []
): Promise<Group> {
  return prisma.group.create({
    data: {
      name: `Group ${++groupCount}`,
      creatorId: owner.id,
      members: {
        create: [
          { userId: owner.id, role: "OWNER" },
          ...members.map((member) => ({ userId: member.id })),
        ],
      },
    },
  });
}

export function createIssue({
  group,
  author,
  assignee,
  title = "Login button is broken",
}: {
  group: Group;
  author: User;
  assignee?: User;
  title?: string;
}): Promise<Issue> {
  return prisma.issue.create({
    data: {
      title,
      description: "Steps to reproduce",
      groupId: group.id,
      authorId: author.id,
      assignedToUserId: assignee?.id,
    },
  });
}

export function signInAs(user: User | null): void {
  vi.mocked(getServerSession).mockResolvedValue(
    user && { user: { id: user.id, name: user.name, email: user.email } }
  );
}

/** Stores a token for the user and returns the raw text a client would send. */
export async function createToken(
  user: User,
  overrides: { expiresAt?: Date; revokedAt?: Date } = {}
): Promise<string> {
  const raw = generateToken();
  await prisma.apiToken.create({
    data: {
      userId: user.id,
      name: "Test token",
      tokenHash: hashToken(raw),
      preview: raw.slice(0, 8),
      expiresAt: new Date(Date.now() + 86_400_000),
      ...overrides,
    },
  });
  return raw;
}

/** Calls a route handler the way Next does and returns its status and JSON body. */
export async function call(
  handler: Function,
  {
    params = {},
    body,
    rawBody,
    query = "",
    headers,
  }: {
    params?: Record<string, string>;
    body?: unknown;
    rawBody?: string;
    query?: string;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; json: any }> {
  const payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
  const request = new NextRequest(`http://localhost/api/test${query}`, {
    method: "POST",
    body: payload,
    headers,
  });
  const response: Response = await handler(request, {
    params: Promise.resolve(params),
  });
  return { status: response.status, json: await response.json() };
}

/** The body of one call to the socket server's `/publish`. */
export type PublishBody = {
  messages: { room: string; event: string; data: object }[];
  reconnectUsers: string[];
};

/**
 * Runs what the routes left for `after`, with `fetchImpl` in place of the
 * socket server, and returns the bodies that were sent.
 */
export async function runAfter(
  fetchImpl: typeof fetch = async () => new Response(null, { status: 204 })
): Promise<PublishBody[]> {
  const bodies: PublishBody[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return fetchImpl(url, init);
  });
  for (const [task] of vi.mocked(after).mock.calls) {
    await (task as () => unknown)();
  }
  vi.mocked(after).mockClear();
  spy.mockRestore();
  return bodies;
}
