import https from "node:https";
import {
  generateRequestDetails,
  type PushSubscription,
  type RequestOptions,
} from "web-push";

/**
 * Sends one push message. The receiver may be a hostile server, so unlike
 * `sendNotification` from `web-push`, the deadline covers the whole request and
 * closes the connection, and the response body is never read.
 */
export async function sendPushRequest(
  subscription: PushSubscription,
  payload: string,
  {
    agent,
    timeoutMs,
    ...options
  }: Pick<RequestOptions, "vapidDetails" | "TTL"> & {
    agent: https.Agent;
    timeoutMs: number;
  }
): Promise<void> {
  const details = generateRequestDetails(subscription, payload, options);
  await new Promise<void>((resolve, reject) => {
    const request = https.request(details.endpoint, {
      method: details.method,
      headers: details.headers,
      agent,
      signal: AbortSignal.timeout(timeoutMs),
    });
    request.on("error", reject);
    // Node closes a `101 Upgrade` answer with no "error" and no "response", so
    // without this the promise never settles. After a result it does nothing.
    request.on("close", () =>
      reject(new Error("Push service closed the connection without an answer"))
    );
    request.on("response", (response) => {
      const statusCode = response.statusCode ?? 0;
      response.destroy();
      if (statusCode >= 200 && statusCode < 300) resolve();
      else {
        reject(
          Object.assign(new Error(`Push service answered ${statusCode}`), {
            statusCode,
          })
        );
      }
    });
    request.end(details.body);
  });
}
