/**
 * iOS headers for the official BeReal app.
 *
 * Verified against Lqm1/bereal-api `src/constants.ts` (May 2025), which
 * pins the app version it was built against:
 *   app 4.22.1, build 20404, iOS 16.6, bundle AlexisBarreyat.BeReal.
 *
 * ⚠️ STALENESS: the live app is 4.146.0 (2026-12-14, iOS 17.0+).
 * The server enforces versions via GET /settings → mandatoryVersions.
 * Replaying 4.22.1/20404 will very likely be rejected as below minimum.
 *
 * BUILD NUMBER SOLVED 2026-12-16: iOS 4.146.0 = build **23097**
 * (CFBundleVersion from a decrypted 4.146.0 IPA — Info.plist,
 * iTunesMetadata.plist and the binary's `PROGRAM:BeReal
 * PROJECT:BeReal-23097` string all agree). Use
 * appVersion "4.146.0" + appVersionCode "23097" (see IOS_APP_VERSION_CODE).
 *
 * SECRETS (2026-12-17, docs-only model): the app-shared secrets
 * (`client_secret`, Firebase keys, reCAPTCHA keys, HMAC key) are NO
 * longer constants in this file. They are supplied by the user via
 * `BeRealSecrets` (see `src/auth/secrets.ts` and
 * `docs/EXTRACT-SECRETS.md`). What the de-obfuscation proved
 * (2026-12-16, `脱難読化の記録（ローカルのみ）`) still stands:
 * the login-relevant values are unchanged from May 2025, so the live
 * /token 400 and Firebase signInWithCustomToken 403 are NOT caused by
 * rotation. The Arkose public key is NOT in the 4.146.0 Config enum
 * at all (no Arkose case; 4.146.0 uses Prelude + reCAPTCHA for
 * antibot), so the old Arkose value below is kept only as a
 * last-known value and must not be relied on. A sandbox Firebase
 * project with its own key set also exists; the production project
 * was confirmed by a Reqable HAR of the installed app.
 *
 * There is NO `x-ios-bundle-id` header — the bundle id appears only
 * inside the User-Agent. There is no `x-app-version` either; the
 * equivalents are `bereal-app-version` / `bereal-app-version-code`.
 * The 4.146.0 binary also sends `bereal-stable-device-id` (in addition
 * to `bereal-device-id`); `bereal-timezone` / `bereal-platform` /
 * `bereal-user-id` do NOT appear as strings in the 4.146.0 binary —
 * they may be Android-only (Lqm1) or constructed differently on iOS.
 * Hosts confirmed in 4.146.0 Config framework:
 * https://mobile-l7.bereal.com, https://auth-l7.bereal.com,
 * ogma-l7.bereal.com (chat host — previously "unconfirmed", now
 * confirmed present in the app), plus dev variants with /main paths.
 */
import type { BeRealSecrets } from "./secrets.js";
import { BEREAL_SIGNATURE_HEADER_NAME } from "./secrets.js";
import { createBeRealSignature } from "./signature.js";

export const IOS_BUNDLE_ID = "AlexisBarreyat.BeReal";
export const ANDROID_PACKAGE = "com.bereal.ft";

/** Latest known official iOS app version (2026-12-14, App Store). */
export const IOS_APP_VERSION = "4.146.0";
/** Build number (CFBundleVersion) of iOS 4.146.0 — extracted from a
 * decrypted 4.146.0 IPA on 2026-12-16 (see IPA 調査記録（ローカルのみ）). */
export const IOS_APP_VERSION_CODE = "23097";
/** Minimum iOS for 4.146.0 (MinimumOSVersion in its Info.plist). */
export const IOS_MIN_OS_VERSION = "17.0";
/** Latest known official Android app version (2026-12-10). */
export const ANDROID_APP_VERSION = "3.103.1";
export const ANDROID_VERSION_CODE = 3608771;

/** Pinned values from the May 2025 reference client (Lqm1/bereal-api). */
export const PINNED_APP_VERSION = "4.22.1";
export const PINNED_APP_VERSION_CODE = "20404";
export const PINNED_OS_VERSION = "16.6";

/**
 * Arkose Labs public key used by BeReal login (Lqm1 constants, May 2025).
 * NOT PRESENT in 4.146.0: de-obfuscation of the Config framework
 * (2026-12-16) recovered all 34 secrets and there is no Arkose case in
 * the `Secrets` enum; the old value appears in none of the entries.
 * The 4.146.0 app uses an Antibot module with Prelude (primary) and
 * reCAPTCHA (fallback) tokens instead — see docs/RESEARCH.md.
 * Kept as a last-known value only; do not rely on it. The live login
 * flow does not need it (request-code succeeds with empty tokens).
 * This is a *public* key, not a secret.
 */
export const ARKOSE_PUBLIC_KEY = "CCB0863E-D45D-42E9-A6C8-9E8544E8B17E";
/** BeReal OAuth client id for POST /token. Public identifier, not a secret. */
export const BEREAL_CLIENT_ID = "ios";

export interface IosHeaderOptions {
  deviceId: string;
  /** Defaults to the pinned 4.22.1 — override to "4.146.0" when known-good. */
  appVersion?: string;
  /** Defaults to pinned 20404 — override with the 4.146.0 build number. */
  appVersionCode?: string;
  /** Defaults to pinned 16.6. */
  osVersion?: string;
  /** IANA timezone, e.g. "Asia/Tokyo". Defaults to local timezone. */
  timezone?: string;
  /** Two-letter device language, e.g. "ja". Defaults to "en". */
  deviceLanguage?: string;
  /** App language, e.g. "ja-JP". Defaults to "en-US". */
  appLanguage?: string;
  /** Stable device id for the `bereal-stable-device-id` header
   *  (sent by the 4.146.0 iOS app alongside `bereal-device-id`).
   *  Defaults to deviceId when omitted. */
  stableDeviceId?: string;
  /** Firebase/BeReal access token (Bearer), when logged in. */
  accessToken?: string;
  /** user_id from the access-token JWT payload. */
  userId?: string;
  /** User-supplied secrets (`BeRealSecrets`). When `hmacKeyHex` is
   *  present, a fresh `bereal-signature` is computed; without it the
   *  signature header is omitted (unsigned requests are rejected by
   *  the login endpoints — supply secrets, see
   *  docs/EXTRACT-SECRETS.md). */
  secrets?: Partial<BeRealSecrets>;
  extra?: Record<string, string>;
}

/** Generate a random device id (UUID v4, lower-case). Persists per install. */
export function generateDeviceId(): string {
  return crypto.randomUUID();
}

/** Build the exact header set the official iOS app sends. */
export function buildIosHeaders(opts: IosHeaderOptions): Record<string, string> {
  const appVersion = opts.appVersion ?? PINNED_APP_VERSION;
  const appVersionCode = opts.appVersionCode ?? PINNED_APP_VERSION_CODE;
  const osVersion = opts.osVersion ?? PINNED_OS_VERSION;
  const timezone = opts.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const headers: Record<string, string> = {
    "user-agent": `BeReal/${appVersion} (${IOS_BUNDLE_ID}; build:${appVersionCode}; iOS ${osVersion}.0)`,
    "bereal-app-language": opts.appLanguage ?? "en-US",
    "bereal-os-version": osVersion,
    "bereal-app-version": appVersion,
    "bereal-timezone": timezone,
    "bereal-platform": "iOS",
    "bereal-app-version-code": appVersionCode,
    "bereal-device-language": opts.deviceLanguage ?? "en",
    "accept-language": opts.appLanguage ?? "en-US",
    "bereal-device-id": opts.deviceId,
    "bereal-stable-device-id": opts.stableDeviceId ?? opts.deviceId,
  };
  // Header name is the public protocol constant ("Bereal-Signature");
  // fetch lowercases header names on the wire, so the sent form is
  // identical to before. The signature itself needs the user's HMAC
  // key — without it the header is omitted rather than faked.
  if (opts.secrets?.hmacKeyHex) {
    headers[opts.secrets.signatureHeaderName ?? BEREAL_SIGNATURE_HEADER_NAME] = createBeRealSignature(
      opts.deviceId,
      timezone,
      undefined,
      { hmacKeyHex: opts.secrets.hmacKeyHex, version: opts.secrets.signatureVersion },
    );
  }
  if (opts.accessToken) headers.authorization = `Bearer ${opts.accessToken}`;
  if (opts.userId) headers["bereal-user-id"] = opts.userId;
  return { ...headers, ...opts.extra };
}
