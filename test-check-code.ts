import { readFile, unlink, writeFile } from "node:fs/promises";
import { BeRealClient } from "./src/index.js";
const code = process.env.TEST_CODE ?? "";
if (!code) { console.error("TEST_CODE missing"); process.exit(1); }
const otp = JSON.parse(await readFile(".otp-session.json", "utf-8")) as { vonageRequestId: string; phoneNumber: string; deviceId?: string; appVersion?: string; appVersionCode?: string; osVersion?: string; environment?: "production" | "sandbox" };
const client = new BeRealClient({ timezone: "Asia/Tokyo", deviceId: otp.deviceId, appVersion: otp.appVersion, appVersionCode: otp.appVersionCode, osVersion: otp.osVersion, environment: otp.environment });
console.log("env", otp.environment ?? "production");
try {
  const checked = await client.auth.checkCode({ vonageRequestId: otp.vonageRequestId, status: "0", phoneNumber: otp.phoneNumber }, code);
  console.log("checkCode OK uid=", checked.uid);
  // Save the Firebase custom token BEFORE any exchange, so a failed
  // /token attempt does not lose it (2026-12-16 lesson).
  await writeFile(".firebase-custom-token.json", JSON.stringify({ token: checked.token, uid: checked.uid, savedAt: Date.now() }));
  // Decode the custom-token JWT payload (no verification, just claims) to
  // confirm which Firebase project it was issued for before exchanging.
  try {
    const payload = JSON.parse(Buffer.from(checked.token.split(".")[1], "base64url").toString("utf8"));
    console.log("custom token claims: aud=", payload.aud, "iss=", payload.iss, "uid=", payload.uid);
  } catch { console.log("custom token is not a decodable JWT"); }
  const fb = await client.auth.exchangeFirebaseCustomToken(checked.token);
  console.log("Firebase signInWithCustomToken OK, idToken length=", fb.idToken.length);
  let session;
  try {
    session = await client.auth.exchangeToken(fb.idToken, checked.uid);
    console.log("BeReal /token with Firebase ID token OK");
  } catch (e) {
    console.log("BeReal /token with ID token failed, trying raw custom token:", e instanceof Error ? e.message : e);
    session = await client.auth.exchangeToken(checked.token, checked.uid);
    console.log("BeReal /token with raw custom token OK");
  }
  console.log("LOGIN OK uid=", session.uid, "expires=", new Date(session.accessTokenExpiresAt).toISOString());
  const me = await client.person.getMe();
  console.log("getMe OK:", JSON.stringify(me).slice(0, 500));
  await unlink(".otp-session.json").catch(() => undefined);
  await unlink(".firebase-custom-token.json").catch(() => undefined);
} catch (e) {
  console.error("FAIL", e instanceof Error ? e.message : e);
  process.exit(1);
}
