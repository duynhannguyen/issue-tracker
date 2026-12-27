// Constants and small helpers for Web Push. This file imports nothing so both
// server and browser code can share it.

export const PUSH_SW_PATH = "/sw.js";
export const PUSH_TITLE = "Issue Tracker";
export const PUSH_MAX_SUBSCRIPTIONS_PER_USER = 10;
export const PUSH_MAX_ENDPOINT_LENGTH = 2048;
export const PUSH_MAX_KEY_LENGTH = 256;
export const PUSH_TTL_SECONDS = 60 * 60;
export const PUSH_REQUEST_TIMEOUT_MS = 5000;
export const DEFAULT_VAPID_SUBJECT = "mailto:admin@issue-tracker.dev";

const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Validates that a Web Push endpoint is an HTTPS URL on a public domain name
 * (rejecting localhost, `.local`/`.internal`, single-label hosts, credentials,
 * non-443 ports, and all IPv4/IPv6 literals including hex/octal/integer forms
 * normalized by WHATWG `URL`).
 */
export function isSafePushEndpoint(value: string): boolean {
  if (
    !value ||
    value.length > PUSH_MAX_ENDPOINT_LENGTH ||
    /[\s\u0000]/.test(value)
  ) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (url.port !== "" && url.port !== "443") return false;

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || !host.includes(".")) return false;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return false;
  }
  if (host.startsWith("[") || host.includes(":") || IPV4_LITERAL.test(host)) {
    return false;
  }
  return true;
}

/** Converts a base64url VAPID public key for `pushManager.subscribe`. */
export function urlBase64ToUint8Array(
  base64String: string
): Uint8Array<ArrayBuffer> {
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
