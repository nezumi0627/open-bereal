/**
 * Auth module — phone OTP login via the current auth-l7 flow.
 *
 * Verified against Lqm1/bereal-api `src/auth-l7.ts` (May 2025), read
 * directly from source:
 *
 *   1. dataExchange({phoneNumber})
 *      POST https://auth-l7.bereal.com/api/vonage/data-exchange
 *      -> { dataExchange }  (blob used as the captcha challenge)
 *   2. Arkose token (public key CCB0863E-D45D-42E9-A6C8-9E8544E8B17E,
 *      identifier "AR") or reCAPTCHA fallback (identifier "RE").
 *      The token field itself is still required by request-code — iOS
 *      headers do NOT delete it. What the iOS headers (genuine BeReal
 *      User-Agent + bereal-* headers + signature + stable deviceId)
 *      do is lower Arkose's risk score, so Arkose usually returns a
 *      SUPPRESSED token (sup=1, transparent mode) with NO puzzle shown
 *      to the user. That is the "captcha bypass": no puzzle to solve,
 *      not no token at all. The token is produced silently by the
 *      native Arkose SDK / a WKWebView loading Arkose with the iOS
 *      UA. Web pages cannot do this (browser UA is forced), which is
 *      why BeUnblurred (web) broke while native clients kept working.
 *      StayReal's extra trick (2025-01): loading Arkose from a data:
 *      URL iframe makes window.origin/site null, which appends the
 *      `rid` field BeReal's server expects on the token.
 *   3. requestCode({deviceId, tokens:[{token, identifier}], phoneNumber})
 *      POST https://auth-l7.bereal.com/api/vonage/request-code
 *      -> { vonageRequestId, status }  (6-digit SMS via Vonage)
 *   4. checkCode({code, vonageRequestId})
 *      POST https://auth-l7.bereal.com/api/vonage/check-code
 *      -> { status, token: <firebase-custom-token>, uid }
 *   5. token({client_id:"ios", client_secret, grant_type:"firebase", token})
 *      POST https://auth-l7.bereal.com/token
 *      -> { token_type:"Bearer", access_token: <JWT>, expires_in,
 *           scope, refresh_token: <opaque> }
 *   6. Refresh: same /token with grant_type:"refresh_token".
 *
 * Access token is a JWT; `user_id` claim feeds the `bereal-user-id`
 * header. All auth calls carry the iOS headers + a fresh signature.
 *
 * STATUS: LOGIN VERIFIED LIVE 2026-12-16 with a real account
 * (data-exchange -> request-code with empty tokens -> check-code ->
 * exchangeFirebaseCustomToken -> exchangeToken -> getMe).
 * Two gotchas found live: (1) signInWithCustomToken requires the
 * X-Ios-Bundle-Identifier header (Firebase key is bundle-restricted;
 * 403 without it). (2) /token requires the Firebase ID token, not
 * the raw custom token (400 if sent raw). Secrets verified unchanged
 * vs May 2025 by de-obfuscation of the 4.146.0 IPA. See docs/RESEARCH.md.
 */

import { BeRealAuthError, BeRealCaptchaError } from "../errors.js";
import type { BeRealSession, OtpSession } from "../types.js";
import { http } from "../utils/http.js";
import { loadSession, saveSession } from "../utils/session.js";
import { BEREAL_CLIENT_ID, buildIosHeaders, generateDeviceId, IOS_BUNDLE_ID } from "./headers.js";
import { assertLoginSecrets, type BeRealSecrets, resolveSecrets } from "./secrets.js";

export const AUTH_BASE = "https://auth-l7.bereal.com";
export const VONAGE_BASE = "https://auth-l7.bereal.com/api/vonage";

export interface AuthConfig {
  deviceId?: string;
  sessionPath?: string;
  /** IANA timezone for headers/signature, e.g. "Asia/Tokyo". */
  timezone?: string;
  /** Override the pinned app version (e.g. "4.146.0"). */
  appVersion?: string;
  /** Override the pinned version code (build number for the app version). */
  appVersionCode?: string;
  /** Override the pinned OS version (e.g. "17.0"). */
  osVersion?: string;
  /**
   * Server environment. Defaults to "production".
   * Set "sandbox" to try the sandbox client_secret / Firebase key
   * (development project).
   */
  environment?: "production" | "sandbox";
  /**
   * App-shared secrets (`BeRealSecrets` — client_secret, Firebase
   * keys, HMAC key). This library ships no secret values: supply them
   * from your own `secrets.local.json`, environment variables, or
   * here. Missing values fall back to the environment
   * (`loadSecretsFromEnv`); login throws a clear error when the
   * required ones are absent. See docs/EXTRACT-SECRETS.md.
   */
  secrets?: Partial<BeRealSecrets>;
}

export interface TokenResponse {
  token_type: string;
  access_token: string;
  expires_in: number;
  scope: string;
  refresh_token: string;
}

export function parseAccessToken(token: string): { user_id: string; exp: number; [k: string]: unknown } {
  const part = token.split(".")[1] ?? "";
  const json = Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf-8");
  return JSON.parse(json) as { user_id: string; exp: number; [k: string]: unknown };
}

export class BeRealAuth {
  readonly deviceId: string;
  private readonly cfg: AuthConfig;
  private readonly secrets: BeRealSecrets;
  private session: BeRealSession | null = null;

  constructor(cfg: AuthConfig = {}) {
    this.cfg = cfg;
    // Constructor input wins over environment variables.
    this.secrets = resolveSecrets(cfg.secrets);
    this.deviceId = cfg.deviceId ?? generateDeviceId();
  }

  /** Resolved secrets (constructor input merged over environment). */
  getSecrets(): BeRealSecrets {
    return this.secrets;
  }

  /** client_secret for the configured environment (prod default). */
  private get clientSecret(): string {
    const value = this.cfg.environment === "sandbox" ? this.secrets.clientSecretSandbox : this.secrets.clientSecret;
    if (!value) {
      assertLoginSecrets(this.secrets, this.cfg.environment ?? "production");
      throw new BeRealAuthError("BeReal client_secret is missing.");
    }
    return value;
  }

  /** Firebase Web API key for the configured environment (prod default). */
  private get firebaseKey(): string {
    const value = this.cfg.environment === "sandbox" ? this.secrets.firebaseKeySandbox : this.secrets.firebaseKey;
    if (!value) {
      assertLoginSecrets(this.secrets, this.cfg.environment ?? "production");
      throw new BeRealAuthError("Firebase API key is missing.");
    }
    return value;
  }

  getSession(): BeRealSession | null {
    return this.session;
  }

  /**
   * Install a session obtained elsewhere (e.g. restored from your own
   * storage via `parseSession`). Same semantics as loading a saved
   * session: the client's own deviceId is kept. Does not write
   * anything to disk — call saveSession() if you want it persisted.
   */
  setSession(session: BeRealSession): void {
    this.session = session;
  }

  async loadSavedSession(path?: string): Promise<BeRealSession | null> {
    this.session = await loadSession(path ?? this.cfg.sessionPath ?? ".session.json");
    return this.session;
  }

  async saveSession(path?: string): Promise<void> {
    if (!this.session) throw new BeRealAuthError("No session to save — log in first.");
    await saveSession(this.session, path ?? this.cfg.sessionPath ?? ".session.json");
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    return buildIosHeaders({
      deviceId: this.deviceId,
      timezone: this.cfg.timezone,
      appVersion: this.cfg.appVersion,
      appVersionCode: this.cfg.appVersionCode,
      osVersion: this.cfg.osVersion,
      accessToken: this.session?.accessToken,
      userId: this.session?.uid,
      secrets: this.secrets,
      extra,
    });
  }

  /** Step 1: start phone login. Returns the captcha challenge blob. */
  async dataExchange(phoneNumber: string): Promise<{ dataExchange: string }> {
    return http<{ dataExchange: string }>(`${VONAGE_BASE}/data-exchange`, {
      method: "POST",
      headers: this.headers(),
      json: { phoneNumber },
    });
  }

  /**
   * Step 2+3: request the SMS code. Accepts an Arkose token
   * (identifier "AR") or reCAPTCHA token ("RE").
   *
   * LIVE-VERIFIED 2026-12-16 (real account, 5 separate runs): with the
   * full iOS header set, `tokens: []` (empty array) is accepted and the
   * SMS is sent — no Arkose token is required at all in Dec 2026.
   * Use requestCodeNoToken() for that path. A token is still accepted
   * if the server ever starts enforcing it again; pass it here.
   */
  async requestCode(phoneNumber: string, captchaToken: string, identifier: "AR" | "RE" = "AR"): Promise<OtpSession> {
    if (!captchaToken) throw new BeRealCaptchaError();
    const res = await http<{ vonageRequestId: string; status: string }>(`${VONAGE_BASE}/request-code`, {
      method: "POST",
      headers: this.headers(),
      json: {
        deviceId: this.deviceId,
        tokens: [{ token: captchaToken, identifier }],
        phoneNumber,
      },
    });
    return { vonageRequestId: res.vonageRequestId, status: res.status, phoneNumber };
  }

  /**
   * Step 2+3 (no token): same as requestCode, but sends `tokens: []`.
   * Live-verified 2026-12-16: accepted with iOS headers alone, SMS sent.
   * Prefer this; fall back to requestCode() with a real token only if
   * the server starts rejecting empty tokens.
   */
  async requestCodeNoToken(phoneNumber: string): Promise<OtpSession> {
    const res = await http<{ vonageRequestId: string; status: string }>(`${VONAGE_BASE}/request-code`, {
      method: "POST",
      headers: this.headers(),
      json: { deviceId: this.deviceId, tokens: [], phoneNumber },
    });
    return { vonageRequestId: res.vonageRequestId, status: res.status, phoneNumber };
  }

  /**
   * Step 2+3 (silent): same as requestCode, but for the common case
   * where Arkose issued a SUPPRESSED token (sup=1) with no puzzle.
   * The caller obtains that token from the native Arkose SDK or a
   * WKWebView running Arkose with the iOS User-Agent — the token is
   * still sent to BeReal, the user just never sees a puzzle.
   * If Arkose does show a puzzle, solve it in that same WebView and
   * pass the resulting token to requestCode() instead.
   */
  async requestCodeSilent(phoneNumber: string, suppressedToken: string): Promise<OtpSession> {
    return this.requestCode(phoneNumber, suppressedToken, "AR");
  }

  /** Step 4: verify the 6-digit SMS code. Returns a Firebase custom token + uid. */
  async checkCode(otp: OtpSession, code: string): Promise<{ token: string; uid: string; status: string }> {
    return http<{ status: string; token: string; uid: string }>(`${VONAGE_BASE}/check-code`, {
      method: "POST",
      headers: this.headers(),
      json: { code, vonageRequestId: otp.vonageRequestId },
    });
  }

  /**
   * Step 4b (FIX 2026-12-16, found by live test): checkCode returns a
   * Firebase CUSTOM token, not an ID token. A custom token cannot be
   * used directly — Firebase docs say it must first be exchanged at
   * accounts:signInWithCustomToken for an ID token. Sending the custom
   * token straight to BeReal /token failed live with HTTP 400.
   * Returns { idToken, refreshToken (Firebase's, not BeReal's) }.
   */
  async exchangeFirebaseCustomToken(
    customToken: string,
  ): Promise<{ idToken: string; refreshToken: string; localId: string }> {
    const res = await http<{ idToken: string; refreshToken: string; localId: string }>(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${this.firebaseKey}`,
      {
        method: "POST",
        // Firebase iOS API keys are restricted by bundle ID; the iOS SDK
        // sends X-Ios-Bundle-Identifier and the server 403s without it
        // (live-verified: 403 with both prod and sandbox keys, 2026-12-16).
        headers: {
          "Content-Type": "application/json",
          "X-Ios-Bundle-Identifier": IOS_BUNDLE_ID,
          "X-Firebase-Client": "apple-platform/ios apple-sdk/23C53 appstore/true deploy/swiftpm device/iPhone17,5",
        },
        json: { token: customToken, returnSecureToken: true },
      },
    );
    return res;
  }

  /** Step 5: exchange the Firebase ID token for BeReal access/refresh tokens.
   *  `firebaseToken` must be the Firebase ID token from
   *  exchangeFirebaseCustomToken, NOT the raw custom token from checkCode
   *  (that failed live with 400). */
  async exchangeToken(firebaseToken: string, uid: string): Promise<BeRealSession> {
    const res = await http<TokenResponse>(`${AUTH_BASE}/token`, {
      method: "POST",
      headers: this.headers(),
      json: {
        client_id: BEREAL_CLIENT_ID,
        client_secret: this.clientSecret,
        grant_type: "firebase",
        token: firebaseToken,
      },
    });
    const payload = parseAccessToken(res.access_token);
    this.session = {
      accessToken: res.access_token,
      refreshToken: res.refresh_token,
      uid: payload.user_id ?? uid,
      accessTokenExpiresAt: payload.exp * 1000,
      deviceId: this.deviceId,
      savedAt: Date.now(),
    };
    await this.saveSession();
    return this.session;
  }

  /** Convenience: full login once you have phone + SMS code.
   *  Chain: requestCode (empty tokens, live-verified) -> checkCode
   *  (Firebase custom token) -> exchangeFirebaseCustomToken (Firebase
   *  ID token) -> exchangeToken (BeReal access/refresh tokens).
   *  Pass a captcha token only if the server starts rejecting empty
   *  tokens. The raw custom token is NOT a valid /token input (400,
   *  live-verified); the ID-token path is the verified one, with the
   *  raw-token attempt kept only as a last-resort fallback. */
  async loginWithOtp(
    phoneNumber: string,
    code: string,
    captchaToken?: string,
    identifier: "AR" | "RE" = "AR",
  ): Promise<BeRealSession> {
    // Fail fast before any SMS is sent: every step needs the HMAC
    // key (request signature) and the later steps need client_secret
    // + the Firebase key.
    assertLoginSecrets(this.secrets, this.cfg.environment ?? "production");
    const otp = captchaToken
      ? await this.requestCode(phoneNumber, captchaToken, identifier)
      : await this.requestCodeNoToken(phoneNumber);
    const checked = await this.checkCode(otp, code);
    const fb = await this.exchangeFirebaseCustomToken(checked.token);
    try {
      return await this.exchangeToken(fb.idToken, checked.uid);
    } catch {
      return this.exchangeToken(checked.token, checked.uid);
    }
  }

  /** Step 6: refresh the access token with the stored refresh token. */
  async refresh(): Promise<BeRealSession> {
    if (!this.session) throw new BeRealAuthError("No session to refresh — log in first.");
    const res = await http<TokenResponse>(`${AUTH_BASE}/token`, {
      method: "POST",
      headers: this.headers(),
      json: {
        client_id: BEREAL_CLIENT_ID,
        client_secret: this.clientSecret,
        grant_type: "refresh_token",
        refresh_token: this.session.refreshToken,
      },
    });
    const payload = parseAccessToken(res.access_token);
    this.session = {
      ...this.session,
      accessToken: res.access_token,
      refreshToken: res.refresh_token ?? this.session.refreshToken,
      uid: payload.user_id ?? this.session.uid,
      accessTokenExpiresAt: payload.exp * 1000,
      savedAt: Date.now(),
    };
    await this.saveSession();
    return this.session;
  }

  /** Return a non-expired access token, refreshing first when needed. */
  async getValidAccessToken(): Promise<string> {
    const session = this.session;
    if (!session) throw new BeRealAuthError("Not logged in.");
    if (session.accessTokenExpiresAt - Date.now() < 60_000) {
      await this.refresh();
      const refreshed = this.session;
      if (!refreshed) throw new BeRealAuthError("Not logged in.");
      return refreshed.accessToken;
    }
    return session.accessToken;
  }

  /** Log out: drop the local session (server-side revoke is a TODO). */
  async logout(): Promise<void> {
    this.session = null;
    const { unlink } = await import("node:fs/promises");
    await unlink(this.cfg.sessionPath ?? ".session.json").catch(() => undefined);
  }
}
