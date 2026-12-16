/**
 * Content API — posts, comments, RealMojis, screenshots, unblurs.
 * Upload flow (confirmed-2025 shape):
 *   1. GET content/posts/multi-format-upload-url?mime_types=...
 *      -> signed GCS URLs + bucket/path + required PUT headers.
 *   2. PUT bytes directly to each signed URL (GCS, not BeReal).
 *   3. POST content/posts to finalise.
 * The finalise shape below is the legacy userbradley shape; the current
 * client's finalise call is not implemented in Lqm1 — unverified on -l7.
 */
import type { BeRealClient } from "../client.js";
import type { MultiFormatUploadUrl, Post, PostComment, RealMoji, UploadUrlResponse } from "../types.js";

export interface CameraMedia {
  bucket: string;
  path: string;
  width: number;
  height: number;
}

export interface FinalisePostInput {
  backCamera: CameraMedia;
  frontCamera: CameraMedia;
  takenAt: string;
  retakeCounter?: number;
  isLate?: boolean;
  isPublic?: boolean;
  location?: { latitude: number; longitude: number };
}

export class ContentApi {
  constructor(private readonly client: BeRealClient) {}

  /**
   * Multi-format GCS signed upload URLs (one per camera).
   * Live-verified 2026-12-16:
   * - The query parameter is `mimeTypes` (camelCase), repeated per
   *   value — `mime_types` is rejected with 400 "mimeTypes query
   *   parameter is required", and a comma-joined value is rejected as
   *   one unsupported mime type.
   * - Only `video/mp4` is accepted now (image/jpeg, image/jpg,
   *   image/png, image/heic, video/quicktime all 400 "unsupported mime
   *   type"). Two `video/mp4` values return 4 URLs: mp4 + webp
   *   placeholder per camera. Posts are video-based in Dec 2026.
   * Call with ["video/mp4", "video/mp4"] for a dual-camera post.
   */
  getMultiFormatUploadUrl(mimeTypes: string[]): Promise<{ data: MultiFormatUploadUrl[] }> {
    return this.client.get("content/posts/multi-format-upload-url", {
      mimeTypes,
    });
  }

  /** Legacy single-format upload URL. DEAD 2026-12-16: server 400s with
   * "Legacy endpoint does not support video, use multi-format-upload-url". */
  getPostUploadUrl(): Promise<UploadUrlResponse> {
    return this.client.get<UploadUrlResponse>("content/posts/upload-url");
  }

  /** Finalise a post after uploading media. LEGACY shape, unverified and
   * almost certainly dead: current creation is ogma PostService/CreatePost
   * (SignedMedia primary/secondary + placeholders, taken_at, type,
   * visibility, format — see src/proto/ogma/public/entity/v2.proto).
   * Never called by verification code (write). */
  createPost(input: FinalisePostInput): Promise<Post> {
    return this.client.post<Post>("content/posts", input);
  }

  /** Own current post. DEAD 2026-12-16: 404. Use ogma GetHomeFeed/GetMyState. */
  getMyPost(): Promise<Post> {
    return this.client.get<Post>("content/posts/me");
  }

  /** Set a caption on a post. UNVERIFIED — write, never called.
   * Current caption field lives in ogma CreatePostRequest (caption). */
  setCaption(postId: string, caption: string): Promise<unknown> {
    return this.client.post("content/posts/caption", { postId, caption });
  }

  /** Post visibility. BROKEN 2026-12-16: 400 with both postId and
   * post_id params. Correct shape unknown; visibility now lives in ogma
   * Post models. */
  getVisibility(postId: string): Promise<unknown> {
    return this.client.get("content/posts/visibility", { postId });
  }

  /** Comments on a post. DEAD 2026-12-16: 404 (both postId/post_id).
   * Comments now live in ogma (PostService/CreatePostComment, entities.comments). */
  getComments(postId: string): Promise<PostComment[]> {
    return this.client.get<PostComment[]>("content/comments", { postId });
  }

  addComment(postId: string, content: string): Promise<PostComment> {
    return this.client.post<PostComment>("content/comments", { postId, content });
  }

  /** RealMojis. DEAD 2026-12-16: GET content/realmojis 404s.
   * RealMojis now live in ogma entities. */
  getRealMojis(): Promise<RealMoji[]> {
    return this.client.get<RealMoji[]>("content/realmojis");
  }

  /** RealMoji upload URL. VERIFIED 2026-12-17: GET with SINGULAR
   * `mimeType` (e.g. `image/webp`) returns 200; `mimeTypes` (plural),
   * `type`, `fileType`, `format`, `mediaType` and POST all fail.
   * Response `{url, expireAt, path, bucket, headers}` — signed GCS URL
   * under `Photos/<uid>/realmoji/<id>.webp`. PUT the bytes with ALL
   * returned headers (`cache-control` is a signed header) and a file
   * of at least 1024 bytes (`x-goog-content-length-range` 1024–1048576;
   * a 528-byte solid-black webp 400s `EntityTooSmall`). */
  getRealMojiUploadUrl(mimeType = "image/webp"): Promise<UploadUrlResponse> {
    return this.client.get<UploadUrlResponse>("content/realmojis/upload-url", { mimeType });
  }

  /** Send an instant RealMoji (no selfie upload). UNVERIFIED — write,
   * never called. */
  putInstantRealMoji(postId: string, postUserId: string, emoji: string): Promise<unknown> {
    return this.client.put("content/realmojis/instant", { postId, postUserId, emoji });
  }

  /** Send a RealMoji with an uploaded selfie. UNVERIFIED — write,
   * never called. */
  putRealMoji(postId: string, postUserId: string, body: unknown): Promise<unknown> {
    return this.client.put(`content/realmojis?postId=${postId}&postUserId=${postUserId}`, body);
  }

  /** Report a screenshot of a post. UNVERIFIED — write, never called. */
  reportScreenshot(postId: string): Promise<unknown> {
    return this.client.post("content/screenshots", { postId });
  }

  /** Who screenshotted your posts. DEAD 2026-12-16: 404. */
  getMyScreenshots(): Promise<unknown> {
    return this.client.get("content/screenshots/me");
  }

  /** Unblurred-post state. historical — endpoint shape unverified. */
  getUnblurs(): Promise<unknown> {
    return this.client.get("content/unblurs");
  }
}
