import { readFile } from "node:fs/promises";
import { BeRealClient } from "./src/index.js";
const fb = JSON.parse(await readFile(".firebase-custom-token.json", "utf-8")) as { token: string; uid: string };
const otp = JSON.parse(await readFile(".otp-session.json", "utf-8")) as { deviceId?: string; appVersion?: string; appVersionCode?: string; osVersion?: string };
const client = new BeRealClient({ timezone: "Asia/Tokyo", deviceId: otp.deviceId, appVersion: otp.appVersion, appVersionCode: otp.appVersionCode, osVersion: otp.osVersion });
console.log("trying /token with raw custom token, version", otp.appVersion, otp.appVersionCode);
try {
  const s = await client.auth.exchangeToken(fb.token, fb.uid);
  console.log("BeReal /token (JSON, raw custom token) OK uid=", s.uid);
  const me = await client.person.getMe();
  console.log("getMe OK:", JSON.stringify(me).slice(0, 500));
} catch (e) {
  console.log("BeReal /token (JSON, raw) failed:", e instanceof Error ? e.message : e);
}
try {
  const s = await client.auth.exchangeTokenForm(fb.token, fb.uid);
  console.log("BeReal /token (form, raw custom token) OK uid=", s.uid);
} catch (e) {
  console.log("BeReal /token (form, raw) failed:", e instanceof Error ? e.message : e);
}
