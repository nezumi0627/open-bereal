/**
 * App-shared secrets for the official BeReal client — NAMES ONLY.
 *
 * DOCS-ONLY MODEL (2026-12-17): this library ships NO secret values.
 * Every field of `BeRealSecrets` is supplied by the user — from their
 * own `secrets.local.json` (see `secrets.example.json`), from
 * environment variables (`loadSecretsFromEnv`), or by constructor
 * injection (`new BeRealClient({ secrets })`). How to obtain the
 * values from an IPA you hold yourself is documented in
 * `docs/EXTRACT-SECRETS.md`.
 *
 * Why: BeReal sends cease-and-desist letters to unofficial clients
 * that distribute its property — BeUnblurred was archived after one
 * (see README.md). The signing key in particular was deliberately
 * never shipped in that project's repository. This library follows
 * the same line: it contains the method and the field names, never
 * the values. The 34 names below are the `Secrets` enum cases of the
 * official iOS client 4.146.0 (Config framework), recovered 2026-12-16
 * by de-obfuscation — see `脱難読化の記録（ローカルのみ）`
 * for the method (repeating-XOR, 44-byte salt) and the evidence.
 * That research record (not the published package) holds the values
 * recovered from the IPA the maintainer supplied.
 *
 * Only the login/signing fields have a call site in this library
 * (`clientSecret`, `firebaseKey`, `hmacKeyHex`, plus the signature
 * header name/version). The SDK keys (Adjust/Amplitude/Datadog/
 * AppLovin/AppHarbor/Zendesk/Shake/Klipy/Prelude) are reference-only:
 * the library never calls those third-party services. They are in
 * the type so a complete local secrets file can hold all 34 cases.
 *
 * Public protocol constants that are NOT secrets — the OAuth client
 * id (`"ios"`), the signature header name and version — stay as
 * literals below. They are visible in every request the official app
 * makes and contain no credential material.
 */

import { readFile } from "node:fs/promises";

/** All 34 `Secrets` cases of the official iOS client 4.146.0. */
export interface BeRealSecrets {
  // --- BeReal auth (required for login) ---
  /** OAuth `client_secret`, production (`authTokenProductionSecret`). */
  clientSecret?: string;
  /** OAuth `client_secret`, sandbox (`authTokenSandboxSecret`). */
  clientSecretSandbox?: string;

  // --- Firebase (required for login) ---
  /** Firebase Web API key, production project (`firebase_apiKey_prod`). */
  firebaseKey?: string;
  /** Firebase Web API key, sandbox project (`firebase_apiKey_sandbox`). */
  firebaseKeySandbox?: string;
  /** Firebase project id, production (`firebase_projectID_prod`). */
  firebaseProjectId?: string;
  /** Firebase project id, sandbox (`firebase_projectID_sandbox`). */
  firebaseProjectIdSandbox?: string;
  /** Firebase project number (gcmSenderID), production. */
  firebaseProjectNumber?: string;
  /** Firebase project number (gcmSenderID), sandbox. */
  firebaseProjectNumberSandbox?: string;
  /** Firebase Google App ID, production (`firebase_googleAppID_prod`). */
  firebaseGoogleAppId?: string;
  /** Firebase Google App ID, sandbox (`firebase_googleAppID_sandbox`). */
  firebaseGoogleAppIdSandbox?: string;
  /** Firebase OAuth client id, production (`firebase_clientID_prod`). */
  firebaseClientId?: string;
  /** Firebase OAuth client id, sandbox (`firebase_clientID_sandbox`). */
  firebaseClientIdSandbox?: string;

  // --- Request signing (required for login) ---
  /**
   * HMAC signing key (`berealSignatureHeaderSeed`), hex-encoded.
   * The recovered plaintext is an ASCII string; the library uses its
   * hex form (see `docs/EXTRACT-SECRETS.md` for the conversion).
   */
  hmacKeyHex?: string;
  /** Signature header name (`berealSignatureHeaderKey`). */
  signatureHeaderName?: string;
  /** Signature scheme version (`berealSignatureHeaderVersion`). */
  signatureVersion?: string;

  // --- reCAPTCHA (antibot fallback) ---
  /** reCAPTCHA site key, production (`recaptchaProductionKey`). */
  recaptchaSiteKey?: string;
  /** reCAPTCHA site key, development (`recaptchaDevelopmentKey`). */
  recaptchaSiteKeyDev?: string;

  // --- Analytics SDKs (reference-only) ---
  /** Adjust analytics SDK key, production (`adjustProdKey`). */
  adjustProdKey?: string;
  /** Amplitude analytics API key, production. */
  amplitudeAnalyticsProdKey?: string;
  /** Amplitude analytics API key, test. */
  amplitudeAnalyticsTestKey?: string;
  /** Amplitude Experiment key, production. */
  amplitudeExperimentProdKey?: string;
  /** Amplitude Experiment key, test. */
  amplitudeExperimentTestKey?: string;

  // --- Observability (reference-only) ---
  /** Datadog RUM application ID (`dataDogRumApplicationID`). */
  datadogRumApplicationId?: string;
  /** Datadog client token (`dataDogClientToken`). */
  datadogClientToken?: string;

  // --- Advertising SDKs (reference-only) ---
  /** AppLovin SDK key (`appLovinSDKKey`). */
  applovinSdkKey?: string;
  /** AppHarbor SDK key (`appHarborSDKKey`). */
  appharborSdkKey?: string;

  // --- Support SDKs (reference-only) ---
  /** Zendesk app ID (`zenDeskAppID`). */
  zendeskAppId?: string;
  /** Zendesk client ID (`zenDeskClientID`). */
  zendeskClientId?: string;

  // --- Feedback / media SDKs (reference-only) ---
  /** Shake (bug-reporting SDK) key, development. */
  shakeDevKey?: string;
  /** Shake (bug-reporting SDK) key, production. */
  shakeProdKey?: string;
  /** Klipy (GIF keyboard SDK) key (`klipyKey`). */
  klipyKey?: string;

  // --- Antibot / service (reference-only) ---
  /** Prelude antibot SDK client key (`preludeKey`). */
  preludeKey?: string;
  /** BeReal killswitch base URL (`beRealKillSwitchURL`). */
  killswitchUrl?: string;

  // --- De-obfuscation (reference-only) ---
  /**
   * The 44-byte XOR salt of `SecretsObfuscator` (`salt` case).
   * Not a stored entry: the app builds it at runtime from three
   * ObjC class names. Kept in the type so the de-obfuscation is
   * reproducible from a secrets file alone.
   */
  secretsObfuscatorSalt?: string;
}

/**
 * Public protocol constants (not secrets — visible in every request
 * the official app makes). Used as defaults when the matching
 * `BeRealSecrets` field is absent.
 */
export const BEREAL_SIGNATURE_HEADER_NAME = "Bereal-Signature";
export const BEREAL_SIGNATURE_VERSION = "1";

/** Environment-variable name for each `BeRealSecrets` field. */
const ENV_NAMES: { [K in keyof BeRealSecrets]: string } = {
  clientSecret: "BEREAL_CLIENT_SECRET",
  clientSecretSandbox: "BEREAL_CLIENT_SECRET_SANDBOX",
  firebaseKey: "BEREAL_FIREBASE_KEY",
  firebaseKeySandbox: "BEREAL_FIREBASE_KEY_SANDBOX",
  firebaseProjectId: "BEREAL_FIREBASE_PROJECT_ID",
  firebaseProjectIdSandbox: "BEREAL_FIREBASE_PROJECT_ID_SANDBOX",
  firebaseProjectNumber: "BEREAL_FIREBASE_PROJECT_NUMBER",
  firebaseProjectNumberSandbox: "BEREAL_FIREBASE_PROJECT_NUMBER_SANDBOX",
  firebaseGoogleAppId: "BEREAL_FIREBASE_GOOGLE_APP_ID",
  firebaseGoogleAppIdSandbox: "BEREAL_FIREBASE_GOOGLE_APP_ID_SANDBOX",
  firebaseClientId: "BEREAL_FIREBASE_CLIENT_ID",
  firebaseClientIdSandbox: "BEREAL_FIREBASE_CLIENT_ID_SANDBOX",
  hmacKeyHex: "BEREAL_HMAC_KEY_HEX",
  signatureHeaderName: "BEREAL_SIGNATURE_HEADER_NAME",
  signatureVersion: "BEREAL_SIGNATURE_VERSION",
  recaptchaSiteKey: "BEREAL_RECAPTCHA_SITE_KEY",
  recaptchaSiteKeyDev: "BEREAL_RECAPTCHA_SITE_KEY_DEV",
  adjustProdKey: "BEREAL_ADJUST_PROD_KEY",
  amplitudeAnalyticsProdKey: "BEREAL_AMPLITUDE_ANALYTICS_PROD_KEY",
  amplitudeAnalyticsTestKey: "BEREAL_AMPLITUDE_ANALYTICS_TEST_KEY",
  amplitudeExperimentProdKey: "BEREAL_AMPLITUDE_EXPERIMENT_PROD_KEY",
  amplitudeExperimentTestKey: "BEREAL_AMPLITUDE_EXPERIMENT_TEST_KEY",
  datadogRumApplicationId: "BEREAL_DATADOG_RUM_APPLICATION_ID",
  datadogClientToken: "BEREAL_DATADOG_CLIENT_TOKEN",
  applovinSdkKey: "BEREAL_APPLOVIN_SDK_KEY",
  appharborSdkKey: "BEREAL_APPHARBOR_SDK_KEY",
  zendeskAppId: "BEREAL_ZENDESK_APP_ID",
  zendeskClientId: "BEREAL_ZENDESK_CLIENT_ID",
  shakeDevKey: "BEREAL_SHAKE_DEV_KEY",
  shakeProdKey: "BEREAL_SHAKE_PROD_KEY",
  klipyKey: "BEREAL_KLIPY_KEY",
  preludeKey: "BEREAL_PRELUDE_KEY",
  killswitchUrl: "BEREAL_KILLSWITCH_URL",
  secretsObfuscatorSalt: "BEREAL_SECRETS_OBFUSCATOR_SALT",
};

/** Read secrets from environment variables (Bun loads `.env` automatically). */
export function loadSecretsFromEnv(env: Record<string, string | undefined> = process.env): Partial<BeRealSecrets> {
  const out: Partial<BeRealSecrets> = {};
  for (const [field, envName] of Object.entries(ENV_NAMES) as [keyof BeRealSecrets, string][]) {
    const value = env[envName];
    if (value) out[field] = value;
  }
  return out;
}

/**
 * Read secrets from a JSON file (default `./secrets.local.json`).
 * Returns `{}` when the file does not exist — the caller decides
 * whether that is an error. Unknown fields are ignored.
 */
export async function loadSecretsFile(path = "./secrets.local.json"): Promise<Partial<BeRealSecrets>> {
  let raw: string;
  try {
    raw = await readFile(path, "utf-8");
  } catch {
    return {};
  }
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const out: Partial<BeRealSecrets> = {};
  for (const field of Object.keys(ENV_NAMES) as (keyof BeRealSecrets)[]) {
    const value = parsed[field];
    if (typeof value === "string" && value) out[field] = value;
  }
  return out;
}

/**
 * Merge secrets from all sources. Precedence (highest first):
 * constructor input > local file > environment variables.
 */
export function resolveSecrets(
  input: Partial<BeRealSecrets> = {},
  file: Partial<BeRealSecrets> = {},
  env: Partial<BeRealSecrets> = loadSecretsFromEnv(),
): BeRealSecrets {
  return { ...env, ...file, ...input };
}

/**
 * Convenience loader for scripts and examples: local file first,
 * then environment variables. Throws a clear error (pointing at the
 * extraction doc) when no login secrets are found at all.
 */
export async function loadLocalSecrets(path = "./secrets.local.json"): Promise<BeRealSecrets> {
  const secrets = resolveSecrets({}, await loadSecretsFile(path));
  if (!secrets.clientSecret && !secrets.firebaseKey && !secrets.hmacKeyHex) {
    throw new Error(
      "No BeReal secrets found. Copy secrets.example.json to secrets.local.json and fill it in " +
        "(see docs/EXTRACT-SECRETS.md), or set BEREAL_CLIENT_SECRET / BEREAL_FIREBASE_KEY / " +
        "BEREAL_HMAC_KEY_HEX in the environment, or pass { secrets } to the client constructor.",
    );
  }
  return secrets;
}

/** Fields the library actually needs at runtime for login/signing. */
export function missingLoginSecrets(
  secrets: BeRealSecrets,
  environment: "production" | "sandbox" = "production",
): string[] {
  const missing: string[] = [];
  if (environment === "sandbox") {
    if (!secrets.clientSecretSandbox) missing.push("clientSecretSandbox");
    if (!secrets.firebaseKeySandbox) missing.push("firebaseKeySandbox");
  } else {
    if (!secrets.clientSecret) missing.push("clientSecret");
    if (!secrets.firebaseKey) missing.push("firebaseKey");
  }
  if (!secrets.hmacKeyHex) missing.push("hmacKeyHex");
  return missing;
}

/** Throw a clear, actionable error when login secrets are missing. */
export function assertLoginSecrets(secrets: BeRealSecrets, environment: "production" | "sandbox" = "production"): void {
  const missing = missingLoginSecrets(secrets, environment);
  if (missing.length > 0) {
    throw new Error(
      `Missing BeReal secrets for ${environment} login: ${missing.join(", ")}. ` +
        "Supply them via secrets.local.json, environment variables, or the { secrets } " +
        "constructor option — see docs/EXTRACT-SECRETS.md. This library ships no secret values.",
    );
  }
}
