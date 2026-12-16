import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { BeRealSession } from "../src/index.js";
import { BeRealClient, BeRealNotLoggedInError } from "../src/index.js";

const FAKE_SESSION: BeRealSession = {
  accessToken: "fake.access.token",
  refreshToken: "fake.refresh.token",
  uid: "fake-uid",
  // Far-future expiry so no refresh is ever attempted in these tests.
  accessTokenExpiresAt: Date.now() + 3600_000,
  deviceId: "fake-device-id-0123456789abcdef",
  savedAt: Date.now(),
};

interface CapturedRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** Local stub server that records every request and answers from a handler. */
function startStub(handler: (req: CapturedRequest) => { status: number; body: unknown }): Promise<{
  server: Server;
  base: string;
  requests: CapturedRequest[];
}> {
  const requests: CapturedRequest[] = [];
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const captured: CapturedRequest = {
        method: req.method ?? "GET",
        url: req.url ?? "/",
        headers: req.headers,
        body: Buffer.concat(chunks).toString("utf-8"),
      };
      requests.push(captured);
      const { status, body } = handler(captured);
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (typeof addr !== "object" || addr === null) throw new Error("stub server did not bind");
      resolve({ server, base: `http://127.0.0.1:${addr.port}`, requests });
    });
  });
}

function makeClient(base: string, logger?: { debug: (message: string, ...args: unknown[]) => void }): BeRealClient {
  const client = new BeRealClient({
    apiBase: base,
    timezone: "Asia/Tokyo",
    deviceId: FAKE_SESSION.deviceId,
    ...(logger ? { logger } : {}),
  });
  client.auth.setSession({ ...FAKE_SESSION });
  return client;
}

describe("BeRealClient authentication", () => {
  test("request without a session throws NOT_LOGGED_IN", async () => {
    const client = new BeRealClient({ apiBase: "http://127.0.0.1:1" });
    let caught: unknown;
    try {
      await client.get("content/posts/me");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(BeRealNotLoggedInError);
    expect((caught as BeRealNotLoggedInError).code).toBe("NOT_LOGGED_IN");
    expect(client.auth.getSession()).toBeNull();
  });

  test("setSession installs the session and getSession reads it back", () => {
    const client = new BeRealClient({ apiBase: "http://127.0.0.1:1" });
    client.auth.setSession({ ...FAKE_SESSION });
    expect(client.auth.getSession()).toEqual(FAKE_SESSION);
  });
});

describe("BeRealClient against a local server", () => {
  let stub: { server: Server; base: string; requests: CapturedRequest[] };

  beforeEach(async () => {
    stub = await startStub(() => ({ status: 200, body: { ok: true, echo: "fake" } }));
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => stub.server.close(() => resolve()));
  });

  test("GET returns parsed JSON and sends the bearer token", async () => {
    const client = makeClient(stub.base);
    const data = await client.get<{ ok: boolean; echo: string }>("content/posts/me");
    expect(data).toEqual({ ok: true, echo: "fake" });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]?.method).toBe("GET");
    expect(stub.requests[0]?.url).toBe("/content/posts/me");
    expect(stub.requests[0]?.headers.authorization).toBe("Bearer fake.access.token");
    expect(stub.requests[0]?.headers["bereal-user-id"]).toBe("fake-uid");
  });

  test("query arrays serialize as repeated keys (what the server received)", async () => {
    const client = makeClient(stub.base);
    await client.get("content/posts", { tag: ["a", "b"], page: 2 });
    expect(stub.requests).toHaveLength(1);
    const url = new URL(stub.requests[0]?.url ?? "", stub.base);
    expect(url.pathname).toBe("/content/posts");
    expect(url.searchParams.getAll("tag")).toEqual(["a", "b"]);
    expect(url.searchParams.get("page")).toBe("2");
    expect(stub.requests[0]?.url).not.toContain("tag=a%2Cb");
    expect(stub.requests[0]?.url).not.toContain("tag=a,b");
  });

  test("getMultiFormatUploadUrl requests the path with repeated camelCase mimeTypes params", async () => {
    const client = makeClient(stub.base);
    const data = await client.content.getMultiFormatUploadUrl(["video/mp4", "video/mp4"]);
    expect(data).toEqual({ ok: true, echo: "fake" });
    expect(stub.requests).toHaveLength(1);
    const url = new URL(stub.requests[0]?.url ?? "", stub.base);
    expect(url.pathname).toBe("/content/posts/multi-format-upload-url");
    expect(url.searchParams.getAll("mimeTypes")).toEqual(["video/mp4", "video/mp4"]);
    expect(url.searchParams.has("mime_types")).toBe(false);
  });

  test("logger receives debug lines when provided", async () => {
    const lines: string[] = [];
    const client = makeClient(stub.base, {
      debug: (message: string) => lines.push(message),
    });
    await client.get("content/posts/me");
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some((line) => line.includes("GET") && line.includes("content/posts/me"))).toBe(true);
  });

  test("request succeeds with no logger configured (silent by default)", async () => {
    const client = makeClient(stub.base);
    const data = await client.get<{ ok: boolean }>("content/posts/me");
    expect(data).toEqual({ ok: true, echo: "fake" });
  });
});

describe("BeRealClient 401 refresh-and-retry", () => {
  test("refreshes once and retries, succeeding on the second attempt", async () => {
    let calls = 0;
    const stub = await startStub(() => {
      calls += 1;
      if (calls === 1) return { status: 401, body: { error: { message: "fake expired token" } } };
      return { status: 200, body: { ok: true } };
    });
    try {
      const client = makeClient(stub.base);
      const refreshedSession: BeRealSession = {
        ...FAKE_SESSION,
        accessToken: "fake.refreshed.access.token",
      };
      let refreshCalls = 0;
      // Monkey-patch refresh on the instance: no real BeReal host is ever hit.
      client.auth.refresh = async () => {
        refreshCalls += 1;
        client.auth.setSession(refreshedSession);
        return refreshedSession;
      };
      const data = await client.get<{ ok: boolean }>("content/posts/me");
      expect(data).toEqual({ ok: true });
      expect(refreshCalls).toBe(1);
      expect(calls).toBe(2);
      expect(stub.requests).toHaveLength(2);
      expect(stub.requests[1]?.headers.authorization).toBe("Bearer fake.refreshed.access.token");
    } finally {
      await new Promise<void>((resolve) => stub.server.close(() => resolve()));
    }
  });

  test("a second 401 fails cleanly after exactly one refresh", async () => {
    const stub = await startStub(() => ({ status: 401, body: { error: { message: "fake still expired" } } }));
    try {
      const client = makeClient(stub.base);
      let refreshCalls = 0;
      client.auth.refresh = async () => {
        refreshCalls += 1;
        return { ...FAKE_SESSION };
      };
      let caught: unknown;
      try {
        await client.get("content/posts/me");
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(Error);
      expect((caught as { code?: string }).code).toBe("AUTHENTICATION_REQUIRED");
      expect(refreshCalls).toBe(1);
      expect(stub.requests).toHaveLength(2);
    } finally {
      await new Promise<void>((resolve) => stub.server.close(() => resolve()));
    }
  });
});
