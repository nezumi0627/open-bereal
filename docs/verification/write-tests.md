# Batch write tests — 2026-12-16 12:12–12:20 JST

Explicit user order. Target: the solid-black test post
`F_KH2fwO1Cu023EPnUp4l` (published 12:12 JST, deleted at the end of this
batch). Scripts: `test-writes.ts` (run 1 — crashed at the music
clear-verify log line, `JSON.stringify(undefined).slice()`),
`test-writes-resume.ts` (run 2 — completed the rest). Full step log:
results.json (`results.json`、ローカルのみ) (+ results-resume.json (`results-resume.json`、ローカルのみ)).
Profile backup: `local/profile-backup/` (`backup.json` + original
profile picture, 34,700 bytes webp).

## What worked

| Area | Result |
|---|---|
| Comment create / verify / delete | ✅ CreatePostComment → `pOv_olDa…`, verified via GetPostComments, DeletePostComment, verified 0 remaining |
| Caption set / clear | ✅ UpdatePost caption → `テストキャプション`, verified; cleared via `clear: {caption: true}`, verified empty |
| Visibility PUBLIC → FRIENDS | ✅ UpdatePost visibility 1 → verified PUBLIC; back to 2 → verified FRIENDS |
| Audience EVERYONE → restore | ✅ UpdatePost audience 2 → verified; restored to original (unspecified), verified |
| Music set / clear | ✅ UpdatePost music `{isrc USRC17607839, track "Shake It Off", artist Taylor Swift, provider SPOTIFY}` accepted and verified; cleared, verified null. (No catalog validation observed — a fabricated/real ISRC both pass.) |
| Friend request to nozomi_2011 | ✅ `POST relationships/friend-requests` → `status: "accepted"`, mutualFriends 1. They were already a friend (found in friends list); sent-requests list empty, as expected |
| Message "？" to nozomi_2011 | ✅ CreateConversation → `8moxn7H4AjcCK_49QyPNL` (id nested under `conversation.conversation_id.id`); sendMessage → `created_seq_num 3`; verified via GetMessages FORWARDS (3 envelopes, seq 3 newest, from own uid). Required fixing `ogma.ts` sendMessage: `envelope.body.type` must be numeric `1` (BODY_TYPE_TEXT) — protobufjs `verify()` rejects the string name |
| Profile fullname change + restore | ✅ `PATCH person/profile` → `れんやテスト`, verified via getMe; restored to `れんや`, verified |
| Post delete | ✅ `DELETE content/posts/{id}` (REST) returned null; GetPosts no longer returns the post |
| Final state | ✅ username + fullname match backup; profile picture URL matches backup |

## What failed / unsupported

| Area | Result |
|---|---|
| Comment edit | ❌ **DEFINITIVE 2026-12-16** — no edit path exists anywhere: no Update RPC in `PostService` nor `interaction.v2 CommentService` (Create/Delete/List only), `UpdatePost` has no comment field, REST PUT/PATCH `content/comments/{id}` → 404. See `../resolve-open-items.md` §1. |
| Tag mention on post | ❌ `UpdatePost tag_mentions: [{targeted_user_id, type: 1}]` → gRPC status 3 INVALID_ARGUMENT. Possibly needs `replace_text`/`search_text`/`end_index` fields, or the `CreatePostTags` RPC instead. Unretested (post was deleted after). |
| Profile picture change | ✅ **RESOLVED 2026-12-16** — `PUT /person/me/profile-picture` takes **multipart/form-data, field `file`**, webp/jpeg, **max 1000px per side** (1000x1000 webp/jpeg → HTTP 200; 1001x1001 → 400 `bad-image-resolution`; tall 1000x1500 and wide 1500x1000 also fail, so the cap is per-side). Exact boundary found 2026-12-16 12:50 by binary search (512 pass / 1080 fail → 1000). Raw bytes → 400 `file-not-found`; PNG multipart → 400 `bad-mimetype`; JSON `{url}`/`{bucket,path}` → 400. Restore verify by **bytes, not URL** (server issues a new CDN path on re-upload). See `../resolve-open-items.md` §2. `test-all.ts` updated to the verified path. |
| Delete via ogma | ❌ `event.frontend.v1.EventPostService/DeletePost` → `no such type: event.frontend.v1.DeletePostRequest` (proto not in the loaded root). REST DELETE is the working path. |
| Friend-request verify | ⚠️ Sent-requests list empty — expected, since nozomi_2011 was already a friend; the REST call itself returned `accepted`. |

## Follow-up: open items resolved 2026-12-16 12:26–12:34, boundary sweep 12:50

Full record: [../resolve-open-items.md](../resolve-open-items.md).
- Comment edit: definitively no API (see table above).
- Profile picture: resolved via multipart 512x512 (see table above);
  exact max resolution found 2026-12-16 12:50: **1000px per side**
  (1000x1000 passes, 1001x1001 fails; jpeg same; tall/wide with a
  1500 side fail).
- RealMoji: ogma `CreatePostRealmoji` returns 2xx `{}` but stores nothing
  on the own post (list stays 0); REST instant endpoint is dead (400).
  Positive path (friend's post) **attempted 2026-12-16 12:50–12:57, all
  paths failed** — see the "RealMoji positive path" section below.
  The "own-post only" hypothesis is dead.
- 401 group: dead routes, superseded by ogma (GCS XML error body proves
  the edge rejects them; legacy host `mobile.bereal.com` is ECONNRESET).
- `MediaUploadService/CreateUploadUrls` ✅ (types 1/2/5/7) and
  `RealTimeStreamService/Stream` ✅ (server sends a config message on
  connect) — both implemented and verified.
- Block path: REST `POST moderation/block-users {blockedUserId}` /
  `DELETE moderation/block-users/{id}` / `GET moderation/block-users`
  (list verified live, read-only). See RELATIONSHIP-TESTS.md.
- Formal flow re-run 2026-12-16 12:33 (`SKIP_FRIEND=1`): **73 OK, 1 SKIP,
  0 FAIL, unrestored: none.**

## RealMoji positive path — attempted 2026-12-16 12:50–12:57, NOT WORKING

Explicit user order. Target: friend post `VCrVid…` by `ayuto_0514`
(first friend post in GetHomeFeed, 5 posts that day). Scripts:
`test-realmoji-positive.ts` (ogma v2),
`test-realmoji-unified.ts` (ogma v1 unified),
`test-realmoji-rest.ts` (REST POST),
`test-realmoji-instant.ts` (REST PUT instant / photo).
Run logs: `run-2026-12-16-realmoji-positive/results.json`,
`run-2026-12-16-realmoji-unified/results.json`,
`run-2026-12-16-realmoji-rest/results.json`,
`run-2026-12-16-realmoji-instant/results.json`.
Each round published its own solid-black test post first (verified flow)
and deleted it at the end (all 4 verified gone). **Unrestored: none —
no RealMoji was ever stored, so there was nothing to remove.**

Baseline that proves the read path works: the friend post already had 1
RealMoji from another user (👍, photo media, posted today), visible via
ogma v2 `GetPostRealmojis`. Own count was 0 before every attempt and
stayed 0 after every attempt.

| # | Path tried | Result |
|---|---|---|
| 1 | ogma v2 `CreatePostRealmoji {post_id, emoji: "❤️", media}` — media = black png 1080x1440 uploaded via `CreateUploadUrls` type 2 (PUT 200) | 2xx, response `{}` (no `realmoji_id`); list stays 1, own 0 |
| 2 | ogma v2 `CreatePostRealmoji {post_id, emoji: "👍"}` emoji-only | 2xx `{}`; list stays 1, own 0 |
| 3 | ogma v1 `UnifiedPostService/CreateUnifiedPostRealmoji {post_id: {id}, realmoji: {media: {bucket: "bereal-us-central1-chat-media", path, width: 1080, height: 1440, type: 1}, emoji: {emoji: "👍", type: 1}}}` — bucket parsed from the signed upload URL (`storage.googleapis.com/<bucket>/<path>`; `GoogleUploadUrl` has NO `bucket` field) | 2xx `{}`; unified list stays 0, own 0. Note: the unified list returned **0 even at baseline**, while the v2 list showed the existing 1 — the v1 service does not see the same data |
| 4 | ogma v1 unified emoji-only `{emoji: {emoji: "👍", type: 1}}` | 2xx `{}`; list stays 0, own 0 |
| 5 | REST `POST content/realmojis {postId, postUserId, emoji: "👍"}` | ❌ HTTP 404 Not Found |
| 6 | REST `POST content/realmojis {postId, postUserId, emoji, media: {url, width, height}}` | ❌ HTTP 404 |
| 7 | REST `PUT content/realmojis/instant {postId, postUserId, emoji: "👍"}` on the FRIEND's post (user HAS a saved 👍 instant realmoji, verified via getMe: saved emojis 😲 👍 😍 😃) | ❌ HTTP 400 Bad Request — the earlier 400 was on the own post, so it is NOT an own-post-only rejection |
| 8 | REST `PUT content/realmojis?postId=&postUserId= {emoji: "👍", media: {url, width, height}}` | ❌ HTTP 400 |

Conclusion: **no known RealMoji write path works from this client.**
The "own post is silently ignored" hypothesis from the earlier round is
dead — the friend post is ignored exactly the same way. Evidence about
the real app path: the 4.146.0 binary contains NO `CreatePostRealmoji`
symbol but DOES contain the REST paths `/content/realmojis` +
`/content/realmojis/instant` and DTOs `AddRealMojiDto` /
`AddInstantRealMojiDto` / `PostRealmojiDto` — yet those REST routes
404/400 from here, so the app must send a different body shape (or
different headers/auth) that we have not reproduced. The `ogma.ts`
client now also has the unified v1 wrappers
(`createUnifiedPostRealmoji` / `getUnifiedPostRealmojis` /
`deleteUnifiedPostRealmoji`); they are callable but store nothing.
Next step if ever retried: capture the real app's RealMoji request
(Reqable HAR on PC+iPhone, see `../traffic-capture-guide.md`)
instead of guessing shapes.

## RealMoji webp round — attempted 2026-12-16 18:44 JST, NOT WORKING

Explicit user order ("Webpでためしてみて"). Same positive-path flow as
above, but the RealMoji media is a solid-black **WEBP** (1080x1440,
`test-assets/black.webp`) instead of PNG. Script:
`test-realmoji-webp.ts`; run log:
`run-2026-12-16-realmoji-webp/results.json` (8 OK, 7 INFO, 2 FAIL, 1 SKIP).
Target: friend post `K_5QNXNQfmEJbyaeXXYhE` by `chris0917` (first friend
post in GetHomeFeed; baseline 0 realmojis, own 0). Its own black test
post (`lGScNpiSJRxDmqs98bjHF`) was created and deleted, verified gone.
**Unrestored: none.**

| # | Path tried | Result |
|---|---|---|
| 1 | `CreateUploadUrls` type 2 (CHAT_INSTANT_REALMOJI) + `image/webp` | ✅ **Accepted** — returned `instant_realmoji[]` with header `Content-Type: image/webp`; PUT of the webp bytes with the returned headers → HTTP 200. So type 2 is NOT png-only. (Note: this response carried NO `bucket` field — `GoogleUploadUrl` has no bucket; the media's bucket was left undefined, path derived from the CDN URL.) |
| 2 | ogma v2 `CreatePostRealmoji {post_id, emoji: "❤️", media}` — media = the uploaded webp (1080x1440, type 1) | 2xx, response `{}`; list stays 0, own 0 |
| 3 | ogma v1 `UnifiedPostService/CreateUnifiedPostRealmoji` with the same webp media (`Media {bucket, path, width: 1080, height: 1440, type: 1}` + `Emoji {emoji: "👍", type: 1}`) | 2xx `{}`; v2 list stays 0, unified list stays 0, own 0 |

Conclusion: **the media format is NOT the cause.** Webp uploads fine
through the exact same type-2 path PNG used, and the RealMoji is still
silently ignored on a friend's post (v2 and v1 alike) — the same 2xx-`{}`
pattern as PNG. The missing `bucket` in this round's upload response
does not explain it either: the PNG round's media carried a bucket and
failed identically. No known RealMoji write path works from this client,
in either image format.

## RealMoji size round — attempted 2026-12-16 21:43 JST, NOT WORKING

Explicit user order ("画像サイズでは？それも"). Format was ruled out by the
webp round, so the next variable was media SIZE. Same positive-path flow:
own black test post created first (`uQ__JloeCIJjrZ_-pmX9I`, deleted and
verified gone), target = first friend post in GetHomeFeed,
`q_kAJOunMsJYQldulTXza` by `fxxkbxxzk` (baseline 0 realmojis, own 0).
Script: `test-realmoji-size.ts`; run log:
`run-2026-12-16-realmoji-size/results.json` (21 OK, 10 INFO, 4 FAIL,
1 SKIP). **Unrestored: none.**

| Size tried | Upload (type 2 + matching mime) | ogma v2 `CreatePostRealmoji` | Result |
|---|---|---|---|
| 512x512 webp (`black-square-512.webp`, 528 B) | ✅ `instant_realmoji[]`, `Content-Type: image/webp`, PUT 200 | 2xx `{}` | list stays 0, own 0 |
| 1000x1000 webp (`black-square-1000.webp`, 1868 B) | ✅ PUT 200 | 2xx `{}` | list stays 0, own 0 |
| 1080x1080 png (`black-square-1080.png`, 3471 B) | ✅ PUT 200 — note: the returned header was `Content-Type: image/webp` even though `image/png` was requested (type 2 returns a webp header regardless); the PNG bytes still PUT 200 | 2xx `{}` | list stays 0, own 0 |
| 720x1280 webp (`black-portrait-720x1280.webp`, 1700 B) | ✅ PUT 200 | 2xx `{}` | list stays 0, own 0 |

Conclusion: **the media size is NOT the cause either.** All four sizes
upload fine and all four are silently ignored with the identical
2xx-`{}` pattern. Combined with the format round: neither PNG/webp nor
512/720/1000/1080 (square or portrait) makes a difference. No known
RealMoji write path works from this client, in any tested format or size.
Next step remains a Reqable HAR capture of the real app's RealMoji
request (`../traffic-capture-guide.md`), not more shape guessing.

## Other RealMoji causes — static investigation 2026-12-17 01:22 JST (no live calls)

Format and size are both ruled out, so the remaining explanations were
hunted through static evidence only (protos, binary strings, HARs, the
exact payloads the rounds above sent). Full ranked table (H1–H10) with
evidence for/against and the one live test per hypothesis:
[resolve-open-items/RESOLVE-OPEN-ITEMS.md §3](../resolve-open-items.md).
Short version — the three strongest:

- **H1 — wrong upload endpoint.** A real stored RealMoji's media is
  `https://cdn-us1.bereal.network/Photos/<userId>/realmoji/<id>.webp`
  (500×500 webp — baseline entry in
  `run-2026-12-16-realmoji-positive/results.json`). Our ogma type-2
  uploads land at `<uid>/<uuid>.webp` in the chat-media bucket
  (`bereal-us-central1-chat-media`). The binary has
  `/content/realmojis/upload-url` + `/person/realmojis/upload-url`
  (both 400 today only because the query params are unknown) and
  `UploadInstantRealmojiUseCase` — a dedicated upload step never
  replicated. The server likely drops media that didn't come from the
  realmoji upload flow.
- **H2 — media must be a SAVED instant RealMoji.** getMe returns
  `realmojis[]` = `{emoji, media{url,width,height}}`; HAR telemetry
  shows `realmojiCreatedNumber: 4`; binary has
  `SendInstantRealmojiReactionUseCase` / `HasUploadInstantRealmojiUseCase`.
  The app picks an already-saved instant realmoji and sends THAT; our
  rounds always uploaded fresh media and sent raw emoji chars.
- **H3 — v2 `CreatePostRealmoji` is a dead RPC.** No symbol in the
  4.146.0 binary; response `{}` carries no `realmoji_id`, while working
  sibling creates return IDs. **CONFIRMED 2026-12-17 by the IPA static
  analysis** (see the "RealMoji IPA static analysis" section below):
  0 occurrences of all ten ogma RealMoji write RPC names in the main
  binary; only the read `getPostRealmojis` is referenced from the app's
  Swift code. The app's write path is REST.

Also ruled out by this investigation: emoji/type mismatch (H9 — 👍 /
TYPE_UP=1 also failed), post/moment eligibility (H10 — all conditions
met), missing ogma headers (H7 — all other writes work with the same
headers), antibot/Prelude gate (H8 — all other writes work token-free).
Proto audit: v2 request has only `post_id`/`emoji`/`media` — all sent;
v1 `Media`/`Emoji` shapes all sent; the ONE structural difference vs
working `CreatePost` is the upload flow (REST multi-format-upload-url
vs ogma type 2). HAR check: neither HAR contains a real RealMoji API
request, only telemetry — a fresh capture of the user reacting in the
app is still the decider.

## RealMoji H1/H2 live tests — attempted 2026-12-17 01:50 JST, BOTH FAILED

User order. Scripts: `test-realmoji-h1h2.ts` (H1 probe + H2),
`test-realmoji-h1-put.ts` (PUT-shape probe), `test-realmoji-h1-send.ts`
(H1 send with fixed upload). Target in all rounds: friend post by
`fxxkbxxzk` (`q_kAJOunMsJYQldulTXza`, baseline 2 realmojis, own 0).
Each round published + deleted its own black test post; unrestored: none.
Run log: `run-2026-12-17-realmoji-h1h2/results.json`
(15 OK, 19 INFO, 11 FAIL, 1 SKIP). Test posts: `eZKtO-ffC8GtyxhrkjyeD`
(H1/H2 run), `30CY3AX1b2LlOr7JcpOnP` (H1 send run) — both deleted.

### H1 — dedicated upload-url: FOUND, but the send still doesn't store

Probe (`probe-realmoji-upload-url.ts`, 22 variants, read-only GETs):
only **singular `mimeType`** works. `?mimeType=image/webp` returns 200
on BOTH `content/realmojis/upload-url` and
`person/realmojis/upload-url`; every other variant 400 (`mimeTypes`,
`mime_types`, `type`, `fileType`, `format`, `mediaType`, POST → 404).
Response keys: `url, expireAt, path, bucket, headers`; the signed URL
is `https://storage.googleapis.com/us1-storage.bere.al/Photos/<uid>/realmoji/<id>.webp`
— exactly the real stored-RealMoji location. This is the correct
upload endpoint, confirmed.

PUT gotchas (found by the follow-up probe, each variant on a fresh URL):
- The returned `x-goog-content-length-range` is `1024,1048576` — minimum
  **1024 bytes**. The solid-black 500×500 webp was only 528 bytes, so the
  first PUT 400'd with GCS `EntityTooSmall` ("smaller than the minimum
  object size"). Fix: a visually-black 500×500 webp with imperceptible
  noise (1528 bytes) PUTs 200. Real selfies are KBs, so the app never
  hits this; only solid-black test images do.
- `cache-control` is a SIGNED header: omitting it 400s with
  `MalformedSecurityHeader` ("Header was included in signedheaders, but
  not in the request"). PUT must send ALL returned headers exactly.
- With those two fixed, PUT to the dedicated URL returns HTTP 200.

Send result: ogma v2 `CreatePostRealmoji` with the dedicated-upload
media (500×500, type 1, `Photos/<uid>/realmoji/...`, bucket
`us1-storage.bere.al`) → 2xx `{}`, list stays 2, own 0. v1 unified
with the same media → 2xx `{}`, both lists 0. **H1 does NOT fix it:**
the upload endpoint was real and correct, the media is in the right
place at the right size, and the create still silently drops it.
H1 is dead as a fix (the upload-url discovery itself stays useful —
see below).

### H2 — saved instant RealMoji reference: FAILED on all three variants

getMe returns 4 saved instant realmojis (😲 👍 😍 😃, all 500×500 webp
under `Photos/<uid>/realmoji/`). All tried on the same friend post:
- ogma v2 with the saved entry's EXACT media (`😲`, url/width/height as
  saved, bucket `us1-storage.bere.al`, path parsed from the saved URL)
  → 2xx `{}`, own 0.
- ogma v1 unified with the same saved media → 2xx `{}`, own 0 in both
  lists.
- ogma v2 emoji-only with the saved emoji char (😲) → 2xx `{}`, own 0.
**H2 is dead.** A saved reference changes nothing.

Conclusion: RealMoji write is now ruled out on upload endpoint (H1),
saved reference (H2), format (PNG/webp), size (512/720/1000/1080/
1080×1440 + exact 500×500), ogma v2/v1, and REST. H3 (v2 create is a
dead server-side RPC) is **CONFIRMED by the IPA static analysis below**
— the app's write path is REST, not ogma. What remains was the REST body/method shape; T1–T5 ran 2026-12-17 and all failed, and T6 (Reqable HAR capture, `../traffic-capture-guide.md`) is ON HOLD per user order 2026-12-17 07:40 — not more ogma shape guessing.

## RealMoji IPA static analysis — 2026-12-17, H3 CONFIRMED (no live calls)

User order ("しらべてipaから"). Static analysis of the 4.146.0 IPA only.
Full record: `IPA 静的解析の記録（ローカルのみ）` (tools in
`IPA 調査記録（ローカルのみ）tools/`).

- **H3 CONFIRMED.** The main binary has 0 occurrences of `CreatePostRealmoji`,
  `DeletePostRealmoji`, `CreateUnifiedPostRealmoji`, `DeleteUnifiedPostRealmoji`,
  `GetUnifiedPostRealmojis`, `AddUserRealmoji`, `InsertUserRealmoji`,
  `GetUserRealmojis`, `UserRealmojiExists`, `DisableUserRealmoji`. The only
  ogma RealMoji method the app's Swift code references is the read
  `getPostRealmojis`. The write RPCs exist only as generated code in
  `Frameworks/Protobufs.framework/Protobufs`. **The app's write path is REST
  — stop trying ogma writes.**
- **REST surface is exactly 5 paths** (each referenced from exactly one code
  site, via the shared executor `0x1008d9d80`): `/content/realmojis` (2 sites:
  `0x100f92908`, `0x100f9334c`), `/content/realmojis/instant` (1 site:
  `0x100f92e2c`), `/content/realmojis/upload-url`, `/person/realmojis/upload-url`,
  `/moderation/reports/realmoji`. `/me/realmojis` is a string constant with
  **no code reference** — no separate "save instant realmoji" step; save and
  send are the same instant call.
- **`postId` + `postUserId` are confirmed keys in the app's RealMoji REST code**
  (small-string literals in all three REST functions). Our live PUT
  `/content/realmojis/instant` attempts sent only `{emoji}` / `{emoji, media}`
  and our GET `/content/realmojis` sent no query params — both failures are
  now plausibly explained by the missing identifiers, not by dead endpoints.
- Call chain: picker → `SendReactionUseCase(realmojiID, emoji, from:
  TargetModel)` → `ReactionRepository` → REST. Photo RealMoji via
  `UploadRealMojiUseCase` (upload-url → PUT); instant via
  `SendInstantRealmojiReactionUseCase`. Chat reactions are a separate flow
  (`FeatureChatDomain`).
- HTTP method per REST call site could NOT be proven statically (the method
  lives in the Call object built by the caller). Best inference: GET fetch /
  PUT instant / POST send-photo / DELETE remove.
- **Next live tests T1–T6 (specified, NOT run — need the user's explicit
  go-ahead for account writes):** T1 GET `/content/realmojis?postId&postUserId`;
  T2 PUT `/content/realmojis/instant` with `{postId, postUserId, emoji, media}`;
  T3 POST `/content/realmojis` with the full body; T4 PUT instant with media
  from the `/person/` upload-url; T5 DELETE `/content/realmojis`; T6 Reqable
  HAR of the real app reacting (the decider if T1–T5 fail).
  → **RUN 2026-12-17 (user order) — see the next section. T1–T5 all failed;
  only T6 (HAR) remains.**

Useful by-product (verified, reusable): the dedicated RealMoji
upload-url works — `GET content/realmojis/upload-url?mimeType=image/webp`
→ `{url, expireAt, path, bucket, headers}`; PUT the bytes with ALL
returned headers; file must be ≥1024 bytes. `getRealMojiUploadUrl()`
in `src/endpoints/content.ts` / `src/endpoints/person.ts` now takes a
`mimeType` param (default `image/webp`) and documents this shape.

## RealMoji T1–T6 live tests — attempted 2026-12-17 07:26 JST, ALL FAILED

User order ("T1〜T6のライブテストをやる"). Tests specified in
`IPA 静的解析の記録（ローカルのみ）` §8. Target: friend post by
`fxxkbxxzk` (`q_kAJOunMsJYQldulTXza`, baseline ogma count 2, own 0).
Script: `実行スクリプト（ローカルのみ）`, results:
`実行ログ（ローカルのみ）`
(9 OK, 5 INFO, 12 FAIL, 1 SKIP, unrestored: []). Secrets via the
docs-only model (`loadLocalSecrets()` from `./secrets.local.json`,
constructor injection — no values in code). Test post created
(`_bGCUuX35RiLURh8SxGbT`, solid black, FRIENDS) and deleted, verified
gone. No messages, no profile/relationship changes.

| # | Test | Result |
|---|---|---|
| T1 | `GET /content/realmojis?postId=…&postUserId=…` | ❌ HTTP 404. The fetch path itself is dead server-side — the missing-identifiers explanation is dead: even WITH `postId`+`postUserId` the route 404s. (ogma baseline read still works: count 2, own 0.) |
| T2 | `PUT /content/realmojis/instant` `{postId, postUserId, emoji: "👍", media: {url, width: 500, height: 500}}`, media from `/content/realmojis/upload-url` (GET 200, PUT 200 with the 1528-byte noisy-black 500×500 webp) | ❌ HTTP 400. ogma count stays 2, own 0. |
| T3 | `POST /content/realmojis` same full body | ❌ HTTP 404. Route gone, not a body problem. |
| T4 | `PUT /content/realmojis/instant` same body, media from `/person/realmojis/upload-url` (GET 200, PUT 200) | ❌ HTTP 400. Upload source path makes no difference. |
| T5 | `DELETE /content/realmojis` `{postId, postUserId}` | Untestable as a removal (nothing ever saved). One DELETE probe on the post returned ❌ HTTP 400. |
| T6 | Reqable HAR of the real app reacting | **NOT RUN — specified only.** Needs the user's iPhone + PC (guide: `../traffic-capture-guide.md`). This is now the ONLY remaining route. |

Conclusion: the REST RealMoji surface (`/content/realmojis`,
`/content/realmojis/instant`) is dead on the server as of 2026-12-17 —
GET/POST 404, PUT/DELETE 400 — even with the `postId`+`postUserId` the
IPA analysis proved are keys in the app's code. The app still contains
the call sites, but the server does not serve them (same pattern as the
dead 401 legacy routes: `mobile.bereal.com` ECONNRESET). The remaining
possibilities are (a) the server removed these routes after 4.146.0
shipped, or (b) the app sends something else we have not reproduced
(headers/auth/body shape) — only a HAR of the real app reacting (T6)
can distinguish. No further shape guessing.

## Bugs fixed in the client during this batch

- `ogma.ts` `sendMessage`: `envelope.body.type: "BODY_TYPE_TEXT"` → numeric `1`.
- `test-writes.ts`: friends list is `{data: [...]}` (not a bare array); `JSON.stringify(undefined).slice()` crash in log lines — safe-stringify now used.

## Notes

- The message text "？" came from `test-assets/message-to-nozomi.txt` (user-supplied).
- No other account state was touched. No SMS/login flow was used (saved session + refresh only).
- Session note: access token was refreshed automatically by `getValidAccessToken()` where needed.
