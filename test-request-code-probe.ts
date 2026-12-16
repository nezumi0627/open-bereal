import { BeRealClient } from "./src/index.js";
import { http } from "./src/utils/http.js";
import { buildIosHeaders, generateDeviceId } from "./src/auth/headers.js";
const phone = process.env.TEST_PHONE ?? "";
if (!phone) { console.error("TEST_PHONE missing"); process.exit(1); }
const deviceId = generateDeviceId();
const headers = buildIosHeaders({ deviceId, timezone: "Asia/Tokyo" });
// Probe only: request-code with an EMPTY tokens array, to test whether
// iOS headers alone bypass the Arkose token requirement.
// This sends NO SMS if the server rejects it (expected).
try {
  const res = await http<{ vonageRequestId: string; status: string }>("https://auth-l7.bereal.com/api/vonage/request-code", {
    method: "POST",
    headers,
    json: { deviceId, tokens: [], phoneNumber: phone },
  });
  console.log("OK", JSON.stringify(res));
  const { writeFile } = await import("node:fs/promises");
  await writeFile(".otp-session.json", JSON.stringify({ vonageRequestId: res.vonageRequestId, status: res.status, phoneNumber: phone, deviceId, createdAt: new Date().toISOString() }));
} catch (e) {
  console.error("RESULT", e instanceof Error ? e.message : e);
}
