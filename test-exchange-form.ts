import { readFile } from "node:fs/promises";
import { BeRealClient } from "./src/index.js";
import { BEREAL_CLIENT_ID, BEREAL_CLIENT_SECRET, BEREAL_CLIENT_SECRET_SANDBOX, buildIosHeaders } from "./src/auth/headers.js";
const clientSecret = process.env.BEREAL_ENV === "sandbox" ? BEREAL_CLIENT_SECRET_SANDBOX : BEREAL_CLIENT_SECRET;
const saved = JSON.parse(await readFile(".firebase-custom-token.json", "utf-8")) as { token: string; uid: string };
const otp = JSON.parse(await readFile(".otp-session.json", "utf-8")) as { deviceId?: string; appVersion?: string; appVersionCode?: string; osVersion?: string };
const deviceId = otp.deviceId ?? "test";
const headers = buildIosHeaders({ deviceId, timezone: "Asia/Tokyo", appVersion: otp.appVersion, appVersionCode: otp.appVersionCode, osVersion: otp.osVersion });
// OAuth /token usually expects form-urlencoded, not JSON. Try that.
const body = new URLSearchParams({ client_id: BEREAL_CLIENT_ID, client_secret: clientSecret, grant_type: "firebase", token: saved.token });
const res = await fetch("https://auth-l7.bereal.com/token", {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
  body,
});
console.log("status", res.status, await res.text().then(t => t.slice(0, 500)));
