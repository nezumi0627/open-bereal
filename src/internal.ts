/**
 * Internal surface — `@nezumi0627/open-bereal/internal`.
 *
 * Raw transport, proto loading, and the secrets *type* (names only).
 * These are implementation details: they can change without a major
 * version bump. No secret VALUES live here or anywhere else in this
 * package — they are supplied by the user (see `src/auth/secrets.ts`
 * and `docs/EXTRACT-SECRETS.md`). See SECURITY.md.
 */

export { ARKOSE_PUBLIC_KEY, BEREAL_CLIENT_ID } from "./auth/headers.js";
// Secrets: type + loaders only, never values. The `BeRealSecrets`
// interface lists all 34 `Secrets` cases of the official iOS client
// 4.146.0 by name; values come from the user's own secrets file,
// environment, or constructor injection.
export {
  assertLoginSecrets,
  BEREAL_SIGNATURE_HEADER_NAME,
  BEREAL_SIGNATURE_VERSION,
  type BeRealSecrets,
  loadLocalSecrets,
  loadSecretsFile,
  loadSecretsFromEnv,
  missingLoginSecrets,
  resolveSecrets,
} from "./auth/secrets.js";
export { GrpcClient } from "./utils/grpc.js";
export { buildQueryString, type HttpOptions, http } from "./utils/http.js";
export { loadOgmaRoot, lookupType, PROTO_DIR } from "./utils/proto-root.js";
