const DEFAULT_PATH = "/dashboard/groups";

/** Allows only same-origin relative paths (rejecting `//evil.com` and `/\evil.com`). */
function safeTargetUrl(raw) {
  if (
    typeof raw === "string" &&
    raw.startsWith("/") &&
    !raw.startsWith("//")
  ) {
    try {
      const parsed = new URL(raw, self.location.origin);
      if (parsed.origin === self.location.origin) {
        return { path: parsed.pathname + parsed.search + parsed.hash, href: parsed.href };
      }
    } catch {
      // Fall back to the default dashboard URL below.
    }
  }
  return {
    path: DEFAULT_PATH,
    href: new URL(DEFAULT_PATH, self.location.origin).href,
  };
}

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    return;
  }

  const title =
    typeof payload.title === "string" && payload.title
      ? payload.title
      : "Issue Tracker";
  const body = typeof payload.body === "string" ? payload.body : "";
  const { path } = safeTargetUrl(payload.url);

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      data: { url: path },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const { href: targetUrl } = safeTargetUrl(event.notification.data?.url);

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url === targetUrl && "focus" in client) {
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
