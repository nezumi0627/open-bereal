import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { BeRealError } from "../src/index.js";
import { buildQueryString, http } from "../src/internal.js";

describe("buildQueryString", () => {
  test("array values repeat the key, never comma-join", () => {
    expect(buildQueryString({ a: ["1", "2"] })).toBe("a=1&a=2");
    expect(buildQueryString({ mimeTypes: ["video/mp4", "video/mp4"] })).toBe(
      "mimeTypes=video%2Fmp4&mimeTypes=video%2Fmp4",
    );
  });

  test("encodes special characters", () => {
    const qs = buildQueryString({ q: "a b&c=d", tag: "café" });
    const params = new URLSearchParams(qs);
    expect(params.get("q")).toBe("a b&c=d");
    expect(params.get("tag")).toBe("café");
    expect(qs).not.toContain(" ");
    expect(qs).not.toContain("a b&c");
  });

  test("numbers are stringified", () => {
    expect(buildQueryString({ page: 2, limit: 25 })).toBe("page=2&limit=25");
  });

  test("empty object serializes to an empty string", () => {
    expect(buildQueryString({})).toBe("");
  });

  test("mixed scalar and array values keep insertion order", () => {
    expect(buildQueryString({ x: "1", y: ["a", "b"], z: "3" })).toBe("x=1&y=a&y=b&z=3");
  });
});

describe("http() against a local server", () => {
  let server: Server;
  let base: string;

  beforeEach(async () => {
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/ok") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ hello: "world", n: 42 }));
      } else if (url.pathname === "/not-found") {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "fake not found" } }));
      } else if (url.pathname === "/rate-limited") {
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "slow down" }));
      } else if (url.pathname === "/slow") {
        // Never responds; the client-side timeout must fire first.
      } else {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "unexpected path" }));
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (typeof addr !== "object" || addr === null) throw new Error("server did not bind");
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  test("200 returns the parsed JSON body", async () => {
    const data = await http<{ hello: string; n: number }>(`${base}/ok`);
    expect(data).toEqual({ hello: "world", n: 42 });
  });

  test("404 throws BeRealError with code NOT_FOUND and the body attached", async () => {
    let caught: unknown;
    try {
      await http(`${base}/not-found`);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(BeRealError);
    const err = caught as BeRealError;
    expect(err.status).toBe(404);
    expect(err.code).toBe("NOT_FOUND");
    expect(err.body).toEqual({ error: { message: "fake not found" } });
    expect(err.message).toContain("HTTP 404");
  });

  test("429 throws BeRealError with code RATE_LIMITED", async () => {
    let caught: unknown;
    try {
      await http(`${base}/rate-limited`);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(BeRealError);
    const err = caught as BeRealError;
    expect(err.status).toBe(429);
    expect(err.code).toBe("RATE_LIMITED");
  });

  test("slow server + short timeoutMs throws with code TIMEOUT", async () => {
    let caught: unknown;
    try {
      await http(`${base}/slow`, { timeoutMs: 100 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(BeRealError);
    expect((caught as BeRealError).code).toBe("TIMEOUT");
  });

  test("connection refused throws with code NETWORK", async () => {
    // Port 1 on loopback is (practically) never listening.
    let caught: unknown;
    try {
      await http("http://127.0.0.1:1/unreachable", { timeoutMs: 2000 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(BeRealError);
    expect((caught as BeRealError).code).toBe("NETWORK");
  });
});
