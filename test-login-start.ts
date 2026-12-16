import { writeFile } from "node:fs/promises";
import { BeRealClient } from "./src/index.js";
import { http } from "./src/utils/http.js";
import { buildIosHeaders } from "./src/auth/headers.js";
const phone = process.env.TEST_PHONE ?? "";
const appVersion = process.env.APP_VERSION ?? "4.146.0";
const appVersionCode = process.env.APP_VERSION_CODE ?? "23097";
const osVersion = process.env.OS_VERSION ?? "17.0";
// BEREAL_ENV=sandbox tries the sandbox client_secret / Firebase key
// (first candidate after de-obfuscation proved prod secrets unchanged).
const environment = process.env.BEREAL_ENV === "sandbox" ? "sandbox" as const : "production" as const;
if (!phone) { console.error("TEST_PHONE missing"); process.exit(1); }
const client = new BeRealClient({ timezone: "Asia/Tokyo", appVersion, appVersionCode, osVersion, environment });
const deviceId = client.auth.deviceId;
console.log("using", appVersion, appVersionCode, "iOS", osVersion, "env", environment, "deviceId", deviceId.slice(0, 8) + "…");
const dx = await client.auth.dataExchange(phone);
console.log("dataExchange OK length=", dx.dataExchange.length);
// request-code with EMPTY tokens (live-verified 2026-12-16: iOS headers alone suffice)
const headers = buildIosHeaders({ deviceId, timezone: "Asia/Tokyo", appVersion, appVersionCode, osVersion });
const res = await http<{ vonageRequestId: string; status: string }>("https://auth-l7.bereal.com/api/vonage/request-code", {
  method: "POST",
  headers,
  json: { deviceId, tokens: [], phoneNumber: phone },
});
console.log("requestCode OK", JSON.stringify(res));
await writeFile(".otp-session.json", JSON.stringify({ vonageRequestId: res.vonageRequestId, status: res.status, phoneNumber: phone, deviceId, appVersion, appVersionCode, osVersion, environment, createdAt: new Date().toISOString() }));
console.log("saved .otp-session.json");
