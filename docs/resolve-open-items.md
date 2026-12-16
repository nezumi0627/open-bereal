# Remaining open items — resolved (2026-12-16 12:26–12:34 JST)

Explicit user order. Scripts: `test-resolve.ts` (run 1),
`test-resolve-2.ts` (profile-picture square + RealMoji deep probe),
`test-resolve-3.ts` (profile-picture square sizes). Run logs:
`run-2026-12-16/results.json` (corrected — see note below),
`run-2026-12-16-2/results.json`, `run-2026-12-16-3/results.json`.
Client additions: `src/utils/grpc.ts` (`GrpcClient.stream()` bidi),
`src/utils/proto-root.ts` (4 more proto files loaded),
`src/endpoints/ogma.ts` (`createComment` / `deleteComment` /
`getPostComments`, `createPostRealmoji` / `deletePostRealmoji` /
`getPostRealmojis`, `createUploadUrls`, `streamRealtime`).
Formal flow updated: `test-all.ts` re-run 2026-12-16 12:33
(**73 OK, 1 SKIP, 0 FAIL, unrestored: none** — `SKIP_FRIEND=1` to protect
the pending nozomi_2011 request; results in
`local/test-flow-run/2026-12-16T03-33-08-866Z/results.json`).

**Update 2026-12-16 12:50 JST:** §2's remaining open item (exact
profile-picture max resolution) is now resolved — **1000px per side**
(script `test-pic-resolution.ts`, log `run-2026-12-16-4/results.json`).

All test content was solid black only. Every write was reverted
(posts/comments deleted, profile picture restored byte-identical).
No SMS/login flow; saved session only.

## 1. Comment edit — DEFINITIVELY DOES NOT EXIST

| Evidence | Result |
|---|---|
| `public.entity.v2.PostService` RPC list | Create/Delete/List only — no Update |
| `public.interaction.v2.CommentService` RPC list | Create/CreateLike/Delete/DeleteLike/List only — no Update |
| `UpdatePostRequest` fields | music/location/comments_disabled/caption/visibility/audience/tags only — no comment field (control: caption set+clear works) |
| REST `PUT content/comments/{id}` | 404 |
| REST `PATCH content/comments/{id}` | 404 |

Comments can only be created and deleted, never edited. This matches
the app (no edit UI for comments). Recorded as SKIP in `test-all.ts`.

## 2. Profile picture upload — RESOLVED ✅

`PUT /person/me/profile-picture` takes **multipart/form-data, field
`file`**, webp/jpeg. The earlier failures were all wrong transport/shape:

| Attempt | Result |
|---|---|
| Raw PNG bytes, `Content-Type: image/png` | 400 `file-not-found` |
| Raw webp bytes | 400 `file-not-found` |
| Multipart field `file`, PNG 1080x1440 | 400 `bad-mimetype` |
| Multipart field `file`, webp 1080x1440 | 400 `bad-image-resolution` |
| Multipart field `file`, jpeg 1080x1440 | 400 `bad-image-resolution` |
| Multipart field `file`, webp **1080x1080** | 400 `bad-image-resolution` |
| Multipart field `file`, jpeg 1080x1080 | 400 `bad-image-resolution` |
| Multipart field `file`, webp **512x512** | ✅ **HTTP 200 — picture changed** |
| Multipart field `image`, jpeg 1080x1440 | 400 (errorKey null — wrong field name) |
| JSON `{url}` / `{bucket, path}` (uploaded via MediaUploadService) | 400 |

Rule: the server validates the image; max dimension is **exactly
1000px** — see the boundary sweep below (2026-12-16 12:50 JST).
Restore works via the same multipart call with the original
bytes.

**Boundary sweep — RESOLVED 2026-12-16 12:50 JST** (script:
`test-pic-resolution.ts`, log: `run-2026-12-16-4/results.json`).
Binary search between the known pass (512) and known fail (1080),
solid-black webp squares, multipart field `file`. Every 200 was
confirmed by a fresh `getMe` (picture URL changed); every failure is
400 `bad-image-resolution`.

| Size (webp square) | Result |
|---|---|
| 796x796 | ✅ HTTP 200 |
| 938x938 | ✅ HTTP 200 |
| 1009x1009 | ❌ 400 `bad-image-resolution` |
| 973x973 | ✅ HTTP 200 |
| 991x991 | ✅ HTTP 200 |
| 1000x1000 | ✅ HTTP 200 (server echoes `profilePicture.width/height: 1000`) |
| 1004x1004 | ❌ 400 `bad-image-resolution` |
| 1002x1002 | ❌ 400 `bad-image-resolution` |
| 1001x1001 | ❌ 400 `bad-image-resolution` |

**Exact boundary: 1000x1000 passes, 1001x1001 fails.** The limit is
on the max dimension, not just width — both of these fail with
`bad-image-resolution`:

| Probe | Result |
|---|---|
| jpeg 1000x1000 | ✅ HTTP 200 — same 1000px limit as webp |
| webp tall 1000x1500 (boundary width, taller height) | ❌ 400 `bad-image-resolution` |
| webp wide 1500x1000 (boundary height, wider width) | ❌ 400 `bad-image-resolution` |

So: **both width and height must be ≤ 1000px**, for webp and jpeg
alike. Non-square images are allowed as long as neither side exceeds
1000 (1000x1500 fails only because the height is 1500; the boundary
for a non-square side was not probed below 1000, but 1000x1000 passing
plus both 1500-side probes failing is consistent with a per-side cap).

Restore after the sweep: original picture re-uploaded from
`local/profile-backup/profile-picture.webp`, verified **byte-identical**
(34,700 B, same SHA-256). Final fresh `getMe`: username/fullname/
picture (byte-compared) all match backup. `unrestored: []`.
Assets: `run-2026-12-16-4/assets/black-{796,938,973,991,1000,1001,1002,1004,1009}x….webp`,
`black-1000x1000.jpg`, `black-1000x1500.webp`, `black-1500x1000.webp`.

**Restore verification gotcha:** the server issues a NEW CDN path on
re-upload, so the picture URL differs after restore even when the
content is identical. Verify by **byte comparison**, not URL equality
(verified: restored bytes are byte-identical to the backup, 34,700 B,
same SHA-256). `test-all.ts` cleanup now does byte comparison.
Assets: `test-assets/black-square-512.webp` (+ 1080 variants).

## 3. RealMoji writes — NO known write path works (positive path attempted 2026-12-16 12:50–12:57)

Earlier finding (own post): ogma `CreatePostRealmoji` returns 2xx `{}` but
stores nothing. The positive path (friend's post) was then attempted on
explicit user order — same result on EVERY path. Full record:
[write-tests/WRITE-TESTS.md](verification/write-tests.md#realmoji-positive-path--attempted-2026-12-16-12501257-not-working).
Scripts: `write-tests/test-realmoji-positive.ts` (v2),
`test-realmoji-unified.ts` (v1 unified), `test-realmoji-rest.ts` (REST POST),
`test-realmoji-instant.ts` (REST PUT instant/photo). Target in all rounds:
friend post by `ayuto_0514` from GetHomeFeed (already had 1 RealMoji from
another user, so the read path is proven working; own count stayed 0 throughout).
Each round published + deleted its own black test post; unrestored: none.

| Call | Result |
|---|---|
| REST `PUT content/realmojis/instant {postId, postUserId, emoji}` | ❌ HTTP 400 — endpoint dead |
| ogma `PostService/CreatePostRealmoji {post_id, emoji}` (emoji-only) | 2xx, response `{}` (empty — no `realmoji_id` returned) |
| ogma `CreatePostRealmoji` with uploaded media (SignedMedia via MediaUploadService type 2) | 2xx, response `{}` |
| `GetPostRealmojis` after either | 0 realmojis; `GetPosts` hydration `realmojis: []` |
| `DeletePostRealmoji` | 2xx, stays 0 |

New in the positive-path rounds (friend's post, same 2xx-`{}`-not-stored for
ogma v2 media + emoji-only); additionally:

| Call | Result |
|---|---|
| ogma v1 `UnifiedPostService/CreateUnifiedPostRealmoji` with media (`Media {bucket: "bereal-us-central1-chat-media", path, 1080x1440, type 1}` — bucket parsed from the signed upload URL, since `GoogleUploadUrl` has NO `bucket` field) + `Emoji {emoji: "👍", type: 1}` | 2xx `{}`; unified list stays 0, own 0 |
| ogma v1 unified emoji-only | 2xx `{}`; list stays 0, own 0 |
| REST `POST content/realmojis` (emoji-only and with-media) | ❌ HTTP 404 Not Found |
| REST `PUT content/realmojis/instant` on the FRIEND's post (user HAS a saved 👍 instant realmoji — getMe shows saved emojis 😲 👍 😍 😃) | ❌ HTTP 400 — so the earlier 400 was NOT an own-post-only rejection |
| REST `PUT content/realmojis?postId=&postUserId= {emoji, media}` | ❌ HTTP 400 |

Conclusion: the positive path IS now tested, and the friend's post is
ignored exactly the same way as the own post — the "own-post only"
hypothesis is dead. No known write path stores a RealMoji. The 4.146.0
binary contains NO `CreatePostRealmoji` symbol but DOES contain REST paths
`/content/realmojis` + `/content/realmojis/instant` and DTOs
`AddRealMojiDto` / `AddInstantRealMojiDto` / `PostRealmojiDto`, yet
those REST routes 404/400 from this client — so the app must send a
different body shape (or different headers/auth) that we have not
reproduced. Unified v1 wrappers were added to `ogma.ts`
(`createUnifiedPostRealmoji` / `getUnifiedPostRealmojis` /
`deleteUnifiedPostRealmoji`); callable, but they store nothing, and the
v1 list does not even return the existing realmoji (0 vs v2's 1).

**IPA static analysis 2026-12-17 (user order, static only, no live calls).**
Full record: `IPA 静的解析の記録（ローカルのみ）`. Findings:
- **H3 CONFIRMED.** The main binary has 0 occurrences of `CreatePostRealmoji`,
  `DeletePostRealmoji`, `CreateUnifiedPostRealmoji`, `DeleteUnifiedPostRealmoji`,
  `GetUnifiedPostRealmojis`, `AddUserRealmoji`, `InsertUserRealmoji`,
  `GetUserRealmojis`, `UserRealmojiExists`, `DisableUserRealmoji`. The only
  ogma RealMoji method the app's Swift code references is the read
  `getPostRealmojis`. The write RPCs exist only as generated code in
  `Frameworks/Protobufs.framework/Protobufs`. The app's write path is REST.
- **The REST surface is exactly 5 paths** (each referenced from exactly one
  code site, via the shared executor `0x1008d9d80`): `/content/realmojis`
  (2 sites), `/content/realmojis/instant` (1 site),
  `/content/realmojis/upload-url`, `/person/realmojis/upload-url`,
  `/moderation/reports/realmoji`. `/me/realmojis` exists as a string constant
  with **no code reference** — dead/leftover; there is no separate
  "save instant realmoji" step (save and send are the same instant call).
- **`postId` + `postUserId` are confirmed keys in the app's RealMoji REST
  code** (small-string literals in all three REST functions). Our live
  PUT `/content/realmojis/instant` attempts sent only `{emoji}` / `{emoji,
  media}` — missing both identifiers — and our live GET `/content/realmojis`
  sent no query params. Both failures are now plausibly explained by the
  missing identifiers, not by dead endpoints.
- **`/person/realmojis/upload-url` was never tested with singular `mimeType`**
  (only the `/content/` one was, → 200). Both upload-url functions build
  the `mimeType` query key in the binary.
- The HTTP method per REST call site could NOT be proven statically (the
  method lives in the Call object built by the caller). Best inference:
  GET fetch / PUT instant / POST send-photo / DELETE remove over the three
  sites. Next live tests T1–T6 are specified in REALMOJI-IPA.md §8 (GET with
  `?postId&postUserId`; PUT instant with `postId`+`postUserId` in the body;
  POST with the full body; GET `/person/` upload-url with `mimeType`; DELETE;
  Reqable HAR as the decider). **Do not run them without the user's
  explicit go-ahead for account writes.**
H1/H2 live tests 2026-12-17 01:50 JST (user order) — see
[write-tests/WRITE-TESTS.md](verification/write-tests.md) ("RealMoji
H1/H2 live tests" section): the dedicated upload-url WAS found and
works (singular `mimeType=image/webp` → 200, `Photos/<uid>/realmoji/`
signed URL; PUT 200 with a 1528-byte noisy-black 500×500 webp), but
ogma v2 + v1 sends with that media still store nothing — H1 dead.
H2 (saved instant RealMoji reference, v2 + v1 + emoji-only) also
stored nothing — H2 dead. H3 (dead server-side RPC) is now
**CONFIRMED by the IPA static analysis** (see the "IPA static analysis
2026-12-17" paragraph above and `IPA 静的解析の記録（ローカルのみ）`):
the app's Swift code never calls any ogma RealMoji write RPC; only the
read `getPostRealmojis` is referenced.
T1–T6 live tests 2026-12-17 07:26 JST (user order) — see
[write-tests/WRITE-TESTS.md](verification/write-tests.md) ("RealMoji
T1–T6 live tests" section) and `IPA 静的解析の記録（ローカルのみ）`
§8: T1 GET `?postId&postUserId` → **404** (fetch path itself dead
server-side; the missing-identifiers explanation is dead), T2 PUT
`/instant` with `{postId, postUserId, emoji, media}` → **400**, T3 POST
`/content/realmojis` full body → **404**, T4 PUT `/instant` with
`/person/` upload media → **400**, T5 DELETE → untestable (nothing
saved; probe 400). **The REST RealMoji surface is dead on the server
as of 2026-12-17.** The only remaining route is T6 — a Reqable HAR
capture of the real app reacting
(`traffic-capture-guide.md`) — no more shape guessing.

**Webp round (2026-12-16 18:44 JST, user order):** the same positive-path
attempt with a solid-black WEBP (1080x1440) instead of PNG — script
`実行スクリプト（ローカルのみ）`, target friend post by
`chris0917`, test post created and deleted, unrestored none. New finding:
`CreateUploadUrls` type 2 **accepts `image/webp`** (returns
`instant_realmoji[]` with `Content-Type: image/webp`, PUT 200), so type 2
is not png-only. But ogma v2 and v1 unified both still return 2xx `{}` and
store nothing (lists stay 0, own 0). **The media format is not the cause.**
Full record: [write-tests/WRITE-TESTS.md](verification/write-tests.md)
("RealMoji webp round" section).

**Size round (2026-12-16 21:43 JST, user order):** format ruled out, so
media SIZE was tried next — script
`実行スクリプト（ローカルのみ）`, target friend post by
`fxxkbxxzk` (baseline 0 realmojis, own 0), test post created and deleted,
unrestored none. Four sizes, all via type 2 + matching mime, all PUT 200,
all ogma v2 `CreatePostRealmoji` 2xx `{}` with the list staying 0, own 0:
512x512 webp, 1000x1000 webp, 1080x1080 png, 720x1280 webp. One quirk:
for the PNG size the returned header was `Content-Type: image/webp`
even though `image/png` was requested (type 2 returns a webp header
regardless); the PNG bytes still PUT 200. **The media size is not the
cause either.** Full record: [write-tests/WRITE-TESTS.md](verification/write-tests.md)
("RealMoji size round" section). Run log:
`実行ログ（ローカルのみ）`
(21 OK, 10 INFO, 4 FAIL, 1 SKIP).

**Other causes — static investigation 2026-12-17 01:22 JST (no live
calls).** Format and size are both ruled out, so every remaining
explanation was hunted through static evidence only (protos, binary
strings, HARs, the exact payloads the earlier rounds sent). Ranked:

| # | Hypothesis | Evidence for | Evidence against | One live test to confirm/kill it |
|---|---|---|---|---|
| H1 | **Wrong upload endpoint: media must come from the REST RealMoji upload-url, not ogma type 2** | A real stored RealMoji's media is `https://cdn-us1.bereal.network/Photos/<userId>/realmoji/<id>.webp` (500×500 webp — baseline entry in `run-2026-12-16-realmoji-positive/results.json`). Our ogma type-2 uploads land at `<uid>/<uuid>.webp` in the chat-media bucket (`bereal-us-central1-chat-media`) — a different location entirely. The binary contains `/content/realmojis/upload-url` + `/person/realmojis/upload-url` (both 400 today only because the query params are unknown) and symbols `UploadInstantRealmojiUseCase` / `InstantRealmojiUploadModel` / `HasUploadInstantRealmojiUseCase` — a dedicated instant-realmoji upload step we never replicated. The server likely validates that RealMoji media came from the realmoji upload flow and silently drops anything else (fits the 2xx-`{}` instead of an error). | The type-2 response field IS named `instant_realmoji` — but that may mean CHAT reactions (HAR flag `chat-realmoji-react: treatment` exists), i.e. type 2 is for chat-message reactions, not post reactions. | GET `/content/realmojis/upload-url` and `/person/realmojis/upload-url` with untried param variants (`mimeType`, `type`, `fileType`, `format`, `mediaType`, repeated `mimeTypes` like the post flow, POST instead of GET) until one returns 200; if the returned URL's path is `Photos/<uid>/realmoji/...`, upload a black 500×500 webp there, then send via the matching create call and verify. The GETs are read-only (URLs only). **LIVE RESULT 2026-12-17 01:50 JST: upload-url FOUND — singular `mimeType=image/webp` returns 200 on BOTH paths with `Photos/<uid>/realmoji/<id>.webp` signed URLs (response keys `url, expireAt, path, bucket, headers`; `x-goog-content-length-range` 1024–1048576; `cache-control` is a SIGNED header — omitting it 400s `MalformedSecurityHeader`; a solid-black 528-byte webp 400s `EntityTooSmall`, a 1528-byte noisy-black webp PUTs 200). But ogma v2 AND v1 unified sends with that dedicated-upload media still return 2xx `{}` and store nothing. H1 is DEAD as a fix (the upload-url discovery itself is verified and reusable).** |
| H2 | **Media must be a SAVED instant RealMoji reference, not a fresh upload** | getMe returns `realmojis[]` = `{emoji, media{url,width,height}}` (`MeRealmoji`, no id — `public/person/v2.proto`); HAR telemetry shows `realmojiCreatedNumber: 4` + per-emoji flags; binary has `SendInstantRealmojiReactionUseCase` / `sendInstantRealmojiReaction(_:to:from:)` + `HasUploadInstantRealmojiUseCase` — the app picks an already-saved instant realmoji and sends THAT. Our rounds always uploaded fresh media and sent raw emoji chars. | The v2 with-media call sent a full SignedMedia the proto accepts; nothing proves the server cross-checks against saved realmojis. But note the emoji-only 👍 call (👍 IS one of the 4 saved emojis) also failed — it sends no media reference at all, so the server may require the media reference even for "instant" sends. | GET `person/me/realmojis` (read-only; binary path, never called) or read getMe `realmojis[]`; then call ogma v2 `CreatePostRealmoji` with media = the SAVED realmoji's exact `{url, width, height, type}` (v1 unified: bucket/path parsed from that saved URL) on a friend's post; verify via `GetPostRealmojis`. **LIVE RESULT 2026-12-17 01:50 JST: tested — v2 with the saved 😲 media reference, v1 unified with the same, and emoji-only with the saved 😲 char, all 2xx `{}` and stored nothing. H2 is DEAD.** |
| H3 | **v2 `CreatePostRealmoji` is a dead server-side RPC (2xx-`{}` = silent no-op)** | Binary contains NO `CreatePostRealmoji` symbol (REST paths + DTOs exist instead). Response is `{}` — no `realmoji_id` — while sibling working creates return IDs (CreatePost → post_id, CreateComment → comment_id). Same pattern as the dead 401 REST routes (kept registered, inert server-side). | `GetPostRealmojis` on the same v2 service works; the RPC is registered and reachable — only the create is inert. Cannot distinguish "dead RPC" from "validation silently drops" without the real request. | **CONFIRMED 2026-12-17 by IPA static analysis** (`IPA 静的解析の記録（ローカルのみ）` §6): 0 occurrences of all ten ogma RealMoji write RPC names in the main binary; only the read `getPostRealmojis` is referenced from the app's Swift code; the writes exist only as generated code in `Protobufs.framework`. Stop trying ogma writes — the app's write path is REST. |
| H4 | **500×500 webp was never tried (exact stored dimensions)** | Every real stored RealMoji observed is 500×500 webp under `Photos/<uid>/realmoji/`. Sizes tried: 512, 1000, 1080 (square), 720×1280, 1080×1440 — never exactly 500×500. | 512×512 webp uploaded fine and was ignored identically; a 12px difference is unlikely to be a validation rule (the server more likely resizes than rejects). Weak alone — combine with H1/H2. | Send a 500×500 webp RealMoji (via H1's upload-url if found, else via type 2) on a friend's post; verify. **DONE 2026-12-17 via the H1 upload-url (1528-byte noisy-black 500×500 webp, PUT 200) — still not stored. H4 is DEAD.** |
| H5 | **REST DTO field names are wrong (PUT instant / PUT photo 400s)** | PUT `/content/realmojis/instant` `{postId, postUserId, emoji}` → 400; PUT `...?postId=&postUserId=` `{emoji, media}` → 400. Both are validation failures (route exists). The 2022-era field names we inherited may be stale; current DTOs (`AddRealMojiDto` / `AddInstantRealMojiDto`) may want different keys (e.g. full SignedMedia incl. bucket/path/signature, an `instantRealmojiId`, or different casing) or the saved media reference. | POST `/content/realmojis` → 404 means that route doesn't exist at all on mobile-l7 (not a body problem) — at least one REST path is simply gone; the 400s could equally be a missing required field rather than wrong names. | **IPA 2026-12-17 narrowed this sharply:** `postId` + `postUserId` ARE keys in the app's RealMoji REST code (all three functions), and our PUT attempts never sent both in the body. Retry PUT `/content/realmojis/instant` with `{postId, postUserId, emoji, media}` and GET `/content/realmojis?postId=&postUserId=` (tests T1/T2 in `IPA 静的解析の記録（ローカルのみ）` §8). The POST 404 may be a missing-field 404 or a genuinely removed route — T3 will tell. **LIVE RESULT 2026-12-17 07:26 JST (T1–T5): the missing-identifiers explanation is DEAD — GET `?postId&postUserId` still 404s, PUT `/instant` with both identifiers + media still 400s (both upload-url sources), POST full body still 404s. The routes are dead server-side, not mis-shaped bodies. H5 is DEAD as an explanation; only T6 (HAR) remains.** |
| H6 | **v1 UnifiedPostService writes to a different store** | v1 `GetUnifiedPostRealmojis` returned 0 at baseline on a post where v2 showed 1 existing RealMoji; v1 create also 2xx-`{}` with nothing stored. Unified may serve a different feed surface (POV / new unified feed) while classic friend posts live in v2. | The v1 RealmojiEntry/Media/Emoji shapes match the v2 concepts; store split can't be confirmed from static evidence alone. | Check whether v1 list returns anything for any post (e.g. a post fetched through a unified list), or HAR capture showing which service the app calls for a RealMoji on a classic post. |
| H7 | **Missing ogma metadata (`bereal-device`, `bereal-user-country-code`)** | HAR real-app ogma headers include `bereal-device: iPhone17,5 27.0.1` and `bereal-user-country-code: JP` (+ experiment/flag headers); our `ogmaHeaders()` sends neither. | STRONG against: CreatePost, comments, SendMessage, relationship writes all succeed with the exact same headers. A write-specific header gate that only RealMoji hits is implausible; the 401-group probe retried WITH those headers and still 401. | Retry v2 `CreatePostRealmoji` with the two extra headers added (one-line change, no new endpoint). |
| H8 | **Antibot / Prelude token gate on RealMoji writes** | Prelude is the primary antibot (key recovered, E32); reCAPTCHA fallback exists. | STRONG against: login works with empty tokens; CreatePost, comments, messages, friend requests, block all work with no Prelude/captcha token; ogma create returns 2xx (not 403/429); REST instant returns 400 (validation), not 403. No evidence of any token gate on writes. | None needed unless H1–H6 all fail; HAR capture would show whether the app attaches any antibot token to RealMoji calls. |
| H9 | **Emoji/type mismatch** | `Emoji_TypeEnum` has 7 values (UP=1, HAPPY=2, SURPRISED=3, NEUTRAL=4, LAUGHING=5, GHOST=6, CONFOUNDED=7); the with-media v2 call used ❤️, which matches no enum value and is not among the user's 4 saved emojis (😲👍😍😃). | Emoji-only 👍 (saved, TYPE_UP=1) and unified 👍/type 1 both failed identically; the v2 request has no type field at all. Ruled out as the (sole) cause. | None — already covered by the 👍 attempts. |
| H10 | **Post/moment eligibility** | None — targets were current friends' posts from GetHomeFeed, one with an existing RealMoji (reactions enabled); each round created a fresh own black post first (the "must post to react" gate satisfied). | All eligibility conditions were met in every round. Ruled out. | None. |

Proto-shape audit (same investigation): v2 `CreatePostRealmojiRequest`
has ONLY `post_id` / `emoji` / `media` — we sent all three (or two for
emoji-only); no omitted required-looking field. v1 `RealmojiEntry`:
`id`/`user_id` are server-generated (response returns `realmoji_id`),
`posted_at` server-side. v1 `Media` = `{bucket, path, width, height,
type}` — we sent all (bucket present in the png round, undefined in
the webp round; both failed, so bucket presence is not it). v2
`SignedMedia` = `{url, width, height, type, bucket, path, signature}`
— we sent all, in the identical shape that makes `CreatePost` work.
The ONE structural difference: `CreatePost`'s media comes from the
REST multi-format-upload-url, while RealMoji media came from ogma
type-2 upload — different upload flow, bucket, and path. That is what
points at H1.

HAR finding (same investigation): NEITHER Reqable HAR contains a real
RealMoji API request — the "realmoji" matches are only telemetry
(Amplitude user props `realmojiCreatedNumber: 4`,
`realmojiHeart/Smile/ThumbsUp/Wow: true`, `realmojiLaugh: false`;
experiment flags `ios-show-emojis-realmoji: off`,
`chat-realmoji-react: treatment`). No live RealMoji request/response
was captured, so the HAR cannot settle the shape — a fresh capture of
the user actually reacting in the app is still the decider
(`traffic-capture-guide.md`).

## 4. 401 group — root cause: DEAD ROUTES, superseded by ogma

All five endpoints still 401 with the same token that works everywhere
else (`feeds/friends`, `feeds/discovery`, `feeds/people`,
`relationships/suggestions`, `search/profile`).

| Probe | Result |
|---|---|
| Baseline retry (5 endpoints) | all 401 |
| Extra headers (`bereal-user-country-code: JP`, `bereal-device: iPhone17,5 27.0.1`) | still 401 — and the body is a **GCS XML error** (`<Error><Code>AuthenticationRequired</Code>…`) — the request lands on a storage backend, not BeReal auth |
| Legacy host `mobile.bereal.com/api/feeds/friends` | `ECONNRESET` — host dead |
| ogma equivalents | discovery → `officialaccounts.discovery.v1.DiscoveryService` exists in protos; search/profile → `UserService/SearchInterest` ✅ verified; suggestions → ogma relationship services |

Conclusion: these REST routes are deprecated and removed server-side;
the 401 is the edge/storage layer rejecting them, not an auth-scope
problem. Use the ogma equivalents. No further probing needed.

## 5. MediaUploadService + RealTimeStreamService — VERIFIED ✅

**`media.upload.v1.MediaUploadService/CreateUploadUrls`** — works for
all types probed (response field per type):

| Type | mime | Non-empty response field |
|---|---|---|
| 1 CHAT_POST | video/mp4 | `post[]` (primary/secondary Google URLs) |
| 2 CHAT_INSTANT_REALMOJI | image/png | `instant_realmoji[]` |
| 5 CHAT_IMAGE | image/png | `images[]` |
| 7 CHAT_VIDEO | video/mp4 | `videos[]` + `video_thumbnails[]` |

Each `GoogleUploadUrl` carries `{id, upload_url, url, expire_at,
headers, signature, bucket}`; PUT bytes to `upload_url` with the
returned headers (HTTP 200 verified for chat-image and instant-realmoji).
Note: `GoogleUploadUrl` has no explicit `path` field — derive it from
the `url` pathname (`cdn-c.bereal.network/<path>`). No profile-picture
type exists in the enum (profile pictures use the REST multipart path,
§2).

**`realtime.core.v1.RealTimeStreamService/Stream`** (bidi) — works.
Client: `GrpcClient.stream()` (`src/utils/grpc.ts`) + `ogma.streamRealtime()`.
On connect the server immediately sends one
`DATA_TYPE_CHAT_EVENT_TYPE_CONFIG` message (contents = base64
`ChatConfigPayload`: typing throttle/timeout + presence heartbeat
values), even with zero initial frames; the same single config message
arrives when sending a SUBSCRIBE frame. Stream stays open until the
client closes it (grpc-status null at close). No further messages
arrived in 12 s of listening (no live events during the probe).

## 6. Block path — RESOLVED (investigation only, no live execution)

> **追記 2026-12-16 12:50–12:51: この経路はその後ライブでエンドツーエンド検証済み**（`実行スクリプト（ローカルのみ）`、対象 nozomi_2011）：ブロック → 一覧で確認 → 解除 → 一覧で消滅を確認 → 友達再申請 → 開始状態（送信済み保留中）に完全復元。詳細は [write-tests/RELATIONSHIP-TESTS.md](verification/relationship-tests.md#block-cycle--live-verified-end-to-end-2026-12-16-12501251-jst)。

Full record: [write-tests/RELATIONSHIP-TESTS.md](verification/relationship-tests.md#block-path--resolved-investigation-only-2026-12-16-1226-jst).
Short version: the correct path is **REST, not ogma**:
`POST moderation/block-users {blockedUserId}` to block,
`DELETE moderation/block-users/{id}` to unblock,
`GET moderation/block-users` to list/verify (verified live, read-only:
returns the account's 3 existing blocked users). Evidence: path
templates + `blockUser(id:)`/`unblockUser(id:)` Swift symbols in the
4.146.0 binary, `RequestBlockUser` model + `blockUserUseCase` /
`unblockUserUseCase` in the 3.103.1 APK. ogma
`CreateRelationship {graph_type: 2}` is status 12 UNIMPLEMENTED.
No live block/unblock was executed (nozomi_2011 state untouched:
pending outgoing friend request, `status: "sent"`).

## Corrections to earlier records

- Run 1 `results.json` initially listed `unrestored: ["test post delete
  failed"]` — **false positive**: the script treated REST DELETE's
  empty body (null) as failure. Follow-up `GetPosts` returned 0 posts:
  the post WAS deleted. Corrected in the file; true unrestored: [].
  (`test-all.ts` already handled this correctly; `test-resolve.ts`
  fixed the same way.)
- Run 3 `results.json` initially listed the profile-picture restore as
  unrestored — **false positive**: the restore PUT returned 2xx and the
  restored bytes are byte-identical to the backup; only the CDN URL
  differs (new path on re-upload). Corrected in the file; true
  unrestored: []. Lesson recorded in `test-all.ts`: verify picture
  restores by bytes, not URL.

## Still open (after this round)

- RealMoji positive path (reacting to a friend's post) — **ATTEMPTED
  2026-12-16 12:50–12:57 + webp/size rounds + H1/H2 live tests
  2026-12-17 01:50 JST + T1–T6 live tests 2026-12-17 07:26 JST, NOT
  WORKING**: ogma v2 create, ogma v1 unified create, REST POST (404),
  REST PUT instant/photo (400) all failed to store anything on a
  friend's post; format, size, H1 (dedicated upload-url — FOUND and
  verified working: singular `mimeType`, PUT 200 with a 1528-byte
  500×500 webp, but the send still stores nothing) and H2 (saved
  instant RealMoji reference, v2 + v1 + emoji-only) all ruled out.
  T1–T5 (with the `postId`+`postUserId` the IPA proved are keys in the
  app's code) also all failed — GET/POST 404, PUT/DELETE 400 — so the
  REST RealMoji surface is dead on the server as of 2026-12-17. No
  known write path works. H3 (v2 create is a dead server-side RPC) is
  **CONFIRMED by the IPA static analysis (2026-12-17)** — see §3 above
  and `IPA 静的解析の記録（ローカルのみ）`. The only remaining route
  is T6 — a Reqable HAR capture of the user reacting in the app as the
  decider — no more shape guessing. See §3 above and
  [write-tests/WRITE-TESTS.md](verification/write-tests.md) ("RealMoji
  T1–T6 live tests" section).
- `ActivityService/MarkActivitiesAsSeen` — implemented in protos, never
  called (write; needs a live activity id).
- `feeds.getRecommendationsFriendsAndReverse` — needs a hashed phone
  number (none available).
- Exact profile-picture max resolution — **RESOLVED 2026-12-16 12:50**:
  **1000px per side** (1000x1000 passes, 1001x1001 fails; jpeg same;
  tall 1000x1500 and wide 1500x1000 both fail). See §2 above.
- `.git` deletion decision for `Lqm1/bereal-api の参照コピー（ローカルのみ）.git/` — still
  pending with the user.
