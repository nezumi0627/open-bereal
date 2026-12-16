# REST endpoints — live verification (2026-12-16)

Session: saved login, iOS headers 4.146.0/23097. Scripts: `test-rest.ts`
(read-only GETs) and `test-rest2.ts` (param-variant follow-ups).
No POST/PUT/PATCH/DELETE was called. Only upload URLs were obtained
(no bytes were uploaded, no post was published).

## Works (live, real data returned)

| Method | Endpoint | Notes |
|---|---|---|
| person.getMe | GET person/me | verified earlier (login) |
| person.getTerms | GET terms | |
| misc.getSettings | GET settings | mandatoryVersions etc. |
| misc.getNotificationPushSettings | GET settings/notification-push | |
| misc.spotifyLogin | GET music/spotify/login | returns Spotify HTML page (endpoint exists) |
| feeds.getFriendsV1 | GET feeds/friends-v1 | friends feed works here (not via legacy path) |
| feeds.getMemories | GET feeds/memories | {data, next, memoriesSynchronized} |
| feeds.getMemoriesV1 | GET feeds/memories-v1 | |
| feeds.getMemoriesVideo | GET feeds/memories/video | {status, url} |
| feeds.getFriendsOfFriends | GET feeds/friends-of-friends | |
| feeds.getUserStats | GET feeds/user-stats | |
| feeds.getRecommendationsContacts | GET recommendations/contacts | |
| relationships.getFriends | GET relationships/friends | |
| relationships.getSentRequests | GET relationships/friend-requests/sent | |
| relationships.getReceivedRequests | GET relationships/friend-requests/received | |
| content.getUnblurs | GET content/unblurs | |
| content.getMultiFormatUploadUrl | GET content/posts/multi-format-upload-url | see upload-URL notes below |

## Upload URLs (posts) — fixed live

- Param name is `mimeTypes` (camelCase), **repeated** per value.
  `mime_types` → 400 "mimeTypes query parameter is required".
  Comma-joined `image/jpeg,image/jpeg` → 400, treated as one mime type.
- **Only `video/mp4` is accepted** (Dec 2026): image/jpeg, image/jpg,
  image/png, image/heic, image/heif, video/quicktime all 400
  "unsupported mime type". Two `video/mp4` values return 4 signed GCS
  URLs: mp4 + webp placeholder per camera. Posts are video-based now.
- Legacy `GET content/posts/upload-url` is dead: 400 "Legacy endpoint
  does not support video, use multi-format-upload-url" (both param styles).
- Post creation itself is ogma `PostService/CreatePost` now
  (SignedMedia primary/secondary + placeholders, taken_at, type,
  visibility, format, retake_counter, origin, location, music, caption
  — see `src/proto/ogma/public/entity/v2.proto`). The REST
  `POST content/posts` finalise shape is legacy/unverified and was NOT
  called (write).

## Broken / dead (live)

| Method | Endpoint | Status | Note |
|---|---|---|---|
| feeds.getFriends | GET feeds/friends | 401 | same token works for friends-v1 |
| feeds.getDiscovery | GET feeds/discovery | 401 | discovery now in ogma (public/discovery/v2.proto) |
| feeds.getPeople | GET feeds/people | 401 | |
| relationships.getSuggestions | GET relationships/suggestions | 401 | use feeds recommendations / ogma |
| misc.searchProfile | GET search/profile | 401 | superseded by ogma UserService/SearchInterest (verified) |
| content.getMyPost | GET content/posts/me | 404 | use ogma GetHomeFeed/GetMyState |
| content.getComments | GET content/comments | 404 | both postId/post_id; comments now in ogma entities |
| content.getRealMojis | GET content/realmojis | 404 | realmojis now in ogma entities |
| content.getMyScreenshots | GET content/screenshots/me | 404 | |
| person.getProfile | GET person/profile | 404 | use getMe() |
| content.getVisibility | GET content/posts/visibility | 400 | both postId and post_id; correct shape unknown |
| content.getRealMojiUploadUrl | GET content/realmojis/upload-url | 400 | all param variants; correct shape unknown |
| person.getRealMojiUploadUrl | GET person/realmojis/upload-url | 400 | all param variants; correct shape unknown |

The 401 group (feeds/friends, discovery, people, suggestions,
search/profile) — **root cause RESOLVED 2026-12-16: dead routes,
superseded by ogma.** Retried with the exact extra headers the real app
sends (`bereal-user-country-code: JP`, `bereal-device: iPhone17,5
27.0.1`): still 401, and the body is a GCS XML error
(`<Error><Code>AuthenticationRequired</Code>…`) — the request lands on a
storage backend, not BeReal auth. The legacy host `mobile.bereal.com`
is ECONNRESET (dead). ogma equivalents exist (discovery →
`officialaccounts.discovery.v1.DiscoveryService`; search/profile →
`UserService/SearchInterest`, verified). Use the ogma equivalents; no
further probing needed.

## Update 2026-12-16 12:26–12:34 — profile picture + RealMoji + block

- **Profile picture: RESOLVED.** `PUT person/me/profile-picture` takes
  **multipart/form-data, field `file`**, webp/jpeg, **max 1000px per side**
  (512x512 webp → HTTP 200, picture changed + restored byte-identical;
  exact boundary 1000x1000 passes / 1001x1001 fails, found 2026-12-16 12:50
  by binary search — see `../resolve-open-items.md` §2).
  Raw bytes → 400 `file-not-found`; PNG multipart → 400 `bad-mimetype`;
  1080x1080/1080x1440 → 400 `bad-image-resolution`; JSON `{url}` /
  `{bucket, path}` → 400; field `image` → 400 (errorKey null). Restore
  verify by **byte comparison**, not URL equality (server issues a new
  CDN path on re-upload).
- **RealMoji REST: dead.** `PUT content/realmojis/instant` → HTTP 400
  (also on a friend's post, 2026-12-16 12:50–12:57); `POST
  content/realmojis` → HTTP 404; ogma v2/v1 creates return 2xx `{}` but
  store nothing on any post. No known RealMoji write path works
  (see ogma-verification.md and `write-tests.md`).
- **Block: RESOLVED (REST, not ogma).** `POST moderation/block-users
  {blockedUserId}` to block, `DELETE moderation/block-users/{id}` to
  unblock, `GET moderation/block-users` to list (verified live,
  read-only — returns `{data: [{userId, blockedAt, user: {id, username,
  fullname}}]}`). Evidence: path templates + `blockUser(id:)` /
  `unblockUser(id:)` Swift symbols in the 4.146.0 binary,
  `RequestBlockUser` model + `blockUserUseCase`/`unblockUserUseCase` in
  the 3.103.1 APK. ogma `CreateRelationship {graph_type: 2}` is status
  12 UNIMPLEMENTED. Full record:
  `relationship-tests.md` (block section).

## Not called (write, or input unavailable)

- createPost, setCaption, addComment, putInstantRealMoji, putRealMoji,
  reportScreenshot, sendFriendRequest, cancelFriendRequest,
  matchContacts, updateProfile, setUsername, requestParentalConsent —
  all write methods, never called (read-only constraint).
- feeds.getRecommendationsFriendsAndReverse — needs a hashed phone
  number as input; not called (no hash available in this task).
