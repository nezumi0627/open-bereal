import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BeRealSession } from "../src/index.js";
import { loadSession, parseSession, saveSession } from "../src/index.js";

const FAKE_SESSION: BeRealSession = {
  accessToken: "fake.access.token",
  refreshToken: "fake.refresh.token",
  uid: "fake-uid",
  accessTokenExpiresAt: 1765850000000,
  deviceId: "fake-device-id-0123456789abcdef",
  savedAt: 1765850000000,
};

describe("parseSession", () => {
  test("returns the session for a valid shape", () => {
    expect(parseSession({ ...FAKE_SESSION })).toEqual(FAKE_SESSION);
  });

  test("fills savedAt with now when it is missing", () => {
    const { savedAt: _savedAt, ...withoutSavedAt } = FAKE_SESSION;
    const before = Date.now();
    const parsed = parseSession(withoutSavedAt);
    expect(parsed).not.toBeNull();
    expect(parsed?.savedAt).toBeGreaterThanOrEqual(before);
    expect(parsed?.savedAt).toBeLessThanOrEqual(Date.now());
    expect(parsed?.accessToken).toBe("fake.access.token");
  });

  for (const [label, input] of [
    ["null", null],
    ["undefined", undefined],
    ["a string", "fake-session"],
    ["a number", 42],
    ["an array", [FAKE_SESSION]],
    ["an empty object", {}],
  ] as const) {
    test(`returns null for garbage input: ${label}`, () => {
      expect(parseSession(input)).toBeNull();
    });
  }

  for (const [field, input] of [
    ["accessToken", { ...FAKE_SESSION, accessToken: undefined }],
    ["refreshToken", { ...FAKE_SESSION, refreshToken: undefined }],
    ["uid", { ...FAKE_SESSION, uid: undefined }],
    ["accessTokenExpiresAt", { ...FAKE_SESSION, accessTokenExpiresAt: undefined }],
    ["deviceId", { ...FAKE_SESSION, deviceId: undefined }],
  ] as const) {
    test(`returns null when ${field} is missing`, () => {
      expect(parseSession(input)).toBeNull();
    });
  }

  for (const [label, input] of [
    ["empty accessToken", { ...FAKE_SESSION, accessToken: "" }],
    ["empty refreshToken", { ...FAKE_SESSION, refreshToken: "" }],
    ["empty uid", { ...FAKE_SESSION, uid: "" }],
    ["empty deviceId", { ...FAKE_SESSION, deviceId: "" }],
    ["non-string accessToken", { ...FAKE_SESSION, accessToken: 123 }],
    ["non-number accessTokenExpiresAt", { ...FAKE_SESSION, accessTokenExpiresAt: "1765850000000" }],
  ] as const) {
    test(`returns null for invalid field values: ${label}`, () => {
      expect(parseSession(input)).toBeNull();
    });
  }
});

describe("saveSession / loadSession round-trip", () => {
  test("saves and loads the same session in a temp dir", async () => {
    const dir = await mkdtemp(join(tmpdir(), "open-bereal-session-"));
    const path = join(dir, "session.json");
    await saveSession(FAKE_SESSION, path);
    const loaded = await loadSession(path);
    expect(loaded).not.toBeNull();
    expect(loaded?.accessToken).toBe(FAKE_SESSION.accessToken);
    expect(loaded?.refreshToken).toBe(FAKE_SESSION.refreshToken);
    expect(loaded?.uid).toBe(FAKE_SESSION.uid);
    expect(loaded?.accessTokenExpiresAt).toBe(FAKE_SESSION.accessTokenExpiresAt);
    expect(loaded?.deviceId).toBe(FAKE_SESSION.deviceId);
    expect(typeof loaded?.savedAt).toBe("number");
    // The file on disk is plain JSON with the session shape.
    const onDisk = JSON.parse(await readFile(path, "utf-8")) as Record<string, unknown>;
    expect(onDisk.accessToken).toBe(FAKE_SESSION.accessToken);
    expect(onDisk.uid).toBe(FAKE_SESSION.uid);
  });

  test("loadSession returns null for a missing file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "open-bereal-session-"));
    expect(await loadSession(join(dir, "does-not-exist.json"))).toBeNull();
  });

  test("loadSession returns null for corrupt JSON", async () => {
    const dir = await mkdtemp(join(tmpdir(), "open-bereal-session-"));
    const path = join(dir, "corrupt.json");
    await writeFile(path, "{not valid json", "utf-8");
    expect(await loadSession(path)).toBeNull();
  });

  test("loadSession returns null for valid JSON with the wrong shape", async () => {
    const dir = await mkdtemp(join(tmpdir(), "open-bereal-session-"));
    const path = join(dir, "wrong-shape.json");
    await writeFile(path, JSON.stringify({ accessToken: "fake.access.token" }), "utf-8");
    expect(await loadSession(path)).toBeNull();
  });
});
