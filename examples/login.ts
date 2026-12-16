/**
 * Interactive phone login example (current auth-l7 Vonage flow).
 *
 *   bun examples/login.ts
 *
 * Steps (LIVE-VERIFIED 2026-12-16 with a real account):
 *   1. phone number (E.164, e.g. +819012345678) -> data-exchange
 *   2. request-code with EMPTY tokens (no Arkose token needed in Dec 2026)
 *   3. SMS code -> check-code -> Firebase custom token
 *   4. exchangeFirebaseCustomToken -> Firebase ID token
 *      (sends X-Ios-Bundle-Identifier; without it Firebase 403s)
 *   5. exchangeToken(ID token) -> BeReal access/refresh tokens.
 *      NOTE: the raw custom token does NOT work for /token (HTTP 400);
 *      the ID token is required.
 *   6. Session saved to `.session.json` (gitignored); profile fetched
 *      as a smoke test.
 *
 * Optional overrides: APP_VERSION (default 4.146.0), APP_VERSION_CODE
 * (default 23097), OS_VERSION, TIMEZONE. BEREAL_ENV=sandbox uses the
 * sandbox client_secret / Firebase key instead of production.
 */

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { BeRealClient, loadLocalSecrets } from "../src/index.js";

const rl = createInterface({ input: stdin, output: stdout });

// Secrets are NOT bundled with this library: they come from your own
// secrets.local.json (see docs/EXTRACT-SECRETS.md), environment
// variables, or the { secrets } constructor option.
const secrets = await loadLocalSecrets();

const client = new BeRealClient({
  timezone: process.env.TIMEZONE ?? "Asia/Tokyo",
  appVersion: process.env.APP_VERSION ?? "4.146.0",
  appVersionCode: process.env.APP_VERSION_CODE ?? "23097",
  osVersion: process.env.OS_VERSION ?? "17.0",
  environment: process.env.BEREAL_ENV === "sandbox" ? "sandbox" : "production",
  secrets,
});

const phone = (await rl.question("電話番号 (E.164, 例 +819012345678): ")).trim();
try {
  const { dataExchange } = await client.auth.dataExchange(phone);
  console.log(`data-exchange 取得OK。captcha blob: ${dataExchange.slice(0, 80)}…`);
  const otp = await client.auth.requestCodeNoToken(phone);
  console.log(`SMS を送信しました (status=${otp.status})。`);
  const code = (await rl.question("SMS コード (6桁): ")).trim();
  const checked = await client.auth.checkCode(otp, code);
  console.log(`check-code OK: uid=${checked.uid}`);
  const fb = await client.auth.exchangeFirebaseCustomToken(checked.token);
  console.log("Firebase ID トークン取得OK。");
  const session = await client.auth.exchangeToken(fb.idToken, checked.uid);
  console.log(`ログイン成功: uid=${session.uid}`);
  console.log("セッションを .session.json に保存しました。");
  const me = await client.person.getMe();
  console.log("自分のプロフィール:", JSON.stringify(me, null, 2));
} catch (err) {
  console.error("ログイン失敗:", err instanceof Error ? err.message : err);
  process.exit(1);
} finally {
  rl.close();
}
