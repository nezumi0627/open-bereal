import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildIosHeaders } from "../src/index.js";
import {
  assertLoginSecrets,
  BEREAL_SIGNATURE_HEADER_NAME,
  BEREAL_SIGNATURE_VERSION,
  type BeRealSecrets,
  loadSecretsFile,
  loadSecretsFromEnv,
  missingLoginSecrets,
  resolveSecrets,
} from "../src/internal.js";

// All values below are FAKE. The real secrets are never in this repo;
// they come from the user's own secrets file, environment, or
// constructor injection (see docs/EXTRACT-SECRETS.md).
const FAKE_SECRETS: BeRealSecrets = {
  clientSecret: "fake-client-secret",
  firebaseKey: "fake-firebase-key",
  hmacKeyHex: "00".repeat(32),
};

describe("secrets model (docs-only, no values in the repo)", () => {
  test("signature header name/version defaults are public protocol constants", () => {
    expect(BEREAL_SIGNATURE_HEADER_NAME).toBe("Bereal-Signature");
    expect(BEREAL_SIGNATURE_VERSION).toBe("1");
  });

  test("resolveSecrets merges env < file < constructor input", () => {
    const resolved = resolveSecrets(
      { clientSecret: "from-constructor" },
      { clientSecret: "from-file", firebaseKey: "from-file" },
      { clientSecret: "from-env", firebaseKey: "from-env", hmacKeyHex: "from-env" },
    );
    expect(resolved.clientSecret).toBe("from-constructor");
    expect(resolved.firebaseKey).toBe("from-file");
    expect(resolved.hmacKeyHex).toBe("from-env");
  });

  test("loadSecretsFromEnv reads BEREAL_* variables", () => {
    const fromEnv = loadSecretsFromEnv({
      BEREAL_CLIENT_SECRET: "fake-client-secret",
      BEREAL_HMAC_KEY_HEX: "00".repeat(32),
      UNRELATED: "ignored",
    });
    expect(fromEnv.clientSecret).toBe("fake-client-secret");
    expect(fromEnv.hmacKeyHex).toBe("00".repeat(32));
    expect((fromEnv as Record<string, unknown>).UNRELATED).toBeUndefined();
  });

  test("loadSecretsFile reads JSON and ignores unknown fields", async () => {
    const dir = await mkdtemp(join(tmpdir(), "open-bereal-secrets-"));
    try {
      const path = join(dir, "secrets.local.json");
      await writeFile(
        path,
        JSON.stringify({ clientSecret: "fake-client-secret", unknownField: "ignored", _note: "ignored" }),
      );
      const loaded = await loadSecretsFile(path);
      expect(loaded.clientSecret).toBe("fake-client-secret");
      expect((loaded as Record<string, unknown>).unknownField).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("loadSecretsFile returns {} for a missing file", async () => {
    expect(await loadSecretsFile(join(tmpdir(), "open-bereal-no-such-file.json"))).toEqual({});
  });

  test("missingLoginSecrets lists what login needs", () => {
    expect(missingLoginSecrets({})).toEqual(["clientSecret", "firebaseKey", "hmacKeyHex"]);
    expect(missingLoginSecrets(FAKE_SECRETS)).toEqual([]);
    expect(missingLoginSecrets({}, "sandbox")).toEqual(["clientSecretSandbox", "firebaseKeySandbox", "hmacKeyHex"]);
  });

  test("assertLoginSecrets throws a clear error naming the missing fields", () => {
    expect(() => assertLoginSecrets({})).toThrow(/clientSecret, firebaseKey, hmacKeyHex/);
    expect(() => assertLoginSecrets(FAKE_SECRETS)).not.toThrow();
  });

  test("buildIosHeaders signs only when an HMAC key is supplied", () => {
    const signed = buildIosHeaders({ deviceId: "fake-device-id-0123456789abcdef", secrets: FAKE_SECRETS });
    const key = Object.keys(signed).find((k) => k.toLowerCase() === "bereal-signature");
    expect(key).toBe(BEREAL_SIGNATURE_HEADER_NAME);
    expect(signed[BEREAL_SIGNATURE_HEADER_NAME]).toMatch(/^[A-Za-z0-9+/=]+$/);

    const unsigned = buildIosHeaders({ deviceId: "fake-device-id-0123456789abcdef" });
    expect(Object.keys(unsigned).some((k) => k.toLowerCase() === "bereal-signature")).toBe(false);
  });
});
