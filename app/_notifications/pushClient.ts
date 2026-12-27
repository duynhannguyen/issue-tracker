"use client";

import axios from "axios";
import { PUSH_SW_PATH } from "@/lib/pushConstants";

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export async function getBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const registration =
      await navigator.serviceWorker.getRegistration(PUSH_SW_PATH);
    return (await registration?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

/**
 * Best-effort cleanup of this browser's Web Push subscription before sign-out.
 * Removes the server record while the session is still valid and always
 * unsubscribes the browser so a shared device stops receiving old pushes.
 */
export async function unsubscribeBrowserPush({
  notifyServer = true,
}: { notifyServer?: boolean } = {}): Promise<void> {
  const subscription = await getBrowserPushSubscription();
  if (!subscription) return;
  if (notifyServer) {
    try {
      await axios.delete("/api/push/subscribe", {
        data: { endpoint: subscription.endpoint },
      });
    } catch {
      // Still unsubscribe locally if the session already expired or network fails.
    }
  }
  try {
    await subscription.unsubscribe();
  } catch {
    // Never block sign-out on a broken Service Worker / PushManager.
  }
}

/**
 * Drops any local browser push subscription that does not belong to the active
 * session (session expired, logged out elsewhere, or switched accounts).
 */
export async function syncPushSubscriptionWithSession(
  status: "loading" | "authenticated" | "unauthenticated"
): Promise<void> {
  if (status === "loading") return;
  const subscription = await getBrowserPushSubscription();
  if (!subscription) return;

  if (status === "unauthenticated") {
    try {
      // next-auth also reports "unauthenticated" when its own request failed.
      // Only an empty object from the server means that there is no session.
      const { data } = await axios.get<unknown>("/api/auth/session");
      const isSignedOut =
        typeof data === "object" &&
        data !== null &&
        Object.keys(data).length === 0;
      if (isSignedOut) await subscription.unsubscribe();
    } catch {
      // Best-effort cleanup.
    }
    return;
  }

  try {
    const { data } = await axios.get<{
      enabled: boolean;
      subscribed: boolean;
      demoBlocked: boolean;
    }>("/api/push/subscribe", {
      params: { endpoint: subscription.endpoint },
    });
    if (!data.enabled || data.demoBlocked || !data.subscribed) {
      await subscription.unsubscribe();
    }
  } catch {
    // Keep the subscription when the check fails due to a transient error.
  }
}
