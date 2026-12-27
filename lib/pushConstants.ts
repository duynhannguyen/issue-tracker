// Constants and small helpers for Web Push. This file imports nothing so both
// server and browser code can share it.

export const PUSH_SW_PATH = "/sw.js";
export const PUSH_TITLE = "Issue Tracker";
export const PUSH_MAX_SUBSCRIPTIONS_PER_USER = 10;
export const PUSH_MAX_ENDPOINT_LENGTH = 2048;
export const PUSH_MAX_KEY_LENGTH = 256;
export const PUSH_ALLOWED_KINDS = ["COMMENT", "STATUS", "ASSIGNEE"] as const;
export const DEFAULT_VAPID_SUBJECT = "mailto:admin@issue-tracker.dev";

/** Converts a base64url VAPID public key for `pushManager.subscribe`. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
