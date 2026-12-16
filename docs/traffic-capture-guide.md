# Capture guide — official BeReal app's auth traffic (PC + iPhone)

Goal: recover the current `client_secret` and Firebase API key from the
**official** BeReal app, because both are obfuscated in the app
(`SecretsObfuscator`) and string extraction failed. Read `CAPTURE.md`
first: the VM cannot run the official app at all, so this work happens
on the user's Windows 11 PC + iPhone 16e (iOS 27.0.1, stock, no
jailbreak — and none is needed for route A).

What we are after, exactly:
- `POST https://auth-l7.bereal.com/token` request body → contains
  `client_secret` (and `grant_type: "firebase"` + the Firebase custom
  token). Appears only **after** the SMS code is verified.
- `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=AIza...`
  → the `key=` query parameter **is** the Firebase API key. Also only
  after the SMS code is verified.
- Possible free win: Firebase Installations / Remote Config calls made
  **at app launch** may already carry `?key=AIza...` — check mitmproxy
  before doing any login at all.

**STOP POINT — read this before starting:** reaching `/token` requires
completing the SMS login once (one SMS to the user's number). Do not
send that SMS without the user's explicit go-ahead in the moment. The
guide is written so everything up to the OTP screen can be done without
it, and the Firebase-key-at-launch check needs no login at all.

---

## Route A (primary): iPhone + Frida Gadget sideload + mitmproxy on the PC

No jailbreak. The decrypted IPA we already have is the key input —
without it this route does not work (an App Store IPA is FairPlay
encrypted and cannot be modified).

### A0. What you need

- Windows 11 PC (the user's), iPhone 16e on iOS 27.0.1, USB cable.
- The decrypted IPA: `BeReal_4.146.0_decrypted.ipa` (127.55 MB).
  It lives at `~/workspace/open-bereal/IPA 調査記録（ローカルのみ）` on the VM;
  re-download it to the PC from the user's own share link
  (`https://d.kuku.lu/dy4g7asge`), or copy it over.
- An Apple ID for sideload signing. A **free** Apple ID works, with
  limits: the certificate expires after **7 days** (re-sign weekly),
  max 3 sideloaded apps, and some entitlements are unavailable (push
  notifications, App Groups, associated domains). Login by SMS does
  not need push, so this should be OK — but if the patched app refuses
  to launch or to log in, missing entitlements are the first suspect,
  and a paid Apple Developer account (US$99/year) is the fix.
- PC and iPhone on the **same Wi-Fi**.

### A1. Install the PC tools

PowerShell (run as Administrator where noted):

```powershell
# Python 3.12 — download from python.org, tick "Add python.exe to PATH"
python --version          # expect 3.12.x
pip install frida-tools==17.32.0 mitmproxy==12.3.2 pymobiledevice3
frida --version           # expect 17.32.0 — MUST match the gadget version below
mitmdump --version        # expect 12.3.2
```

Then install, in this order:
1. **iTunes from Apple's site** (not the Microsoft Store version) — or
   the Apple Devices app. This installs the USB drivers Frida and
   Sideloadly need. Restart the PC after installing.
2. **Sideloadly** — https://sideloadly.io — the tool that injects the
   Frida dylib and re-signs + installs the IPA with your Apple ID.

### A2. Get the Frida Gadget

From https://github.com/frida/frida/releases — download the asset
matching the tools version exactly:

```
frida-gadget-17.32.0-ios-universal.dylib.xz
```

Extract it (7-Zip handles `.xz`) and rename the result to
`FridaGadget.dylib`. If a newer Frida is current when you do this,
use that version everywhere instead (tools + gadget must match).
Note: if the gadget crashes on launch on iOS 27, try the newest
Frida release first — iOS 27 support is the least-tested part here.

### A3. Patch + sideload the app

1. Connect the iPhone by USB. On the phone tap **Trust** for the
   computer. In Sideloadly the device should appear in the device
   dropdown.
2. In Sideloadly, drag in `BeReal_4.146.0_decrypted.ipa`.
3. **Advanced Options → enable "Inject Dylib(s)"** (wording varies by
   version) and select `FridaGadget.dylib`.
4. Enter the Apple ID + password for signing, click **Start**.
   Sideloadly re-signs the bundle with that Apple ID and installs it.
5. On the iPhone: **Settings → General → VPN & Device Management →
   tap the developer certificate → Trust**. The app icon is now
   launchable. (Do not launch it yet — set up the proxy first.)

If Sideloadly's dylib injection is unavailable in your version, the
fallback is `objection patchipa` (needs macOS for codesigning — not
available on this PC) or the `mimic` tool
(`github.com/littledivy/mimic`, `mimic unpin <ipa>`, which drives
`objection patchipa` + the httptoolkit unpinning scripts and then
hands the patched IPA to Sideloadly). Try Sideloadly first.

### A4. Start mitmproxy on the PC

```powershell
# Allow it through Windows Firewall when prompted (Private network).
mitmdump --listen-port 8080 -w C:\Users\<you>\bereal-capture.mitm --set block_global=false
```

Note the PC's LAN IP (`ipconfig` → IPv4, e.g. `192.168.1.10`).
This exact setup was verified on the VM: mitmproxy 12.3.2 intercepts
`https://auth-l7.bereal.com/api/vonage/data-exchange` (HTTP 200,
flow recorded — see `CAPTURE.md` §3.2). Verification on the PC must
use `curl`, not Bun: this Bun version's `fetch` ignores
`HTTPS_PROXY` and would silently go direct (proven in `CAPTURE.md`
§3.3).

### A5. Point the iPhone at the proxy + trust the CA

1. iPhone: **Settings → Wi-Fi → (i) next to your network → Configure
   Proxy → Manual → Server = the PC's LAN IP, Port = 8080.**
2. In Safari on the iPhone open **http://mitm.it** → tap **Apple** →
   **Allow** the profile download.
3. **Settings → General → VPN & Device Management → mitmproxy → Install.**
4. **Settings → General → About → Certificate Trust Settings → enable
   full trust for mitmproxy.** (Menu names may differ slightly on
   iOS 27; search Settings for "Trust".)
5. Sanity check: open https://example.com in Safari — it should load,
   and a flow should appear in the mitmdump window. If Safari warns
   about the certificate, the CA is not trusted yet — do not continue.

### A6. Attach Frida and disable pinning

The gadget listens on TCP port 27042 on the phone. Forward it over USB:

```powershell
pymobiledevice3 usbmux forward 27042 27042
# in a second PowerShell window:
frida -H 127.0.0.1:27042 -n Gadget
```

Then, with the app **not yet running**, start it through Frida with
the unpinning script. Try in this order (first success wins):

```powershell
# 1. Objection's built-in hooks (covers NSURLSession, AFNetworking,
#    Alamofire, TrustKit):
objection --gadget Gadget explore
# inside the objection REPL:
ios sslpinning disable
# then launch BeReal from the phone's home screen

# 2. If objection's hooks miss (BeReal's pinning is a custom
#    NSURLSessionDelegate — likely, see CAPTURE.md §4):
frida -H 127.0.0.1:27042 --codeshare akabe1/frida-multiple-unpinning -n Gadget

# 3. If that still fails, the httptoolkit universal script:
#    github.com/httptoolkit/frida-interception-and-unpinning
#    (download its iOS script and run it with frida -l <script> -n Gadget)
```

How you know pinning is bypassed: launch BeReal and flows for
`mobile-l7.bereal.com` / `auth-l7.bereal.com` appear in mitmdump.
If the app shows network errors and nothing appears, pinning is still
active — try the next script.

### A7. Capture

1. **Launch the app, log in NOTHING yet.** Watch mitmproxy for any
   request whose URL contains `key=AIza` (Firebase Installations /
   Remote Config). If one appears, the Firebase API key is captured
   already — copy the full `key=` value.
2. If not there: tap through the login flow (phone number entry →
   SMS code screen) and **STOP at the code-entry screen**. Get the
   user's explicit go-ahead, then enter the one SMS code.
3. After the code is accepted, watch mitmproxy for:
   - `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=...`
     → copy the `key=` value (Firebase API key).
   - `POST https://auth-l7.bereal.com/token` → open the flow, copy the
     request body: `client_id`, `client_secret`, `grant_type`.
4. Stop mitmdump (Ctrl+C). The capture file
   `C:\Users\<you>\bereal-capture.mitm` holds everything.

### A8. Clean up (do this the same day)

1. On the iPhone: delete the patched BeReal, reinstall the official
   BeReal from the App Store, log in normally.
2. Wi-Fi proxy back to **Off**. Delete the mitmproxy profile
   (Settings → General → VPN & Device Management) and its trust
   (Certificate Trust Settings).
3. On the PC: keep `bereal-capture.mitm` only until the two secrets
   are copied into OpenBeReal's `headers.ts`; then delete the capture
   file — it contains a live login session.
4. The patched IPA + `FridaGadget.dylib` are research artefacts, not
   for distribution.

### Known risks for route A (honest list)

- **iOS 27 + Frida gadget:** Frida 17.32 is current as of 2026-12-16
  and iOS 27 support is the least-tested link. If the gadget crashes
  on launch, update Frida/gadget to the newest release and retry.
- **Free-certificate entitlements:** push / associated-domains
  entitlements are unavailable on free provisioning. Login by SMS
  should not need them, but a refusal to launch or log in points here.
- **DeviceCheck / App Attest:** the binary links `DeviceCheck.framework`.
  If the server demands device attestation, TLS bypass alone is not
  enough — but no attestation gate has been observed on `/token` so
  far (our own client got a plain HTTP 400, not an attestation error).
- **Prelude antibot:** the SMS step uses Prelude tokens generated
  on-device. The patched app generates them the same way, so this
  should be unaffected by the proxy.
- **7-day expiry:** the sideloaded app stops launching after 7 days
  unless re-signed. Capture in one session; do not leave the patched
  app installed.

---

## Route B (fallback): Android Studio emulator on the PC

Use only if route A fails. The APK is arm64-only, which makes this
slow on an x86_64 PC — budget an evening, not an hour.

1. Install **Android Studio** + SDK. Create an AVD: Pixel 7,
   **arm64-v8a system image, Google APIs (NOT Google Play)** —
   Play images block `adb root`, which you need. API 34 is a good
   target (BeReal 3.103.1 targets SDK 37, min SDK 32).
   Expect a very slow boot: an arm64 guest on an x86_64 host runs
   under software emulation. Needs 8 GB+ free RAM and VT-x/Hyper-V
   enabled in BIOS.
2. `adb root`, then install the XAPK's splits:
   `adb install-multiple base.apk config.arm64_v8a.apk config.en.apk
   config.xxhdpi.apk` (from the extracted APK directory).
3. Frida server (version must match `frida-tools` on the PC):
   ```
   # frida-server-17.32.0-android-arm64.xz from github.com/frida/frida/releases
   adb push frida-server /data/local/tmp/frida-server
   adb shell chmod 755 /data/local/tmp/frida-server
   adb shell /data/local/tmp/frida-server &
   ```
4. mitmproxy CA as a **system** certificate (Android 7+ ignores
   user-installed CAs for apps targeting API 24+):
   ```
   adb root; adb remount
   # copy ~/.mitmproxy/mitmproxy-ca-cert.pem to /system/etc/security/cacerts/
   # under its <subject-hash>.0 filename, chmod 644, reboot
   ```
   (If `remount` fails, use the rootAVD script to patch the system
   image with Magisk, or `adb shell settings put global http_proxy
   <pc-ip>:8080` for the proxy itself — the CA still needs the system
   store.)
5. Unpinning: `frida -U --codeshare akabe1/frida-multiple-unpinning
   -f com.bereal.ft` (or `objection -g com.bereal.ft explore` →
   `android sslpinning disable`).
6. Same capture targets and **same OTP stop point** as route A §A7.

---

## Route C (plan B if pinning will not break): read the secrets from memory

If no unpinning script works, the traffic route is dead — but the
secrets still exist in the app's memory at runtime. With the route A
gadget attached, a Frida script can hook `SecretsObfuscatorImpl` and
dump the de-obfuscated `[String: [UInt8]]` dictionary (this is the
same target as the separate de-obfuscation work; it needs that work's
findings — function names/addresses — to write the hook). No network
capture is needed at all for this route, and it needs no SMS either:
the secrets are de-obfuscated when the app reads its config, i.e.
around launch. Attempt this only if routes A and B both fail on
pinning.
