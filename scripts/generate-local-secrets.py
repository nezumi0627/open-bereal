#!/usr/bin/env python3
"""Generate `secrets.local.json` from the recovered plaintexts.

Usage:
    python3 scripts/generate-local-secrets.py <path-to-plaintexts.json>

The input is the 33 entries E00..E32 of the official iOS client 4.146.0
Config `Secrets` enum, recovered by de-obfuscation (see
docs/EXTRACT-SECRETS.md for how to obtain and decrypt the IPA and run
the de-obfuscation). Each entry maps to its `BeRealSecrets` field.
The 34th field, `secretsObfuscatorSalt`, is runtime-computed in the
app, not stored: it is the concatenation of three ObjC class names.

The output file is the maintainer's own working copy: it is
gitignored (`*.local.json`) and must NEVER be committed, packed into
the distribution zip, or pasted anywhere.

This script NEVER prints a secret value — it reports counts only.
"""

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "secrets.local.json")

# Index in plaintexts.json (E00..E32) -> BeRealSecrets field.
# Order follows the de-obfuscation address list and tag mapping.
FIELDS = [
    "adjustProdKey",            # E00 adjustProdKey
    "amplitudeAnalyticsProdKey",  # E01
    "amplitudeAnalyticsTestKey",  # E02
    "amplitudeExperimentProdKey",  # E03
    "amplitudeExperimentTestKey",  # E04
    "datadogRumApplicationId",  # E05 dataDogRumApplicationID
    "applovinSdkKey",           # E06 appLovinSDKKey
    "clientSecret",             # E07 authTokenProductionSecret
    "clientSecretSandbox",      # E08 authTokenSandboxSecret
    "killswitchUrl",            # E09 beRealKillSwitchURL
    "signatureHeaderName",      # E10 berealSignatureHeaderKey
    "hmacKeyHex",               # E11 berealSignatureHeaderSeed (ASCII -> hex below)
    "signatureVersion",         # E12 berealSignatureHeaderVersion
    "datadogClientToken",       # E13 dataDogClientToken
    "zendeskAppId",             # E14 zenDeskAppID
    "firebaseKey",              # E15 firebase_apiKey_prod
    "firebaseKeySandbox",       # E16 firebase_apiKey_sandbox
    "firebaseClientId",         # E17 firebase_clientID_prod
    "firebaseClientIdSandbox",  # E18 firebase_clientID_sandbox
    "firebaseProjectNumber",    # E19 firebase_gcmSenderID_prod
    "firebaseProjectNumberSandbox",  # E20 firebase_gcmSenderID_sandbox
    "firebaseGoogleAppId",      # E21 firebase_googleAppID_prod
    "firebaseGoogleAppIdSandbox",  # E22 firebase_googleAppID_sandbox
    "firebaseProjectId",        # E23 firebase_projectID_prod
    "firebaseProjectIdSandbox",  # E24 firebase_projectID_sandbox
    "appharborSdkKey",          # E25 appHarborSDKKey
    "recaptchaSiteKeyDev",      # E26 recaptchaDevelopmentKey
    "recaptchaSiteKey",         # E27 recaptchaProductionKey
    "shakeDevKey",              # E28 shakeDevelopmentKey
    "shakeProdKey",             # E29 shakeProductionKey
    "klipyKey",                 # E30 klipyKey
    "zendeskClientId",          # E31 zenDeskClientID
    "preludeKey",               # E32 preludeKey
]

SALT = "NSObject" + "NSString" + "NSURLAuthenticationChallenge"


def main() -> None:
    if len(sys.argv) < 2:
        print("usage: python3 scripts/generate-local-secrets.py <path-to-plaintexts.json>")
        sys.exit(2)
    with open(sys.argv[1], encoding="utf-8") as f:
        plain = json.load(f)
    assert isinstance(plain, list) and len(plain) == 33, (
        f"expected 33 plaintext entries, got {len(plain)}"
    )
    secrets = {}
    for field, value in zip(FIELDS, plain):
        if field == "hmacKeyHex":
            # The seed plaintext is an ASCII string; the library uses
            # its hex encoding as the HMAC key.
            secrets[field] = value.encode("utf-8").hex()
        else:
            secrets[field] = value
    secrets["secretsObfuscatorSalt"] = SALT
    assert len(secrets) == 34, f"expected 34 fields, got {len(secrets)}"
    assert all(isinstance(v, str) and v for v in secrets.values()), "empty field found"
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(secrets, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"wrote secrets.local.json with {len(secrets)} fields (values not shown)")


if __name__ == "__main__":
    main()
