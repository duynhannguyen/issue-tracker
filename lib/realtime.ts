import { SignJWT, type JWTPayload } from "jose";
import { after } from "next/server";
import { listMyGroups } from "./groups";

/** What changed. Ids only: the browser reads the data again through the API. */
export type Signal = {
  groupId: number;
  issueId?: number;
  /** Users who got a notification. */
  notify?: string[];
  /** Users whose groups changed, so their sockets need a new ticket. */
  reconnect?: string[];
};

// Realtime is off unless both are set.
const isEnabled = () =>
  Boolean(process.env.SOCKET_SECRET && process.env.NEXT_PUBLIC_SOCKET_URL);

/** A token for the socket server. `audience` says what it may be used for. */
function signToken(
  audience: "browser" | "publish",
  claims: JWTPayload = {}
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(audience)
    .setIssuedAt(now)
    .setExpirationTime(now + 60)
    .sign(new TextEncoder().encode(process.env.SOCKET_SECRET));
}

/** The ticket a browser connects with. Null when realtime is off. */
export async function createConnectToken(
  userId: string
): Promise<string | null> {
  if (!isEnabled()) return null;
  const groups = await listMyGroups(userId);
  return signToken("browser", {
    sub: userId,
    groups: groups.map((group) => group.id),
  });
}

/**
 * Tells the socket server, after the response was sent. Call it from a route,
 * once the change is saved.
 */
export function signal(change: Signal): void {
  if (isEnabled()) after(() => publish(change));
}

// Never throws: the change is saved, only the instant update is missing.
async function publish({
  groupId,
  issueId,
  notify = [],
  reconnect = [],
}: Signal): Promise<void> {
  const messages = [
    { room: `group:${groupId}`, event: "changed", data: { groupId, issueId } },
    ...notify.map((userId) => ({
      room: `user:${userId}`,
      event: "notified",
      data: {},
    })),
  ];
  try {
    // Works with and without a slash at the end of the address.
    const url = new URL("/publish", process.env.NEXT_PUBLIC_SOCKET_URL);
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await signToken("publish")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messages, reconnectUsers: reconnect }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.error(`Realtime publish failed: status ${response.status}`);
    }
  } catch (error) {
    // The whole error, because the reason (like ECONNREFUSED) is in its `cause`.
    console.error("Realtime publish failed:", error);
  }
}
