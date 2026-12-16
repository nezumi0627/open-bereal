/**
 * One-off verification for the docs-only secrets refactor (2026-12-17):
 * load secrets from secrets.local.json, restore the saved session,
 * refresh the access token (exercises the injected client_secret),
 * and call getMe (exercises the injected HMAC signing key).
 * Prints statuses and the username only — never tokens.
 */
import { BeRealClient, loadLocalSecrets } from "../src/index.js";

const secrets = await loadLocalSecrets();
console.log("secrets loaded: fields present =",
  ["clientSecret", "firebaseKey", "hmacKeyHex"].filter((k) => (secrets as Record<string, unknown>)[k]).length, "/ 3");

const client = new BeRealClient({ secrets });
const restored = await client.auth.loadSavedSession();
console.log("saved session restored:", restored ? "yes" : "no");
if (!restored) {
  console.log("NO SESSION — run bun examples/login.ts first (needs SMS).");
  process.exit(2);
}
const refreshed = await client.auth.refresh();
console.log("refresh OK: new access token expires at", new Date(refreshed.accessTokenExpiresAt).toISOString());
const me = (await client.person.getMe()) as { username?: string };
console.log("getMe OK: username =", me.username);
console.log("REFACTOR VERIFIED: injected secrets work end to end.");
