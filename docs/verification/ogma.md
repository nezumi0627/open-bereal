# ogma gRPC — live verification (2026-12-16)

Client: `src/endpoints/ogma.ts` + `src/utils/grpc.ts` (raw node:http2,
gzip framing, protobufjs over the 55 proto files in `src/proto/ogma/`).
Session: saved login, iOS headers 4.146.0/23097. Verification script:
`test-ogma.ts` (read-only calls only; `sendMessage` is implemented but
never called by verification code).

## Results — all 14 read-only methods return real data

| Method | Result |
|---|---|
| FeedService/GetHomeFeed | OK — 11 authors, cursor present |
| PostService/GetPosts | OK — 2/2 requested posts returned |
| StateService/GetMyState | OK — moment present |
| ActivityService/GetActivityFeed | OK — activities, current_moments, media_objects, cool_down |
| ChatCoreService/GetConversationFeed | OK — 15 feed items |
| ChatCoreService/GetConversationsById | OK — 1 conversation, 2 users hydrated |
| ChatCoreService/GetMessages | OK — 100 envelopes, has_more true (both directions) |
| UserService/GetUserProfile | OK — relationships, user, counter, common_friends |
| UserService/GetUserInterest | OK |
| UserService/SearchInterest | OK |
| ClosestFriendsService/GetClosestFriends | OK |
| AlbumService/GetPinsAlbum | OK |
| MemoriesService/GetMemoriesFeed | OK |
| StreaksService/GetCompensationDays | OK |

Not verified live (write methods, never called): ActivityService/MarkActivitiesAsSeen.

## Update 2026-12-16 12:26–12:34 — MediaUploadService, Stream, RealMoji, comment edit

- `media.upload.v1.MediaUploadService/CreateUploadUrls` ✅ — types 1
  (CHAT_POST, video/mp4 → `post[]`), 2 (CHAT_INSTANT_REALMOJI,
  image/png → `instant_realmoji[]`), 5 (CHAT_IMAGE → `images[]`), 7
  (CHAT_VIDEO → `videos[]` + `video_thumbnails[]`). Each
  `GoogleUploadUrl` has `{id, upload_url, url, expire_at, headers,
  signature, bucket}` (no explicit `path` — derive from the `url`
  pathname). PUT to `upload_url` with the returned headers: HTTP 200.
- `realtime.core.v1.RealTimeStreamService/Stream` ✅ (bidi, implemented
  as `GrpcClient.stream()` + `ogma.streamRealtime()`). On connect the
  server immediately sends one `DATA_TYPE_CHAT_EVENT_TYPE_CONFIG`
  message (ChatConfigPayload), even with zero initial frames; same with
  a SUBSCRIBE frame. Stream stays open until the client closes it.
- `PostService/CreatePostRealmoji` — callable (2xx, response `{}`) but
  stores nothing on the **own** post: `GetPostRealmojis` stays 0 and
  `GetPosts` hydration shows `realmojis: []`, emoji-only and with-media
  alike. **Update 2026-12-16 12:50–12:57: the friend-post positive path
  was attempted and failed on EVERY path** — ogma v2 create (media +
  emoji-only), ogma v1 `UnifiedPostService/CreateUnifiedPostRealmoji`
  (media + emoji-only), REST `POST content/realmojis` (404), REST PUT
  instant/photo (400 on the friend post too). No known RealMoji write
  path works; the "own-post only" hypothesis is dead. Full record:
  `write-tests.md`.
- Comment edit: **definitively no API** — no Update RPC in
  `PostService` nor `public.interaction.v2.CommentService`
  (Create/Delete/List only), `UpdatePost` has no comment field, REST
  PUT/PATCH `content/comments/{id}` → 404.
- `PostService` now also exposes typed `createComment` /
  `deleteComment` / `getPostComments`, `createPostRealmoji` /
  `deletePostRealmoji` / `getPostRealmojis` wrappers in `ogma.ts`, plus
  unified v1 wrappers `createUnifiedPostRealmoji` /
  `getUnifiedPostRealmojis` / `deleteUnifiedPostRealmoji`
  (`entity.post.v1.UnifiedPostService`, added 2026-12-16 — callable,
  stores nothing).
  Full record: `../resolve-open-items.md`.

## Update 2026-12-16 12:12 — CreatePost verified live

`PostService/CreatePost` published one solid-black test post (friends-only,
no caption) and `GetPosts` confirmed it back. See `post-test.md`
for the full request shape (SignedMedia, enums, upload flow). `ogma.ts` now
has a `createPost()` method.

## Notes / gotchas found while verifying

- **First-run timeouts are transient.** The first verification run timed out
  (30s) on GetMyState, GetActivityFeed, GetConversationFeed,
  GetClosestFriends and GetCompensationDays; a retry minutes later answered
  all of them in 0.3–0.7s, and a full re-run took 7.8s total. Cause unknown
  (cold server path or VM HTTP/2 warm-up); the client default timeout is
  60s to absorb it.
- **`entities.posts` is a repeated field (array), not a map.** Post ids live
  in `post.id` (21 chars). Taking `Object.keys()` yields array indices
  ("0", "1", …) and GetPosts then returns 0 posts with no error.
- **Conversation feed items carry `conversation_id: {id}` at top level**,
  not `.conversation.id`.
- **uint64 fields must be JS numbers for protobufjs `verify()`** — passing
  strings for `latest_seq_num` / `page_size` fails verification
  ("integer|Long expected"). Enum fields likewise need numeric values
  (`hydration_size: 1`, not `"HYDRATION_SIZE_SMALL"`).
- **GetMessages direction**: FORWARDS (1) from seq 0 and BACKWARDS (2)
  from the current seq both return 100 envelopes; FORWARDS from the
  current seq returns 0 (nothing newer).
- Real request/response shapes match the Reqable HAR bodies (same field
  numbers and value ranges), confirming the stayreal/ogma protos match
  the live 4.145.0/4.146.0 app.
