/**
 * Request signature (`bereal-signature`).
 *
 * Verified against Lqm1/bereal-api `src/utils.ts` (May 2025, derived from
 * StayRealHQ/Universal):
 *   signature = base64("1:<unix_ts_seconds>:" || HMAC-SHA256(key, base64(deviceId + timezone + ts)))
 *   key = the HMAC signing key (`berealSignatureHeaderSeed`), hex-encoded.
 * Regenerated before every request; signatures are timestamp-bound.
 * The ogma-l7 gRPC traffic captured 2026-12-16 confirms the signature
 * format matches this implementation exactly.
 *
 * The HMAC key is NOT in this file: it comes from the user's own
 * secrets (`BeRealSecrets.hmacKeyHex`, see `src/auth/secrets.ts` and
 * `docs/EXTRACT-SECRETS.md`). Without it the signature cannot be
 * computed and `createBeRealSignature` throws a clear error.
 */
import { createHmac } from "node:crypto";
import { BeRealAuthError } from "../errors.js";
import { BEREAL_SIGNATURE_VERSION } from "./secrets.js";

export interface SignatureOptions {
  /** HMAC signing key, hex-encoded (`BeRealSecrets.hmacKeyHex`). */
  hmacKeyHex?: string;
  /** Signature scheme version. Defaults to "1". */
  version?: string;
}

export function createBeRealSignature(
  deviceId: string,
  timezone: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
  timestamp: number = Math.floor(Date.now() / 1000),
  opts: SignatureOptions = {},
): string {
  const keyHex = opts.hmacKeyHex;
  if (!keyHex) {
    throw new BeRealAuthError(
      "HMAC signing key is missing — supply secrets (see docs/EXTRACT-SECRETS.md). " +
        "Pass { secrets: { hmacKeyHex } } to the client, a secrets.local.json file, or BEREAL_HMAC_KEY_HEX.",
    );
  }
  const version = opts.version ?? BEREAL_SIGNATURE_VERSION;
  const payload = `${deviceId}${timezone}${timestamp}`;
  const hmac = createHmac("sha256", Buffer.from(keyHex, "hex"));
  hmac.update(Buffer.from(payload, "utf8").toString("base64"), "utf8");
  const hash = hmac.digest();
  return Buffer.concat([Buffer.from(`${version}:${timestamp}:`, "utf8"), hash]).toString("base64");
}
