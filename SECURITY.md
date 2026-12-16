# Security policy for @nezumi0627/open-bereal

## What this library contains — and what it does NOT contain

This library talks to BeReal's private, undocumented APIs. It does
**not** ship any secret values (docs-only model, since 2026-12-17):
the 34 `Secrets` cases of the official iOS client (4.146.0, Config
framework) are present only as **field names** in the `BeRealSecrets`
type (`src/auth/secrets.ts`) plus the extraction method
(`脱難読化の記録（ローカルのみ）` for the de-obfuscation,
`docs/EXTRACT-SECRETS.md` for the end-to-end procedure). Values come
from the user's own IPA, into their own `secrets.local.json`
(gitignored), environment variables, or the `{ secrets }`
constructor option — see `docs/EXTRACT-SECRETS.md`.

Why: BeReal sends cease-and-desist letters to unofficial clients
that distribute its property. BeUnblurred was archived after one,
and its author deliberately never shipped the signing key in the
repository. This library follows the same line (see README.md).

Those values are the **app's own** constants: they identify the
official client to BeReal's servers, they are the same for every
user of the official app, and the login/signing ones are required to
sign requests the way the official app does. They are **not** user
credentials and they do not, on their own, grant access to any
account.

Do not print secret values in logs, paste them into issues, or
present them as your own credentials. Verify by counts, lengths,
and formats — never by printing a value.

### Inventory (names only — values are supplied by you)

All 34 cases are in the `BeRealSecrets` type; the 15 login/Firebase/
reCAPTCHA/HMAC names were already in the library as constants, the
remaining 19 were added 2026-12-16 as names, and the values were
removed 2026-12-17. The type is exported via the public entry and
via `@nezumi0627/open-bereal/internal`; no value is exported
anywhere.

| Group | Fields | Where |
|---|---|---|
| BeReal auth | `clientSecret`, `clientSecretSandbox` | `BeRealSecrets` |
| Request signing | `hmacKeyHex`, `signatureHeaderName`, `signatureVersion` | `BeRealSecrets` (+ public defaults `BEREAL_SIGNATURE_HEADER_NAME` / `BEREAL_SIGNATURE_VERSION`, which are protocol constants, not secrets) |
| Firebase prod | `firebaseKey`, `firebaseProjectId`, `firebaseProjectNumber`, `firebaseGoogleAppId`, `firebaseClientId` | `BeRealSecrets` |
| Firebase sandbox | `firebaseKeySandbox`, `firebaseProjectIdSandbox`, `firebaseProjectNumberSandbox`, `firebaseGoogleAppIdSandbox`, `firebaseClientIdSandbox` | `BeRealSecrets` |
| reCAPTCHA | `recaptchaSiteKey`, `recaptchaSiteKeyDev` | `BeRealSecrets` |
| Analytics | `adjustProdKey`, `amplitudeAnalyticsProdKey`, `amplitudeAnalyticsTestKey`, `amplitudeExperimentProdKey`, `amplitudeExperimentTestKey` | `BeRealSecrets` |
| Observability | `datadogRumApplicationId`, `datadogClientToken` | `BeRealSecrets` |
| Advertising | `applovinSdkKey`, `appharborSdkKey` | `BeRealSecrets` |
| Support | `zendeskAppId`, `zendeskClientId` | `BeRealSecrets` |
| Feedback / media | `shakeDevKey`, `shakeProdKey`, `klipyKey` | `BeRealSecrets` |
| Antibot / service | `preludeKey`, `killswitchUrl` | `BeRealSecrets` |
| De-obfuscation | `secretsObfuscatorSalt` (the 44-byte XOR salt, runtime-computed in the app — not a credential) | `BeRealSecrets` |

Notes:

- Only the signing fields have a call site in the client
  (`hmacKeyHex` feeds the signature, `signatureHeaderName` /
  `signatureVersion` shape it). The SDK keys
  (Adjust/Amplitude/Datadog/AppLovin/AppHarbor/Zendesk/Shake/Klipy)
  are documented names for reference; the library does not call
  those third-party services.
- Confidence follows `DEOBFUSCATION.md`: a few assignments are
  medium/low (prod/test order inside same-format pairs; AppLovin /
  AppHarbor / Klipy / Shake / Zendesk are format-only). That does not
  affect login — the login-relevant values are all high-confidence,
  byte-identical to May 2025 where applicable.
- `ARKOSE_PUBLIC_KEY` is **not** one of the 34: it is a May-2025
  last-known value kept in `src/auth/headers.ts`; the 4.146.0 Config
  enum has no Arkose case (antibot is Prelude + reCAPTCHA now). It is
  a *public* key, not a secret.
- No per-user secret is embedded anywhere: no phone numbers, no user
  tokens, no session data. Those come only from your own login.

## Your session is yours

Logging in produces a session (`.session.json` by default) containing
a BeReal access token, a refresh token, and your user id. That file
is **your credential**:

- Never commit `.session.json` (it is gitignored), never paste its
  contents into issues, chats, or logs, and never share it. The same
  applies to `secrets.local.json` (also gitignored) — it holds the
  app-shared secret values you extracted yourself.
- `BeRealAuth.saveSession()` writes it to disk; if you store sessions
  yourself (e.g. a database), encrypt them at rest.
- `auth.logout()` drops the in-memory session and deletes the file.
  There is no server-side revoke in the library yet.
- The library never sends your session anywhere except BeReal's own
  hosts (`mobile-l7.bereal.com`, `auth-l7.bereal.com`,
  `ogma-l7.bereal.com`, `identitytoolkit.googleapis.com`).

## Reporting a vulnerability

If you find a vulnerability in this library (e.g. tokens leaking
into logs or error messages, or a request going to an unexpected
host), please report it privately to the maintainer instead of
opening a public issue, and include steps to reproduce without any
real tokens or phone numbers.
