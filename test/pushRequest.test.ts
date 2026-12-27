import { createECDH, randomBytes } from "node:crypto";
import http from "node:http";
import https from "node:https";
import net, { type AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { sendPushRequest } from "@/lib/pushRequest";

const browserKeys = createECDH("prime256v1");
browserKeys.generateKeys();
const subscription = {
  endpoint: "https://push.example.test/sub/1",
  keys: {
    p256dh: browserKeys.getPublicKey("base64url"),
    auth: randomBytes(16).toString("base64url"),
  },
};

describe("sendPushRequest", () => {
  let server: http.Server;
  let closed: Promise<void>;

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  /** Sends to a local server, without TLS, in place of the push service. */
  const send = async (handler: http.RequestListener, timeoutMs = 2000) => {
    server = http.createServer(handler);
    closed = new Promise((resolve) =>
      server.on("connection", (socket) => socket.on("close", () => resolve()))
    );
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve)
    );
    const { port } = server.address() as AddressInfo;
    const agent = new https.Agent();
    agent.createConnection = () => net.connect(port, "127.0.0.1");
    return sendPushRequest(subscription, "{}", {
      vapidDetails: { subject: "mailto:a@test.dev", ...generateVAPIDKeys() },
      TTL: 60,
      agent,
      timeoutMs,
    });
  };

  it("sends the encrypted message, and reports the status of a refusal", async () => {
    let seen: http.IncomingMessage | undefined;
    await send((req, res) => {
      seen = req;
      res.writeHead(201).end();
    });
    expect(seen).toMatchObject({ method: "POST", url: "/sub/1" });
    expect(seen?.headers).toMatchObject({
      ttl: "60",
      "content-encoding": "aes128gcm",
      authorization: expect.stringContaining("vapid t="),
    });
    server.close();

    await expect(
      send((_req, res) => void res.writeHead(410).end())
    ).rejects.toMatchObject({ statusCode: 410 });
  });

  it("closes the connection at the deadline, even while data keeps coming", async () => {
    // Raw header bytes, so the socket is never idle and never answers.
    let timer: ReturnType<typeof setInterval> | undefined;
    await expect(
      send((req) => {
        req.socket.write("HTTP/1.1 201 Created\r\nX-Slow: ");
        timer = setInterval(() => req.socket.write("a"), 20);
      }, 200)
    ).rejects.toThrow();
    await closed;
    clearInterval(timer);
  });

  it("closes the connection without reading an endless body", async () => {
    let timer: ReturnType<typeof setInterval> | undefined;
    await send((_req, res) => {
      res.writeHead(201);
      timer = setInterval(() => res.write("a".repeat(1024)), 5);
    });
    await closed;
    clearInterval(timer);
  });

  it("rejects when the server answers with a protocol upgrade", async () => {
    await expect(
      send((req) => {
        req.socket.write(
          "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\n"
        );
      }, 500)
    ).rejects.toThrow();
    await closed;
  });
});
