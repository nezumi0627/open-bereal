import { readFile, unlink } from "node:fs/promises";
import { BeRealClient } from "./src/index.js";
const saved = JSON.parse(await readFile(".firebase-custom-token.json", "utf-8")) as { token: string; uid: string };
const otp = JSON.parse(await readFile(".otp-session.json", "utf-8")) as { deviceId?: string };
const client = new BeRealClient({ timezone: "Asia/Tokyo", deviceId: otp.deviceId });
try {
  const session = await client.auth.exchangeToken(saved.token, saved.uid);
  console.log("LOGIN OK uid=", session.uid, "expires=", new Date(session.accessTokenExpiresAt).toISOString());
  const me = await client.person.getMe();
  console.log("getMe OK:", JSON.stringify(me).slice(0, 500));
  await unlink(".firebase-custom-token.json").catch(() => undefined);
} catch (e) {
  console.error("FAIL", e instanceof Error ? e.message : e);
  process.exit(1);
}
