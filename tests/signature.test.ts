import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { createBeRealSignature } from "../src/index.js";

// Fake key for tests only — 32 zero bytes, hex-encoded. The real HMAC
// key is never in this repo; it comes from the user's own secrets
// (see docs/EXTRACT-SECRETS.md).
const FAKE_HMAC_KEY_HEX = "00".repeat(32);

const DEVICE_ID = "fake-device-id-0123456789abcdef";
const TIMEZONE = "Asia/Tokyo";
const TIMESTAMP = 1765850000;

/** Independent re-implementation of the signature scheme, straight from the spec. */
function expectedSignature(deviceId: string, timezone: string, timestamp: number): string {
  const payload = `${deviceId}${timezone}${timestamp}`;
  const hmac = createHmac("sha256", Buffer.from(FAKE_HMAC_KEY_HEX, "hex"));
  hmac.update(Buffer.from(payload, "utf8").toString("base64"), "utf8");
  const hash = hmac.digest();
  return Buffer.concat([Buffer.from(`1:${timestamp}:`, "utf8"), hash]).toString("base64");
}

const OPTS = { hmacKeyHex: FAKE_HMAC_KEY_HEX };

describe("createBeRealSignature", () => {
  test("decoded prefix is `1:<timestamp>:` followed by a 32-byte hash", () => {
    const sig = createBeRealSignature(DEVICE_ID, TIMEZONE, TIMESTAMP, OPTS);
    const decoded = Buffer.from(sig, "base64");
    const prefix = `1:${TIMESTAMP}:`;
    expect(decoded.subarray(0, prefix.length).toString("utf8")).toBe(prefix);
    expect(decoded.length - prefix.length).toBe(32);
  });

  test("matches an independent node:crypto HMAC-SHA256 computation", () => {
    expect(createBeRealSignature(DEVICE_ID, TIMEZONE, TIMESTAMP, OPTS)).toBe(
      expectedSignature(DEVICE_ID, TIMEZONE, TIMESTAMP),
    );
  });

  test("different timestamps give different signatures", () => {
    const a = createBeRealSignature(DEVICE_ID, TIMEZONE, TIMESTAMP, OPTS);
    const b = createBeRealSignature(DEVICE_ID, TIMEZONE, TIMESTAMP + 1, OPTS);
    expect(a).not.toBe(b);
    expect(b).toBe(expectedSignature(DEVICE_ID, TIMEZONE, TIMESTAMP + 1));
  });

  test("different device ids give different signatures", () => {
    expect(createBeRealSignature(DEVICE_ID, TIMEZONE, TIMESTAMP, OPTS)).not.toBe(
      createBeRealSignature("fake-device-id-fedcba9876543210", TIMEZONE, TIMESTAMP, OPTS),
    );
  });

  test("default timestamp is ~now", () => {
    const before = Math.floor(Date.now() / 1000);
    const sig = createBeRealSignature(DEVICE_ID, TIMEZONE, undefined, OPTS);
    const after = Math.floor(Date.now() / 1000);
    const decoded = Buffer.from(sig, "base64").toString("utf8");
    const ts = Number(decoded.split(":")[1]);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
    expect(decoded.slice(0, decoded.indexOf(":", 2) + 1)).toBe(`1:${ts}:`);
  });

  test("throws a clear error without an HMAC key", () => {
    expect(() => createBeRealSignature(DEVICE_ID, TIMEZONE, TIMESTAMP)).toThrow(/HMAC signing key is missing/);
  });
});
