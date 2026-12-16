/**
 * @nezumi0627/open-bereal — public entry point.
 *
 * Only the stable public surface lives here. App-shared secrets are
 * NOT bundled: they are supplied by the user as `BeRealSecrets`
 * (constructor injection, `secrets.local.json`, or environment
 * variables — see `docs/EXTRACT-SECRETS.md`). The raw transport
 * (`http`, `GrpcClient`, proto loading) lives under
 * `@nezumi0627/open-bereal/internal` for advanced use. See
 * SECURITY.md before touching those.
 */

export {
  AUTH_BASE,
  type AuthConfig,
  BeRealAuth,
  parseAccessToken,
  type TokenResponse,
  VONAGE_BASE,
} from "./auth/auth.js";
export {
  ANDROID_APP_VERSION,
  ANDROID_PACKAGE,
  ANDROID_VERSION_CODE,
  buildIosHeaders,
  generateDeviceId,
  IOS_APP_VERSION,
  IOS_APP_VERSION_CODE,
  IOS_BUNDLE_ID,
  IOS_MIN_OS_VERSION,
  type IosHeaderOptions,
  PINNED_APP_VERSION,
  PINNED_APP_VERSION_CODE,
  PINNED_OS_VERSION,
} from "./auth/headers.js";
export {
  assertLoginSecrets,
  type BeRealSecrets,
  loadLocalSecrets,
  loadSecretsFile,
  loadSecretsFromEnv,
  resolveSecrets,
} from "./auth/secrets.js";
export { createBeRealSignature } from "./auth/signature.js";
export { API_BASE, API_BASE_LEGACY, BeRealClient, type ClientConfig } from "./client.js";
export { type GrpcObject, OgmaApi } from "./endpoints/ogma.js";
export {
  BeRealAuthError,
  BeRealCaptchaError,
  BeRealError,
  type BeRealErrorCode,
  BeRealNotLoggedInError,
  errorCodeForStatus,
} from "./errors.js";
export type * from "./types.js";
export { GrpcError } from "./utils/grpc.js";
export { loadSession, parseSession, saveSession } from "./utils/session.js";
