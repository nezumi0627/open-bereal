# Test post — solid black, published 2026-12-16 12:12 JST

Published exactly ONE post on the user's explicit order ("投稿一旦試して真っ黒画像で").
Script: `test-post-black.ts`. Assets: `assets/black.mp4` (1080x1440, 1s, H.264,
solid black, 3911 bytes), `assets/black.webp` (1080x1440, solid black, 2848 bytes),
`assets/black.png` (unused spare). No real photo was used. No caption.
Result: `post-result.json` (post ID only, no tokens).

## What worked (verified live)

1. **Upload URLs**: `GET content/posts/multi-format-upload-url?mimeTypes=video/mp4&mimeTypes=video/mp4`
   returned 4 signed GCS URLs in order: [primary mp4, primary webp, secondary mp4, secondary webp].
   Bucket `us1-storage.bere.al`, path `Photos/<uid>/post/<random>.<mp4|webp>`, 48h expiry.
2. **Uploads**: PUT each file to its signed URL with the exact headers from the
   response (`Content-Type`, `Cache-Control: public,max-age=2592000`,
   `x-goog-content-length-range`). All 4 returned HTTP 200.
   (The range header is part of the signed headers, so it must be sent as given.)
3. **CreatePost** (`public.entity.v2.PostService/CreatePost`, `ogma.ts` `createPost()`):
   ```json
   {
     "primary":            {"url": "https://cdn-us1.bereal.network/<mp4 path>", "width": 1080, "height": 1440, "type": 2, "bucket": "us1-storage.bere.al", "path": "<mp4 path>", "signature": "<X-Goog-Signature of the upload URL>"},
     "primary_placeholder": {"url": "https://cdn-us1.bereal.network/<webp path>", "width": 1080, "height": 1440, "type": 1, "bucket": "us1-storage.bere.al", "path": "<webp path>", "signature": "<X-Goog-Signature>"},
     "secondary":            {"...mp4...", "type": 2},
     "secondary_placeholder": {"...webp...", "type": 1},
     "taken_at": {"seconds": <now>, "nanos": <now ms>},
     "type": 2, "visibility": 2, "format": 1, "retake_counter": 0, "origin": 1
   }
   ```
   Enums are numeric (protobufjs `verify()` rejects string names).
   `type` 2 = TYPE_REAL, `visibility` 2 = VISIBILITY_FRIENDS,
   `format` 1 = FORMAT_DEFAULT (matches real posts in the HAR),
   `origin` 1 = ORIGIN_OWN. No caption, no location, no music.
4. **Verification**: CreatePost returned the post; `GetPosts([id])` returned it
   back. Stored as `MEDIA_TYPE_VIDEO` mp4 (1080x1440) for primary and secondary,
   `is_main: true`, `visibilities: ["VISIBILITY_FRIENDS"]`, `moment_id` auto-attached
   to the day's moment, `late_by: 68252s` (posted outside the moment window —
   the moment had ended ~19h earlier, so any post now is late; expected).
   Home feed first page did not include the own post (friends' posts only on
   that page) — not a failure; GetPosts is the authoritative check.

## What was NOT done

- No second post, no retries after success. Only the one publish.
- No bytes other than the black test media were uploaded.
- No messages, friend changes, profile changes, or other account actions.
- REST `POST content/posts` was not used (legacy/unverified).

## Notes / gotchas

- Still images are genuinely not accepted by the upload endpoint in Dec 2026
  (image/jpeg/png/heic all 400 "unsupported mime type"); posts are video-based,
  so the black image had to go in as a 1s black mp4 + black webp placeholders.
  The displayed post media is the mp4; the webp is the placeholder/thumbnail.
- `SignedMedia.signature` is the `X-Goog-Signature` query value of the signed
  upload URL. The CDN url (`https://cdn-us1.bereal.network/<path>`) is what the
  server returns for the stored post; the upload URL itself is the
  `storage.googleapis.com` signed URL.
- Session: saved login, refreshed only if near expiry (it wasn't — ~40 min left).
